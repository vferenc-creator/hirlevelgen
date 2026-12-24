package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	h "energofish/hirlevel/internal/hirlevel"
)

// OutputSettings a generálás mentett beállításai.
type OutputSettings struct {
	Dir         string `json:"dir"`
	EML         bool   `json:"eml"`
	From        string `json:"from"`
	FilePattern string `json:"filePattern"`
}

// ClientState a felület által szerkesztett állapot.
type ClientState struct {
	Content  h.Content      `json:"content"`
	Products []h.Product    `json:"products"`
	Template string         `json:"template"`
	Output   OutputSettings `json:"output"`
	Feed     h.FeedOptions  `json:"feed"`
}

// Saved a lemezre mentett beállítások.
type Saved struct {
	Version int         `json:"version"`
	State   ClientState `json:"state"`
	B2B     B2BSettings `json:"b2b"`
	// az épp megnyitott (mentett) kampány
	Campaign     string `json:"campaign,omitempty"`
	CampaignName string `json:"campaignName,omitempty"`
	// LastTest a legutóbbi sikeres belső teszt (az éles küldés összefoglalójához)
	LastTest *lastTest `json:"lastTest,omitempty"`
}

const savedVersion = 1

// App a program állapota.
type App struct {
	mu           sync.Mutex
	token        string
	lib          *h.Library
	feed         *h.FeedStore
	b2b          *h.B2BStore
	b2bSet       B2BSettings
	notices      []map[string]string // egyszeri üzenetek a felületnek (pl. beolvasott forrásfájl)
	configDir    string
	defaults     h.Content
	defProds     []h.Product
	state        ClientState
	excel        *h.ExcelData
	excelIssue   []h.Issue    // Excel + partner megállapítások (Excel betöltéskor számolva)
	campaign     string       // az épp megnyitott kampány azonosítója (üres: nincs mentve)
	lastDiag     *DiagReport  // a legutóbbi állapot-ellenőrzés (a PDF-exporthoz)
	diagHTTP     *http.Client // állapot-ellenőrzés letöltései (tesztekben felülírható)
	campaignName string
	lastTest     *lastTest // a legutóbbi sikeres belső teszt
	vpn          vpnState
	configPath   string
	saveTimer    *time.Timer
	saveMu       sync.Mutex // egyszerre egy beállításmentés (közös ideiglenes fájl)
	assets       fs.FS
	web          fs.FS
	mode         string // "webview" vagy "browser"
	hwnd         uintptr
	lastBeat     time.Time
	smoke        bool // füstteszt: az első betöltés után kilép
	inited       bool
	quit         chan struct{}
	feedDir      string                  // a cikktörzsek gyorsítótára (a magyar közvetlenül benne)
	feeds        map[string]*h.FeedStore // országonkénti cikktörzs (a „hu” = a.feed)
	feedMu       sync.Mutex
	schedMu      sync.Mutex // az időzített küldés fájlja (idozites.json)
	quitOnce     sync.Once
	mapsOnce     sync.Once
	sendJob      *sendJob // a Postmark-küldés (6. lépés)
	// tesztekhez: a Postmark API címe és a várakozás
	postmarkBase  string
	postmarkSleep func(context.Context, time.Duration) error
	imageCheck    func(context.Context, []h.ImageTarget) []h.ImageCheck
	mapSet        *h.MapSet // a partnerválasztó országtérképei (web/terkepek.json)
	mapsErr       error
}

// NewApp betölti a sablonokat, az alapértékeket és a mentett beállításokat.
func NewApp(configDir string) (*App, error) {
	tpls, err := h.LoadTemplates(templateFS, "sablonok")
	if err != nil {
		return nil, err
	}
	sample, err := fs.ReadFile(demoFS, "demo/tartalom-minta.json")
	if err != nil {
		return nil, err
	}
	defs, defProds, err := h.DefaultContent(sample)
	if err != nil {
		return nil, err
	}
	defs = defs.Normalize(defs)
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	a := &App{
		token: hex.EncodeToString(b), defaults: defs, defProds: defProds,
		assets: mustSub(assetsFS, "assets"), web: mustSub(webFS, "web"),
		quit: make(chan struct{}), lastBeat: time.Now(),
	}
	libDir := ""
	if configDir != "" {
		libDir = filepath.Join(configDir, "sablonok")
	}
	lib, libErrs := h.OpenLibrary(libDir, tpls, a.assets)
	for _, e := range libErrs {
		log.Printf("egyedi sablon kihagyva: %v", e)
	}
	a.lib = lib
	feedDir := ""
	if configDir != "" {
		feedDir = filepath.Join(configDir, "cikktorzs")
	}
	a.feed = h.NewFeedStore(feedDir)
	a.feed.Country = "hu"
	a.feedDir, a.feeds = feedDir, map[string]*h.FeedStore{"hu": a.feed}
	a.configDir = configDir
	a.b2b = h.NewB2BStore(configDir)
	a.b2b.Protect, a.b2b.Unprotect = protectSecret, unprotectSecret
	a.state = a.defaultState()
	if configDir != "" {
		a.configPath = filepath.Join(configDir, "beallitasok.json")
		a.loadSaved()
	}
	return a, nil
}

