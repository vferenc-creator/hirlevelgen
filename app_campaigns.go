package main

// Kampányok: a hírlevél munkaállapotának (közös tartalom, termékek, sablon, partnerhalmaz,
// Postmark-kampánynév) mentése néven, újranyitása és duplikálása. A kampányok a beállítások
// mappájában, a kampanyok\ alatt vannak, kampányonként egy JSON-fájlban. Titok (token, jelszó,
// partneradat) nem kerül beléjük: a partnerhalmaz csak a szűrőfeltételeivel mentődik, megnyitáskor
// a helyi partnertörzsből épül újra.

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode"

	h "energofish/hirlevel/internal/hirlevel"
)

// Campaign egy elmentett kampány.
type Campaign struct {
	ID         string      `json:"id"`
	Name       string      `json:"name"`
	Created    time.Time   `json:"created"`
	Updated    time.Time   `json:"updated"`
	AppVersion string      `json:"appVersion,omitempty"`
	Content    h.Content   `json:"content"`
	Products   []h.Product `json:"products"`
	Template   string      `json:"template"`
	Partners   *B2BLoaded  `json:"partners,omitempty"` // a partnerhalmaz (célcsoport + szűrő), ha volt
	SendName   string      `json:"sendName,omitempty"` // a Postmark-kampánynév (UTM, küldési napló)
}

// campaignInfo a kampánylista egy sora.
type campaignInfo struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Created    time.Time `json:"created"`
	Updated    time.Time `json:"updated"`
	Template   string    `json:"template"`
	Subject    string    `json:"subject"`
	Products   int       `json:"products"`
	Items      string    `json:"items"` // ami a levélben van: „6 termék”, „3 hír” vagy „bejelentés”
	PartnerSet string    `json:"partnerSet"`
	SendName   string    `json:"sendName,omitempty"`
	Current    bool      `json:"current"`
}

const maxCampaignName = 120

// itemsText a levél elemei a sablon szerint: „6 termék”, „3 hír”.
func itemsText(t *h.Template, c h.Content, products []h.Product) string {
	var out []string
	if t != nil && t.HasNews {
		out = append(out, fmt.Sprintf("%d hír", len(h.SelectedNews(c))))
	}
	if t != nil && t.HasPromo {
		out = append(out, "akció")
	}
	if t != nil && t.HasInfo {
		out = append(out, "tájékoztató")
	}
	if t != nil && t.HasAnn {
		out = append(out, "bejelentés")
	}
	if t == nil || t.HasOffer {
		out = append(out, fmt.Sprintf("%d termék", len(h.SelectedProducts(products))))
	}
	return strings.Join(out, ", ")
}

var campaignIDRx = regexp.MustCompile(`^[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$`)

func (a *App) campaignDir() (string, error) {
	if a.configDir == "" {
		return "", errors.New("nincs beállítások mappa")
	}
	return filepath.Join(a.configDir, "kampanyok"), nil
}

func (a *App) campaignPath(id string) (string, error) {
	if !campaignIDRx.MatchString(id) {
		return "", errors.New("érvénytelen kampányazonosító")
	}
	dir, err := a.campaignDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, id+".json"), nil
}

func newCampaignID(now time.Time) string {
	b := make([]byte, 2)
	_, _ = rand.Read(b)
	return now.Format("20060102-150405") + "-" + hex.EncodeToString(b)
}

func cleanCampaignName(name string) (string, error) {
	name = strings.Join(strings.Fields(name), " ")
	if name == "" {
		return "", errors.New("add meg a kampány nevét")
	}
	if r := []rune(name); len(r) > maxCampaignName {
		return "", fmt.Errorf("a kampány neve legfeljebb %d karakter lehet", maxCampaignName)
	}
	return name, nil
}

func (a *App) readCampaign(id string) (*Campaign, error) {
	path, err := a.campaignPath(id)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, errors.New("a kampány nem található (lehet, hogy közben törölték)")
		}
		return nil, err
	}
	var c Campaign
	if err := json.Unmarshal(data, &c); err != nil {
		return nil, fmt.Errorf("a kampányfájl hibás: %v", err)
	}
	c.ID = id
	return &c, nil
}