// defaultTemplate az alapértelmezett sablon (a korábbi v4 helyett is ez lép életbe).
const defaultTemplate = "v1-sotet-lemez"

// defaultState az első indításkori (alap) állapot.
func (a *App) defaultState() ClientState {
	return ClientState{
		Content: cloneContent(a.defaults), Products: append([]h.Product{}, a.defProds...), Template: defaultTemplate,
		Output: OutputSettings{Dir: defaultOutputDir(), FilePattern: h.DefaultFilePattern},
	}
}

func cloneContent(c h.Content) h.Content {
	out := make(h.Content, len(c))
	for k, v := range c {
		out[k] = v
	}
	return out
}

func (a *App) loadSaved() {
	data, err := os.ReadFile(a.configPath)
	if err != nil {
		return
	}
	var s Saved
	if err := json.Unmarshal(data, &s); err != nil {
		log.Printf("hibás beállításfájl: %v", err)
		return
	}
	if s.State.Content != nil {
		a.state.Content = s.State.Content.Normalize(a.defaults)
	}
	if s.State.Products != nil {
		a.state.Products = s.State.Products
	}
	if h.FindTemplate(a.tpls(), s.State.Template) != nil {
		a.state.Template = s.State.Template
	}
	if s.State.Output.Dir != "" {
		a.state.Output = s.State.Output
	}
	if a.state.Output.FilePattern == "" {
		a.state.Output.FilePattern = h.DefaultFilePattern
	}
	a.state.Feed = s.State.Feed
	if campaignIDRx.MatchString(s.Campaign) {
		a.campaign, a.campaignName = s.Campaign, s.CampaignName
		a.lastTest = s.LastTest
	}
	a.b2bSet = s.B2B
	b2bLoaded := s.B2B.Loaded
	// a B2B partnertörzsből betöltött halmaz a helyi adatbázisból épül újra (hálózat nélkül;
	// küldés előtt a generálás úgyis frissít)
	if b2bLoaded != nil {
		if err := a.loadB2BSet(b2bLoaded.Group, b2bLoaded.Filter, b2bLoaded.Name, nil); err != nil {
			log.Printf("a partnerhalmaz nem állítható vissza: %v", h.MaskSecrets(err.Error()))
		}
	}
}

// scheduleSave késleltetve menti a beállításokat (a hívó tartja a zárat).
func (a *App) scheduleSave() {
	if a.configPath == "" {
		return
	}
	if a.saveTimer != nil {
		a.saveTimer.Stop()
	}
	a.saveTimer = time.AfterFunc(600*time.Millisecond, a.saveNow)
}

func (a *App) saveNow() {
	a.saveMu.Lock()
	defer a.saveMu.Unlock()
	a.mu.Lock()
	s := Saved{Version: savedVersion, State: a.state, B2B: a.b2bSet, Campaign: a.campaign, CampaignName: a.campaignName, LastTest: a.lastTest}
	data, err := json.MarshalIndent(s, "", "  ")
	path := a.configPath
	a.mu.Unlock()
	if err != nil || path == "" {
		return
	}
	_ = os.MkdirAll(filepath.Dir(path), 0o755)
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err == nil {
		if err := h.ReplaceFile(tmp, path); err != nil {
			log.Printf("a beállítások mentése nem sikerült: %v", err)
		}
	}
}

// tpls a használható sablonok (beépített + egyedi); a hívó tartja a zárat.
func (a *App) tpls() []*h.Template { return a.lib.All() }

func (a *App) template() *h.Template {
	if t := h.FindTemplate(a.tpls(), a.state.Template); t != nil {
		return t
	}
	if t := h.FindTemplate(a.tpls(), defaultTemplate); t != nil {
		return t
	}
	return a.tpls()[0]
}

func (a *App) partners() []h.Partner {
	if a.excel == nil {
		return nil
	}
	return a.excel.Partners
}

// loadExcelData a beépített önteszt (-onteszt) demó-partnerlistájának betöltése. A felhasználó
// Excelt nem tölthet be: a partnerek a B2B partnertörzsből, a termékek a cikktörzsből jönnek.
func (a *App) loadExcelData(data []byte, path string, mod time.Time, takeProducts bool) error {
	ex, err := h.ReadExcel(data, path, mod)
	if err != nil {
		return err
	}
	if len(ex.Partners) == 0 {
		// partner nélküli (rossz) Excel nem kerülhet be: a korábbi lista marad
		msg := "az Excelben nem találtam egyetlen partnert sem"
		for _, i := range ex.Issues {
			if i.Level == h.LevelError {
				msg += " (" + i.Message + ")"
				break
			}
		}
		return errors.New(msg + " – a fájl nincs betöltve. Az első munkalapon soronként egy partner kell, e-mail oszloppal; a „Minta Excel mentése” gomb kész példát ad")
	}
	if len(ex.Partners) > h.MaxExcelPartners {
		return fmt.Errorf("az Excelben %d partnersor van (legfeljebb %d lehet) – ez valószínűleg nem a partnerlista, a fájl nincs betöltve", len(ex.Partners), h.MaxExcelPartners)
	}
	if n := len(ex.Products); n > h.MaxExcelProducts {
		// egy teljes cikklista nem hírlevél-terméklista: nem vesszük át (a felületet is megbénítaná)
		ex.Products = nil
		ex.Issues = append(ex.Issues, h.Issue{Level: h.LevelWarn, Scope: h.ScopeExcel, Index: -1,
			Message: fmt.Sprintf("A termék-munkalapon %d sor van – a hírlevélbe legfeljebb %d termék vehető át (javasolt 3–12), ezért a termékeket nem vettem át. Ellenőrizd, jó-e a fájl; terméket az „Új termék” gombbal is felvehetsz.", n, h.MaxExcelProducts)})
	}
	issues := append([]h.Issue{}, ex.Issues...)
	issues = append(issues, h.ValidateColumns(ex, a.tpls())...)
	issues = append(issues, h.ValidatePartners(ex.Partners)...)
	a.mu.Lock()
	defer a.mu.Unlock()
	a.excel = ex
	a.excelIssue = issues
	a.b2bSet.Loaded = nil // a partnerek mostantól az Excelből jönnek
	if takeProducts && len(ex.Products) > 0 {
		a.state.Products = ex.Products
	}
	a.scheduleSave()
	return nil
}

// ---------------------------------------------------------------------------
// HTTP