func (a *App) writeCampaign(c *Campaign) error {
	path, err := a.campaignPath(c.ID)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(path, data)
}

// campaignNameTaken igaz, ha másik kampány már ezt a nevet viseli (kis-nagybetű nélkül).
func (a *App) campaignNameTaken(name, exceptID string) bool {
	list, _ := a.listCampaigns()
	for _, c := range list {
		if c.ID != exceptID && strings.EqualFold(c.Name, name) {
			return true
		}
	}
	return false
}

func (a *App) listCampaigns() ([]campaignInfo, error) {
	dir, err := a.campaignDir()
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(dir)
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	a.mu.Lock()
	current := a.campaign
	tpls := a.tpls()
	a.mu.Unlock()
	out := []campaignInfo{}
	for _, e := range entries {
		id := strings.TrimSuffix(e.Name(), ".json")
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") || !campaignIDRx.MatchString(id) {
			continue
		}
		c, err := a.readCampaign(id)
		if err != nil {
			continue
		}
		info := campaignInfo{ID: c.ID, Name: c.Name, Created: c.Created, Updated: c.Updated, Template: c.Template,
			Subject: c.Content["meta.subject"], Products: len(h.SelectedProducts(c.Products)), SendName: c.SendName, Current: c.ID == current,
			Items: itemsText(h.FindTemplate(tpls, c.Template), c.Content, c.Products)}
		if t := h.FindTemplate(tpls, c.Template); t != nil {
			info.Template = t.Name
		}
		if p := c.Partners; p != nil {
			info.PartnerSet = p.Group
			if p.Name != "" {
				info.PartnerSet += " · " + p.Name
			}
		}
		out = append(out, info)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Updated.After(out[j].Updated) })
	return out, nil
}

// campaignsResponse a kampánylista és az aktuális kampány.
func firstNonBlank(list ...string) string {
	for _, s := range list {
		if s = strings.TrimSpace(s); s != "" {
			return s
		}
	}
	return ""
}

// sendNameUsed igaz, ha egy másik mentett kampány ezt a küldési nevet használja.
func (a *App) sendNameUsed(name, exceptID string) bool {
	list, _ := a.listCampaigns()
	for _, c := range list {
		if c.ID != exceptID && strings.EqualFold(c.SendName, name) {
			return true
		}
	}
	return false
}

// rememberSendName éles küldéskor (vagy időzítéskor) a megnyitott kampányhoz írja a használt küldési nevet: így
// újranyitás után is ugyanaz a napló védi a partnereket a második levéltől, mentés nélkül is.
func (a *App) rememberSendName(name string) {
	a.mu.Lock()
	id := a.campaign
	a.mu.Unlock()
	if name = strings.TrimSpace(name); id == "" || name == "" {
		return
	}
	c, err := a.readCampaign(id)
	if err == nil && c.SendName != name {
		c.SendName = name
		err = a.writeCampaign(c)
	}
	if err != nil {
		log.Printf("a kampány küldési neve nem menthető: %v", err)
	}
}

// newSendName küldési név a kampány nevéből („Téli ajánlat 2027” → „teli-ajanlat-2027”), amelyet más kampány
// nem használ, és nincs még küldési naplója.
func (a *App) newSendName(name, exceptID string) string {
	var parts []string
	for _, w := range strings.FieldsFunc(name, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }) {
		if w = h.Norm(w); w != "" {
			parts = append(parts, w)
		}
	}
	base := strings.Join(parts, "-")
	if base == "" {
		base = "kampany"
	}
	a.mu.Lock()
	dir := strings.TrimSpace(a.state.Output.Dir)
	a.mu.Unlock()
	taken := func(n string) bool {
		if a.sendNameUsed(n, exceptID) {
			return true
		}
		if dir == "" {
			return false
		}
		_, err := os.Stat(h.SendLogPath(dir, n, h.ModeLive))
		return err == nil
	}
	out := base
	for i := 2; taken(out); i++ {
		out = fmt.Sprintf("%s-%d", base, i)
	}
	return out
}