func (a *App) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/", a.handleIndex)
	mux.Handle("/static/", http.StripPrefix("/static/", noCache(http.FileServer(http.FS(a.web)))))
	mux.HandleFunc("/assets/", a.handleAsset)
	mux.HandleFunc("/elonezet", a.handleBrowserPreview)

	api := map[string]func(w http.ResponseWriter, r *http.Request) (any, error){
		"/api/init":                     a.apiInit,
		"/api/state":                    a.apiState,
		"/api/issues":                   a.apiIssues,
		"/api/excel/close":              a.apiExcelClose,
		"/api/settings":                 a.apiSettings,
		"/api/settings/reset":           a.apiSettingsReset,
		"/api/transfer/export":          a.apiTransferExport,
		"/api/transfer/inspect":         a.apiTransferInspect,
		"/api/transfer/apply":           a.apiTransferApply,
		"/api/images/check":             a.apiImagesCheck,
		"/api/mailsize":                 a.apiMailSize,
		"/api/diag/run":                 a.apiDiagRun,
		"/api/diag/pdf":                 a.apiDiagPDF,
		"/api/campaigns":                a.apiCampaigns,
		"/api/campaigns/save":           a.apiCampaignSave,
		"/api/campaigns/open":           a.apiCampaignOpen,
		"/api/campaigns/duplicate":      a.apiCampaignDuplicate,
		"/api/campaigns/rename":         a.apiCampaignRename,
		"/api/campaigns/delete":         a.apiCampaignDelete,
		"/api/output/browse":            a.apiOutputBrowse,
		"/api/generate":                 a.apiGenerate,
		"/api/open":                     a.apiOpen,
		"/api/openurl":                  a.apiOpenURL,
		"/api/content/export":           a.apiContentExport,
		"/api/content/import":           a.apiContentImport,
		"/api/content/defaults":         a.apiContentDefaults,
		"/api/templates/import":         a.apiTemplatesImport,
		"/api/templates/upload":         a.apiTemplatesUpload,
		"/api/templates/update":         a.apiTemplatesUpdate,
		"/api/templates/delete":         a.apiTemplatesDelete,
		"/api/templates/folder":         a.apiTemplatesFolder,
		"/api/feed/status":              a.apiFeedStatus,
		"/api/feed/refresh":             a.apiFeedRefresh,
		"/api/feed/search":              a.apiFeedSearch,
		"/api/feed/products":            a.apiFeedProducts,
		"/api/feed/images":              a.apiFeedImages,
		"/api/autologin":                a.apiAutoLogin,
		"/api/b2b/state":                a.apiB2BState,
		"/api/b2b/sources":              a.apiB2BSources,
		"/api/b2b/sync":                 a.apiB2BSync,
		"/api/b2b/query":                a.apiB2BQuery,
		"/api/b2b/reps":                 a.apiB2BReps,
		"/api/b2b/options":              a.apiB2BOptions,
		"/api/b2b/repphoto":             a.apiRepPhoto,
		"/api/assets/browse":            a.apiAssetsBrowse,
		"/api/postmark/schedule":        a.apiSchedule,
		"/api/postmark/schedule/status": a.apiScheduleStatus,
		"/api/postmark/schedule/clear":  a.apiScheduleClear,
		"/api/b2b/presets":              a.apiB2BPresets,
		"/api/b2b/load":                 a.apiB2BLoad,
		"/api/b2b/import":               a.apiB2BImport,
		"/api/b2b/map":                  a.apiB2BMap,
		"/api/postmark/settings":        a.apiPostmarkSettings,
		"/api/postmark/settings/save":   a.apiPostmarkSettingsSave,
		"/api/postmark/test":            a.apiPostmarkTest,
		"/api/postmark/check":           a.apiPostmarkCheck,
		"/api/postmark/send":            a.apiPostmarkSend,
		"/api/postmark/status":          a.apiPostmarkStatus,
		"/api/postmark/cancel":          a.apiPostmarkCancel,
		"/api/postmark/unsubs":          a.apiPostmarkUnsubs,
		"/api/postmark/log/clear":       a.apiPostmarkLogClear,
		"/api/postmark/log/release":     a.apiPostmarkLogRelease,
		"/api/b2b/selection":            a.apiB2BSelection,
		"/api/postmark/feedback":        a.apiPostmarkFeedback,
		"/api/vpn/status":               a.apiVPNStatus,
		"/api/vpn/connect":              a.apiVPNConnect,
		"/api/vpn/disconnect":           a.apiVPNDisconnect,
		"/api/vpn/save":                 a.apiVPNSave,
		"/api/ftp/settings":             a.apiFTPSettings,
		"/api/ftp/settings/save":        a.apiFTPSettingsSave,
		"/api/ftp/folder":               a.apiFTPFolder,
		"/api/ftp/test":                 a.apiFTPTest,
		"/api/ftp/upload":               a.apiFTPUpload,
		"/api/heartbeat":                a.apiHeartbeat,
		"/api/quit":                     a.apiQuit,
	}
	for path, fn := range api {
		fn := fn
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("X-Token") != a.token {
				http.Error(w, "forbidden", http.StatusForbidden)
				return
			}
			res, err := fn(w, r)
			if res == nil && err == nil {
				return // a kezelő maga válaszolt
			}
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(res)
		})
	}
	mux.HandleFunc("/api/preview", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Token") != a.token {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		a.writePreview(w, r)
	})
	return mux
}

func noCache(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		next.ServeHTTP(w, r)
	})
}

func (a *App) handleIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}
	data, err := fs.ReadFile(a.web, "index.html")
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	html := strings.Replace(string(data), "{{TOKEN}}", a.token, 1)
	html = strings.Replace(html, "{{VERSION}}", version, -1)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = io.WriteString(w, html)
}

func decode(r *http.Request, v any) error {
	if r.Body == nil {
		return errors.New("üres kérés")
	}
	defer r.Body.Close()
	return json.NewDecoder(io.LimitReader(r.Body, 64<<20)).Decode(v)
}

// ---------------------------------------------------------------------------
// Nézetek

type excelView struct {
	*h.ExcelData
	Reps int `json:"reps"`
	// Off a kézzel kivett (nem kijelölt) partnerek sorszáma
	Off []int `json:"off"`
	// Tokens a betöltött partnerlista további változói (Excel-oszlopok, B2B mezők) a felület
	// változó-listájához.
	Tokens []h.TokenInfo `json:"tokens"`
}

// extraTokens a partnerlista további (nem beépített) változói, leírással.
func extraTokens(ex *h.ExcelData) []h.TokenInfo {
	out := []h.TokenInfo{}
	if ex == nil {
		return out
	}
	seen := map[string]bool{}
	for _, t := range h.Tokens {
		seen[strings.Trim(h.Norm(t.Token), "{}")] = true
	}
	add := func(key, desc string) {
		if key == "" || seen[key] {
			return
		}
		seen[key] = true
		out = append(out, h.TokenInfo{Token: "{" + key + "}", Desc: desc})
	}
	if ex.Source == "b2b" {
		for _, t := range h.B2BTokens {
			add(h.Norm(t.Token), t.Desc)
		}
	}
	for _, c := range ex.PartnerColumns {
		if c.Field == "extra" {
			add(c.Target, "Oszlop: "+c.Header)
		}
	}
	// a partnertörzs új, a listában még nem szereplő mezői is
	keys := []string{}
	for i, p := range ex.Partners {
		if i >= 200 {
			break
		}
		for k := range p.Extra {
			if !seen[k] {
				keys = append(keys, k)
			}
		}
	}
	sort.Strings(keys)
	for _, k := range keys {
		add(k, "Partnertörzs mező")
	}
	return out
}

func (a *App) knownTokensLocked() map[string]bool {
	if a.excel == nil {
		return nil
	}
	m := map[string]bool{}
	for _, t := range extraTokens(a.excel) {
		m[strings.Trim(t.Token, "{}")] = true
	}
	return m
}

func (a *App) excelViewLocked() *excelView {
	if a.excel == nil {
		return nil
	}
	reps := map[string]bool{}
	for _, p := range a.excel.Partners {
		if p.RepName != "" {
			reps[p.RepName] = true
		}
	}
	// a felület üres listát vár, nem null-t
	cp := *a.excel
	if cp.Partners == nil {
		cp.Partners = []h.Partner{}
	}
	if cp.Products == nil {
		cp.Products = []h.Product{}
	}
	if cp.PartnerColumns == nil {
		cp.PartnerColumns = []h.Column{}
	}
	if cp.ProductColumns == nil {
		cp.ProductColumns = []h.Column{}
	}
	if cp.Issues == nil {
		cp.Issues = []h.Issue{}
	}
	if cp.Sheets == nil {
		cp.Sheets = []string{}
	}
	return &excelView{ExcelData: &cp, Reps: len(reps), Off: a.offLocked(), Tokens: extraTokens(&cp)}
}

func (a *App) contentIssuesLocked() []h.Issue {
	tpl := a.template()
	out := h.ValidateContentFor(a.state.Content, a.state.Products, tpl, a.knownTokensLocked())
	out = append(out, h.ValidateItems(a.state.Content, a.state.Products, tpl)...)
	out = append(out, h.ValidateSamples(a.state.Content, a.state.Products, tpl, a.defaults, a.defProds)...)
	return h.DropAccepted(out, a.state.Content)
}

type issuesView struct {
	Content  []h.Issue      `json:"content"`
	Partners []h.Issue      `json:"partners"`
	Counts   map[string]int `json:"counts"`
	Blocked  int            `json:"blocked"`
}

func (a *App) issuesLocked() issuesView {
	content := a.contentIssuesLocked()
	all := append(append([]h.Issue{}, content...), a.excelIssue...)
	blocked := 0
	for i := range a.partners() {
		if h.PartnerBlocked(&a.excel.Partners[i]) {
			blocked++
		}
	}
	if content == nil {
		content = []h.Issue{}
	}
	partners := a.excelIssue
	if partners == nil {
		partners = []h.Issue{}
	}
	return issuesView{Content: content, Partners: partners, Counts: h.CountIssues(all), Blocked: blocked}
}

// ---------------------------------------------------------------------------
// API

func (a *App) apiInit(w http.ResponseWriter, r *http.Request) (any, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if !a.inited {
		// a gépre mentett cikktörzs betöltése (hálózat nélkül) csak akkor, amikor a felület
		// már betöltődött: induláskor ne versenyezzen az ablak létrehozásával
		st, url := a.activeFeedLocked()
		go st.LoadCached(url)
	}
	a.inited = true
	if a.smoke {
		log.Printf("füstteszt: a felület betöltődött (%s)", r.UserAgent())
		time.AfterFunc(10*time.Second, a.Quit)
	}
	tpls := make([]h.Template, 0, 8)
	for _, t := range a.tpls() {
		tpls = append(tpls, *t)
	}
	return map[string]any{
		"version":       version,
		"mode":          a.mode,
		"fields":        h.Fields,
		"groups":        h.Groups,
		"templates":     tpls,
		"tokens":        h.Tokens,
		"state":         a.state,
		"defaults":      a.defaults,
		"excel":         a.excelViewLocked(),
		"issues":        a.issuesLocked(),
		"sample":        h.SamplePartner,
		"config":        a.configPath,
		"feed":          a.feedStatusLocked(),
		"feedCountries": h.FeedCountries,
		"promoThemes":   h.PromoThemes,
		"feedURL":       h.DefaultFeedURL,
		"notices":       a.takeNoticesLocked(),
		"campaign":      a.currentCampaignLocked(),
	}, nil
}