func (a *App) campaignsResponse() (any, error) {
	list, err := a.listCampaigns()
	if err != nil {
		return nil, err
	}
	a.mu.Lock()
	cur := a.currentCampaignLocked()
	a.mu.Unlock()
	return map[string]any{"campaigns": list, "current": cur}, nil
}

// currentCampaignLocked az épp megnyitott kampány azonosítója és neve (a hívó tartja a zárat).
func (a *App) currentCampaignLocked() map[string]string {
	if a.campaign == "" {
		return nil
	}
	return map[string]string{"id": a.campaign, "name": a.campaignName}
}

func (a *App) apiCampaigns(w http.ResponseWriter, r *http.Request) (any, error) {
	return a.campaignsResponse()
}

// apiCampaignSave a mostani munkát menti: id-vel a meglévő kampányt írja felül, anélkül újat hoz létre.
func (a *App) apiCampaignSave(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		ID   string `json:"id"`
		Name string `json:"name"`
		// SendName a Küldés lépésben látható (esetleg még nem használt) küldési kampánynév
		SendName string `json:"sendName"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	now := time.Now()
	c := &Campaign{ID: req.ID, Created: now}
	if req.ID != "" {
		old, err := a.readCampaign(req.ID)
		if err != nil {
			// (pl. átvitt beállításoknál a kampányfájl ezen a gépen nincs meg): új kampány lesz belőle
			req.ID = ""
		} else {
			c.Created, c.Name = old.Created, old.Name
		}
	}
	if req.ID == "" {
		c.ID = newCampaignID(now)
	}
	if strings.TrimSpace(req.Name) != "" || req.ID == "" {
		name, err := cleanCampaignName(req.Name)
		if err != nil {
			return nil, err
		}
		c.Name = name
	}
	if a.campaignNameTaken(c.Name, c.ID) {
		return nil, fmt.Errorf("már van „%s” nevű kampány – adj meg másik nevet, vagy azt nyisd meg és mentsd", c.Name)
	}
	pm := a.loadPostmarkSettings()
	a.mu.Lock()
	c.Updated, c.AppVersion = now, version
	c.Content = cloneContent(a.state.Content)
	c.Products = append([]h.Product{}, a.state.Products...)
	c.Template = a.state.Template
	if l := a.b2bSet.Loaded; l != nil && a.excelIsB2BLocked() {
		cp := *l
		c.Partners = &cp
	}
	a.mu.Unlock()
	c.SendName = firstNonBlank(req.SendName, pm.Campaign)
	if c.SendName == "" || (req.ID == "" && a.sendNameUsed(c.SendName, c.ID)) {
		// még nincs neve, vagy egy másik kampány küldési neve: azzal a program „már elküldve” jelzéssel mindenkit kihagyna
		c.SendName = a.newSendName(c.Name, c.ID)
	}
	if c.SendName != strings.TrimSpace(pm.Campaign) {
		pm.Campaign = c.SendName
		_ = a.savePostmarkSettings(pm)
	}
	if err := a.writeCampaign(c); err != nil {
		return nil, fmt.Errorf("a kampány mentése nem sikerült: %v", err)
	}
	a.mu.Lock()
	a.campaign, a.campaignName = c.ID, c.Name
	a.scheduleSave()
	a.mu.Unlock()
	res, err := a.campaignsResponse()
	if m, ok := res.(map[string]any); ok {
		m["sendName"] = c.SendName
	}
	return res, err
}

// apiCampaignOpen a kampányt teszi a mostani munkává: tartalom, termékek, sablon, partnerhalmaz
// (a helyi partnertörzsből) és a Postmark-kampánynév. A felület utána újratölt.
func (a *App) apiCampaignOpen(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		ID string `json:"id"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	c, err := a.readCampaign(req.ID)
	if err != nil {
		return nil, err
	}
	notes := []string{}
	a.mu.Lock()
	if c.Content != nil {
		a.state.Content = c.Content.Normalize(a.defaults)
	}
	a.state.Products = append([]h.Product{}, c.Products...)
	if t := h.FindTemplate(a.tpls(), c.Template); t != nil {
		a.state.Template = t.ID
	} else if c.Template != "" {
		notes = append(notes, fmt.Sprintf("A kampány sablonja (%s) ezen a gépen nincs meg, a mostani sablon maradt.", c.Template))
	}
	a.excel, a.excelIssue = nil, nil
	a.b2bSet.Loaded = c.Partners // (a kézzel kivett partnerekkel együtt; lent töltődik be)
	a.campaign, a.campaignName = c.ID, c.Name
	a.scheduleSave()
	a.mu.Unlock()
	if p := c.Partners; p != nil {
		if err := a.loadB2BSet(p.Group, p.Filter, p.Name, nil); err != nil {
			a.mu.Lock()
			a.b2bSet.Loaded = nil
			a.mu.Unlock()
			notes = append(notes, "A partnerhalmaz nem állítható vissza: "+h.MaskSecrets(err.Error())+" Töltsd le a partnertörzset, és válaszd ki újra a halmazt.")
		}
	}
	pm := a.loadPostmarkSettings()
	pm.Campaign = c.SendName
	if pm.Campaign == "" {
		// ne az előző kampány neve maradjon; a kapott nevet a kampány megjegyzi, különben a küldés utáni
		// újranyitás új nevet adna, és mindenki másodszor is megkapná a levelet
		pm.Campaign = a.newSendName(c.Name, c.ID)
		c.SendName = pm.Campaign
		notes = append(notes, "Ennek a kampánynak eddig nem volt küldési neve, most ezt kapta: „"+c.SendName+"”. Ha már kiküldted, a Küldés lépésben írd vissza az akkori nevet, különben mindenki újra megkapná.")
		if err := a.writeCampaign(c); err != nil {
			return nil, fmt.Errorf("a kampány küldési neve nem menthető: %v", err)
		}
	}
	_ = a.savePostmarkSettings(pm)
	return map[string]any{"ok": true, "name": c.Name, "notes": notes}, nil
}