func (a *App) apiState(w http.ResponseWriter, r *http.Request) (any, error) {
	var s ClientState
	if err := decode(r, &s); err != nil {
		return nil, err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if s.Content != nil {
		a.state.Content = s.Content.Normalize(a.defaults)
	}
	if s.Products != nil {
		a.state.Products = s.Products
	}
	if h.FindTemplate(a.tpls(), s.Template) != nil {
		a.state.Template = h.FindTemplate(a.tpls(), s.Template).ID
	}
	a.state.Output = s.Output
	a.state.Feed = s.Feed
	a.scheduleSave()
	return map[string]any{"issues": a.issuesLocked()}, nil
}

// apiAutoLogin hány betöltött partnernek van tokenje (az automatikus bejelentkezés kapcsolójához;
// magát a tokent soha nem adja ki).
func (a *App) apiAutoLogin(w http.ResponseWriter, r *http.Request) (any, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	parts := a.partners()
	n := 0
	for i := range parts {
		if h.LoginParam(&parts[i]) != "" {
			n++
		}
	}
	return map[string]any{"partners": len(parts), "withToken": n}, nil
}

func (a *App) apiIssues(w http.ResponseWriter, r *http.Request) (any, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.issuesLocked(), nil
}

func (a *App) excelResponse() (any, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return map[string]any{"excel": a.excelViewLocked(), "products": a.state.Products, "issues": a.issuesLocked()}, nil
}

func (a *App) apiExcelClose(w http.ResponseWriter, r *http.Request) (any, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.excel, a.excelIssue = nil, nil
	a.b2bSet.Loaded = nil
	a.scheduleSave()
	return map[string]any{"issues": a.issuesLocked()}, nil
}

// loadImageSizes a levél képeinek mérete a kész levélhez (Outlook-magasság); legfeljebb 10 másodpercig vár.
func (a *App) loadImageSizes(ctx context.Context, c h.Content, products []h.Product, tpl *h.Template) {
	if a.imageCheck != nil {
		return // teszt: nincs hálózat
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	h.LoadImageSizes(ctx, h.CollectImageTargets(c, products, nil, tpl))
}

func (a *App) apiImagesCheck(w http.ResponseWriter, r *http.Request) (any, error) {
	a.mu.Lock()
	targets := h.CollectImageTargets(a.state.Content, a.state.Products, a.partners(), a.template())
	a.mu.Unlock()
	ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancel()
	res := h.CheckImages(ctx, targets)
	sort.SliceStable(res, func(i, j int) bool { return rank(res[i].Status) < rank(res[j].Status) })
	return map[string]any{"results": res}, nil
}

// apiMailSize a kijelölt partnerek kész leveleinek mérete (Gmail-levágás: kb. 100 KB fölött).
// A kampány linkparaméterei (UTM) a Postmark-beállításokból jönnek, mert a küldött levélben is ott vannak.
func (a *App) apiMailSize(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		Only   []int    `json:"only"`
		Emails []string `json:"emails"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	req.Only = a.resolveOnly(req.Only, req.Emails)
	pm := a.loadPostmarkSettings()
	params := h.CampaignUTM(pm.UTM, firstNonEmptyStr(pm.Campaign, "kampany"))
	a.mu.Lock()
	content := cloneContent(a.state.Content)
	products := append([]h.Product{}, a.state.Products...)
	partners := append([]h.Partner{}, a.partners()...)
	tpl := a.template()
	a.mu.Unlock()
	only := req.Only
	if len(partners) > 0 && len(only) == 0 {
		return nil, errors.New("nincs kijelölt partner")
	}
	return h.MeasureMailSizes(content, products, partners, only, tpl, params)
}

func firstNonEmptyStr(v ...string) string {
	for _, s := range v {
		if s = strings.TrimSpace(s); s != "" {
			return s
		}
	}
	return ""
}

func rank(s string) int {
	switch s {
	case "error":
		return 0
	case "warn":
		return 1
	case "ok":
		return 2
	}
	return 3
}

func (a *App) apiOutputBrowse(w http.ResponseWriter, r *http.Request) (any, error) {
	a.mu.Lock()
	dir := a.state.Output.Dir
	a.mu.Unlock()
	path, err := a.pickFolder("Kimeneti mappa kiválasztása", dir)
	if err != nil {
		return nil, err
	}
	if path == "" {
		return map[string]any{"cancelled": true}, nil
	}
	a.mu.Lock()
	a.state.Output.Dir = path
	a.scheduleSave()
	a.mu.Unlock()
	return map[string]any{"dir": path}, nil
}

func (a *App) apiGenerate(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		Only     []int    `json:"only"`
		Emails   []string `json:"emails"`   // a sorszámokhoz tartozó címek (lásd resolveOnly)
		SkipSync bool     `json:"skipSync"` // a partnertörzs frissítése sikertelen volt, a felhasználó mégis kéri
	}
	_ = decode(r, &req)
	req.Only = a.resolveOnly(req.Only, req.Emails)
	// B2B partnertörzs: küldés előtt kötelező frissítés (a leiratkozottak kimaradnak)
	var syncInfo map[string]any
	if a.excelIsB2B() && !req.SkipSync && len(req.Only) > 0 {
		only, info, err := a.refreshB2BBeforeSend(req.Only)
		if err != nil {
			if info != nil {
				return info, nil
			}
			return nil, err
		}
		req.Only, syncInfo = only, info
	}
	a.mu.Lock()
	if a.excel == nil || len(a.excel.Partners) == 0 {
		a.mu.Unlock()
		return nil, errors.New("nincs betöltött partnerlista (Excel)")
	}
	tpl := a.template()
	content := cloneContent(a.state.Content)
	products := append([]h.Product{}, a.state.Products...)
	partners := append([]h.Partner{}, a.excel.Partners...)
	out := a.state.Output
	a.mu.Unlock()
	if len(req.Only) == 0 {
		return nil, errors.New("nincs kiválasztott partner")
	}
	a.loadImageSizes(r.Context(), content, products, tpl)
	res, err := h.Generate(a.assets, tpl, content, products, partners, h.GenerateOptions{
		OutputDir: out.Dir, EML: out.EML, From: out.From, FilePattern: out.FilePattern, Only: req.Only,
	})
	if err != nil || syncInfo == nil {
		return res, err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	return map[string]any{"result": res, "sync": syncInfo, "excel": a.excelViewLocked(), "issues": a.issuesLocked()}, nil
}

func (a *App) apiOpen(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		Path   string `json:"path"`
		Reveal bool   `json:"reveal"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	if req.Path == "" {
		return nil, errors.New("nincs megadva útvonal")
	}
	if _, err := os.Stat(req.Path); err != nil {
		if req.Reveal {
			_ = os.MkdirAll(req.Path, 0o755)
		} else {
			return nil, fmt.Errorf("nem található: %s", req.Path)
		}
	}
	return map[string]any{"ok": true}, openPath(req.Path)
}

func (a *App) apiOpenURL(w http.ResponseWriter, r *http.Request) (any, error) {
	var req struct {
		URL string `json:"url"`
	}
	if err := decode(r, &req); err != nil {
		return nil, err
	}
	u, err := url.Parse(strings.TrimSpace(req.URL))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https" && u.Scheme != "mailto" && u.Scheme != "tel") {
		return nil, errors.New("csak http(s), mailto: vagy tel: link nyitható meg")
	}
	if isUnsubscribeURL(u.String()) {
		return nil, errors.New("leiratkozó linket a program nem nyit meg: a megnyitás azonnal leiratkoztathatja a partnert")
	}
	return map[string]any{"ok": true}, openURL(u.String())
}

func (a *App) takeNoticesLocked() []map[string]string {
	n := a.notices
	a.notices = nil
	return n
}

// previewUnsubscribe a partner leiratkozó linkjének helyettesítője az előnézetben.
const previewUnsubscribe = "#leiratkozo-link-az-elonezetben-letiltva"

// previewLoginToken az előnézetben a partner tokenje helyett (nem érvényes token).
const previewLoginToken = "elonezet-token-helye"

// isUnsubscribeURL igaz, ha a link leiratkozásnak tűnik (ilyet a program soha nem hív meg).
func isUnsubscribeURL(s string) bool {
	l := strings.ToLower(s)
	return strings.Contains(l, "leiratkoz") || strings.Contains(l, "unsubscribe") || strings.Contains(l, "odhlas") || strings.Contains(l, "abmeld")
}

func (a *App) apiContentExport(w http.ResponseWriter, r *http.Request) (any, error) {
	a.mu.Lock()
	data, err := h.ExportJSON(a.state.Content, a.state.Products)
	name := "hirlevel-tartalom_" + time.Now().Format("2006-01-02") + ".json"
	a.mu.Unlock()
	if err != nil {
		return nil, err
	}
	path, err := a.pickSave("Tartalom mentése", documentsDir(), name, []fileFilter{{"Tartalom (JSON)", []string{"*.json"}}})
	if err != nil {
		return nil, err
	}
	if path == "" {
		return map[string]any{"cancelled": true}, nil
	}
	if !strings.HasSuffix(strings.ToLower(path), ".json") {
		path += ".json"
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return nil, err
	}
	return map[string]any{"path": path}, nil
}

func (a *App) apiContentImport(w http.ResponseWriter, r *http.Request) (any, error) {
	path, err := a.pickFile("Tartalom betöltése", documentsDir(), []fileFilter{{"Tartalom (JSON)", []string{"*.json"}}})
	if err != nil {
		return nil, err
	}
	if path == "" {
		return map[string]any{"cancelled": true}, nil
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	c, products, err := h.ImportJSON(data)
	if err != nil {
		return nil, err
	}
	if len(c) == 0 {
		return nil, errors.New("a fájlban nincs felismerhető hírlevél-tartalom")
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	for k, v := range c {
		a.state.Content[k] = v
	}
	if len(products) > 0 {
		a.state.Products = products
	}
	a.scheduleSave()
	return map[string]any{"state": a.state, "issues": a.issuesLocked(), "path": path}, nil
}

func (a *App) apiContentDefaults(w http.ResponseWriter, r *http.Request) (any, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.state.Content = cloneContent(a.defaults)
	a.scheduleSave()
	return map[string]any{"state": a.state, "issues": a.issuesLocked()}, nil
}

func (a *App) apiHeartbeat(w http.ResponseWriter, r *http.Request) (any, error) {
	a.mu.Lock()
	a.lastBeat = time.Now()
	a.mu.Unlock()
	return map[string]any{"ok": true}, nil
}

func (a *App) apiQuit(w http.ResponseWriter, r *http.Request) (any, error) {
	go func() {
		time.Sleep(200 * time.Millisecond)
		a.Quit()
	}()
	return map[string]any{"ok": true}, nil
}

// Quit leállítja a programot.
func (a *App) Quit() { a.quitOnce.Do(func() { close(a.quit) }) }

// ---------------------------------------------------------------------------
// Előnézet

func (a *App) renderPreview(pIdx int, tplID string, assetsBase string) (string, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	tpl := h.FindTemplate(a.tpls(), tplID)
	if tpl == nil {
		tpl = a.template()
	}
	p := h.SamplePartner
	if parts := a.partners(); pIdx >= 0 && pIdx < len(parts) {
		p = parts[pIdx]
	}
	if p.Unsubscribe != "" {
		// a partner valódi leiratkozó linkje az előnézetben nem szerepelhet: egy kattintás
		// (vagy megnyitás a böngészőben) azonnal leiratkoztatná
		p.Unsubscribe = previewUnsubscribe
	}
	if p.Token != "" {
		// a partner tokenje (automatikus bejelentkezés) az előnézetben sem szerepelhet
		p.Token = previewLoginToken
	}
	content := a.state.Content
	if assetsBase != "" {
		// az előnézet a program helyi képeit mutatja (a /assets/ a webes képtárra irányít, ha
		// valami helyben nincs meg): így egy még fel nem töltött sablonkép sem esik szét;
		// a feltöltöttséget a képellenőrzés és a küldés előtti ellenőrzés vizsgálja
		content = cloneContent(a.state.Content)
		content["assets.base"] = ""
	}
	d := h.Build(content, a.state.Products, &p, tpl, assetsBase)
	html, missing := tpl.Render(d)
	if len(missing) > 0 {
		return "", fmt.Errorf("ismeretlen mezők: %s", strings.Join(missing, ", "))
	}
	return h.LightOnly(html), nil
}

func (a *App) writePreview(w http.ResponseWriter, r *http.Request) {
	p, err := strconv.Atoi(r.URL.Query().Get("p"))
	if err != nil {
		p = -1
	}
	html, err := a.renderPreview(p, r.URL.Query().Get("tpl"), "/assets")
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = io.WriteString(w, html)
}

// handleBrowserPreview a rendszer-böngészőben megnyitható előnézet (a token a címben).
func (a *App) handleBrowserPreview(w http.ResponseWriter, r *http.Request) {
	if r.URL.Query().Get("t") != a.token {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	a.writePreview(w, r)
}