// apiCampaignDuplicate a kampány másolata új néven (a mostani munkát nem érinti).
func (a *App) apiCampaignDuplicate(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	c, err := a.readCampaign(req.ID)
	if err != nil {
		return nil, err
	}
	name, err := cleanCampaignName(req.Name)
	if err != nil {
		return nil, err
	}
	if a.campaignNameTaken(name, "") {
		return nil, fmt.Errorf("már van „%s” nevű kampány", name)
	}
	now := time.Now()
	c.ID, c.Name, c.Created, c.Updated = newCampaignID(now), name, now, now
	c.SendName = a.newSendName(name, c.ID) // saját küldési név: a másolat új küldés, nem az eredeti folytatása
	if err := a.writeCampaign(c); err != nil {
		return nil, err
	}
	return a.campaignsResponse()
}

func (a *App) apiCampaignRename(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	c, err := a.readCampaign(req.ID)
	if err != nil {
		return nil, err
	}
	name, err := cleanCampaignName(req.Name)
	if err != nil {
		return nil, err
	}
	if a.campaignNameTaken(name, c.ID) {
		return nil, fmt.Errorf("már van „%s” nevű kampány", name)
	}
	c.Name = name
	if err := a.writeCampaign(c); err != nil {
		return nil, err
	}
	a.mu.Lock()
	if a.campaign == c.ID {
		a.campaignName = name
		a.scheduleSave()
	}
	a.mu.Unlock()
	return a.campaignsResponse()
}

func (a *App) apiCampaignDelete(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		ID string `json:"id"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	path, err := a.campaignPath(req.ID)
	if err != nil {
		return nil, err
	}
	if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	a.mu.Lock()
	if a.campaign == req.ID {
		a.campaign, a.campaignName = "", ""
		a.scheduleSave()
	}
	a.mu.Unlock()
	return a.campaignsResponse()
}
