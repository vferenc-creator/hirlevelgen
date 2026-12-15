package main

// Állapot-ellenőrzés (Beállítások › Állapot-ellenőrzés): a program minden bemenetét és kapcsolatát
// megvizsgálja – partnertörzs-források (célcsoportonként), cikktörzsek (országonként), a képtár webcíme,
// FTP, Postmark –, és kiírja, mi nem elérhető, mi hibás, és hol változott a formátum. Semmit nem
// módosít: a partnertörzs egy ideiglenes mappába töltődik le (a helyi partner-adatbázis és a
// leiratkozó linkek érintetlenek), a cikktörzs csak memóriában dolgozódik fel. A jelentés PDF-be
// menthető. Titok (token, jelszó, forráslink) nem kerül a jelentésbe.

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"html/template"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	h "energofish/hirlevel/internal/hirlevel"
)

// DiagItem egy ellenőrzés eredménye.
type DiagItem struct {
	Group   string   `json:"group"`  // Partnertörzs, Cikktörzs, Képtár, Postmark
	Name    string   `json:"name"`   // pl. „B2B HU”, „Magyar (HU)”
	Status  string   `json:"status"` // ok, warn, error, info
	Summary string   `json:"summary"`
	URL     string   `json:"url,omitempty"` // a vizsgált cím (a partnertörzs tokenje rövidítve)
	Details []string `json:"details,omitempty"`
	Millis  int64    `json:"millis"`
}

// DiagReport a teljes állapot-ellenőrzés.
type DiagReport struct {
	Started  time.Time      `json:"started"`
	Millis   int64          `json:"millis"`
	Version  string         `json:"version"`
	Computer string         `json:"computer,omitempty"`
	Items    []DiagItem     `json:"items"`
	Counts   map[string]int `json:"counts"`
}

var diagGroupOrder = map[string]int{"Partnertörzs": 0, "Cikktörzs": 1, "Képtár": 2, "Postmark": 3}

// diagClient a letöltésekhez (tesztekben felülírható).
func (a *App) diagClient() *http.Client {
	if a.diagHTTP != nil {
		return a.diagHTTP
	}
	return &http.Client{Timeout: 5 * time.Minute}
}

func safeMsg(s string) string { return maskEmails(h.MaskSecrets(s)) }

var tokenParamRx = regexp.MustCompile(`(?i)(token=)([0-9a-z]+)`)

// maskSourceURL a partnertörzs-forrás címe a token rövidített alakjával („token=0123…cdef”): a cím
// így megmutatható (pl. a webfejlesztőknek), de a token nem használható fel belőle.
func maskSourceURL(src string) string {
	return tokenParamRx.ReplaceAllStringFunc(src, func(m string) string {
		sm := tokenParamRx.FindStringSubmatch(m)
		return sm[1] + h.MaskToken(sm[2])
	})
}

// runDiagnostics lefuttatja az összes ellenőrzést (párhuzamosan).
func (a *App) runDiagnostics(ctx context.Context) *DiagReport {
	start := time.Now()
	rep := &DiagReport{Started: start, Version: version, Counts: map[string]int{}}
	if n, err := os.Hostname(); err == nil {
		rep.Computer = n
	}
	var mu sync.Mutex
	var wg sync.WaitGroup
	add := func(it DiagItem) {
		it.Summary = safeMsg(it.Summary)
		it.URL = maskEmails(it.URL)
		for i := range it.Details {
			it.Details[i] = safeMsg(it.Details[i])
		}
		mu.Lock()
		rep.Items = append(rep.Items, it)
		mu.Unlock()
	}
	run := func(f func() DiagItem) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			t := time.Now()
			it := f()
			it.Millis = time.Since(t).Milliseconds()
			add(it)
		}()
	}

	// partnertörzs-források
	configured := 0
	for _, g := range h.B2BGroups {
		g := g
		src, _ := a.sourceFor(g.ID)
		if src == "" {
			continue
		}
		configured++
		run(func() DiagItem { return a.diagB2B(ctx, g, src) })
	}
	if configured == 0 {
		add(DiagItem{Group: "Partnertörzs", Name: "Források", Status: "error",
			Summary: "Nincs megadva partnertörzs-forrás: partnereket nem lehet betölteni (Beállítások › Partnertörzs-források)."})
	}

	// cikktörzsek
	a.mu.Lock()
	feedOpts := a.state.Feed
	content := cloneContent(a.state.Content)
	a.mu.Unlock()
	for _, c := range h.FeedCountries {
		c := c
		url := feedOpts.URLFor(c.Code)
		if url == "" {
			url = c.URL
		}
		run(func() DiagItem { return a.diagFeed(ctx, c, url) })
	}

	// képtár: webcím és FTP
	run(func() DiagItem { return a.diagAssetsURL(ctx, content["assets.base"]) })
	run(func() DiagItem { return a.diagFTP(ctx) })

	// Postmark
	t := a.loadPostmarkTokens()
	run(func() DiagItem { return a.diagPostmark(ctx, "Éles szerver", t.Live, true) })
	if t.Sandbox != "" {
		run(func() DiagItem { return a.diagPostmark(ctx, "Sandbox szerver", t.Sandbox, false) })
	}
	wg.Wait()

	sort.SliceStable(rep.Items, func(i, j int) bool {
		gi, gj := diagGroupOrder[rep.Items[i].Group], diagGroupOrder[rep.Items[j].Group]
		if gi != gj {
			return gi < gj
		}
		return rep.Items[i].Name < rep.Items[j].Name
	})
	for _, it := range rep.Items {
		rep.Counts[it.Status]++
	}
	rep.Millis = time.Since(start).Milliseconds()
	return rep
}

// diagB2B a célcsoport exportjának letöltése és ellenőrzése egy ideiglenes mappában.
func (a *App) diagB2B(ctx context.Context, g h.B2BGroup, src string) DiagItem {
	it := DiagItem{Group: "Partnertörzs", Name: g.Label, URL: maskSourceURL(src)}
	dir, err := os.MkdirTemp("", "allapot-partnertorzs")
	if err != nil {
		it.Status, it.Summary = "error", "ideiglenes mappa nem hozható létre: "+err.Error()
		return it
	}
	defer os.RemoveAll(dir)
	s := h.NewB2BStore(dir)
	if a.b2b != nil && a.b2b.Client != nil {
		s.Client = a.b2b.Client
	}
	s.Retries, s.RetryDelay = 1, time.Second
	cctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	res, err := s.Sync(cctx, g.ID, src, true)
	if err != nil {
		it.Status, it.Summary = "error", "Nem elérhető vagy hibás: "+err.Error()
		return it
	}
	r := res.Report
	it.Status = "ok"
	it.Summary = fmt.Sprintf("Elérhető (HTTP %d): %d rekord, %d egyedi partner, formátum: %s.", res.Log.HTTP, r.Records, r.Unique, r.Format)
	warn := func(s string) {
		if it.Status == "ok" {
			it.Status = "warn"
		}
		it.Details = append(it.Details, s)
	}
	// összevetés a gépen lévő partnertörzzsel (az utolsó sikeres szinkron)
	if a.b2b != nil {
		if db, err := a.b2b.DB(g.ID); err == nil && db != nil {
			if last := db.LastImport(); last != nil && last.OK {
				if last.Format != "" && r.Format != "" && last.Format != r.Format {
					warn(fmt.Sprintf("Formátumváltozás: az export eddig „%s” volt, most „%s” (a program mindkettőt kezeli).", last.Format, r.Format))
				}
			}
			if act := db.ActiveCount(); act > 0 {
				it.Details = append(it.Details, fmt.Sprintf("A gépen lévő partnertörzsben %d aktív partner van (utolsó szinkron: %s).", act, db.SyncedAt.Format("2006. 01. 02. 15:04")))
				if float64(r.Unique) < 0.8*float64(act) {
					it.Status = "error"
					it.Details = append(it.Details, fmt.Sprintf("Gyanúsan kevés partner: %d, a gépen lévő %d aktív partner 80%%-a alatt – a szinkron ilyenkor nem inaktivál senkit (biztonsági zár).", r.Unique, act))
				}
			} else {
				it.Details = append(it.Details, "Ezen a gépen még nincs letöltve ez a partnertörzs.")
			}
		}
	}
	if len(r.UnknownKeys) > 0 {
		warn("Új, ismeretlen mezők az exportban (formátumváltozás?): " + strings.Join(r.UnknownKeys, ", "))
	}
	if r.Skipped > 0 {
		warn(fmt.Sprintf("%d hibás rekord kimarad (pl. e-mail cím nélkül).", r.Skipped))
	}
	if r.NoToken > 0 {
		it.Details = append(it.Details, fmt.Sprintf("%d partnernek nincs érvényes tokenje (automatikus bejelentkezés nélkül kapja a levelet).", r.NoToken))
	}
	if r.NoRep > 0 {
		it.Details = append(it.Details, fmt.Sprintf("%d partnernek nincs területi képviselője.", r.NoRep))
	}
	if r.NoMail > 0 {
		warn(fmt.Sprintf("%d partner nem kaphat levelet (pl. hibás leiratkozó link).", r.NoMail))
	}
	if len(r.Duplicates) > 0 {
		it.Details = append(it.Details, fmt.Sprintf("%d duplikált e-mail cím (címenként egy levél megy).", len(r.Duplicates)))
	}
	for _, w := range r.Warnings {
		if strings.Contains(w, "hiányzik") || strings.Contains(w, "szerkezet") {
			warn("Formátumváltozás: " + w)
		}
	}
	return it
}

// diagFeed a cikktörzs letöltése és feldolgozása (memóriában), mezőkitöltöttség-ellenőrzéssel.
func (a *App) diagFeed(ctx context.Context, c h.FeedCountry, url string) DiagItem {
	it := DiagItem{Group: "Cikktörzs", Name: c.Label, URL: url}
	cctx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	req, err := http.NewRequestWithContext(cctx, http.MethodGet, url, nil)
	if err != nil {
		it.Status, it.Summary = "error", "Hibás cím: "+url
		return it
	}
	req.Header.Set("User-Agent", "Energofish-Hirlevel-Generator")
	resp, err := a.diagClient().Do(req)
	if err != nil {
		it.Status, it.Summary = "error", "Nem elérhető: "+h.SafeNetErr(err)
		return it
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		it.Status, it.Summary = "error", fmt.Sprintf("Nem elérhető: a szerver válasza HTTP %d.", resp.StatusCode)
		return it
	}
	var cnt countingReader
	cnt.r = resp.Body
	list, err := h.ParseFeed(&cnt)
	if err != nil {
		it.Status, it.Summary = "error", "Hibás vagy megváltozott formátum: "+err.Error()
		return it
	}
	if v := strings.TrimSpace(resp.Header.Get("Last-Modified")); v != "" {
		it.Details = append(it.Details, "Utolsó módosítás a szerveren: "+v)
	}
	noName, noPrice, noImg, noLink := 0, 0, 0, 0
	for i := range list {
		p := &list[i]
		if strings.TrimSpace(p.Name) == "" {
			noName++
		}
		if p.Retail <= 0 && p.Wholesale <= 0 {
			noPrice++
		}
		if len(p.Images) == 0 {
			noImg++
		}
		if strings.TrimSpace(p.Link) == "" {
			noLink++
		}
	}
	n := len(list)
	it.Status = "ok"
	it.Summary = fmt.Sprintf("Elérhető: %d cikk, %.1f MB.", n, float64(cnt.n)/1e6)
	pct := func(k int) int { return k * 100 / n }
	check := func(k int, what string) {
		if k*2 > n { // a cikkek többségénél hiányzik: a szerkezet valószínűleg megváltozott
			it.Status = "warn"
			it.Details = append(it.Details, fmt.Sprintf("Formátumváltozás? A cikkek %d%%-ánál hiányzik: %s.", pct(k), what))
		} else if k > 0 {
			it.Details = append(it.Details, fmt.Sprintf("%d cikknél (%d%%) hiányzik: %s.", k, pct(k), what))
		}
	}
	check(noName, "név")
	check(noPrice, "ár")
	check(noImg, "kép")
	check(noLink, "webshop-link")
	// összevetés a gépen tárolt (legutóbb letöltött) változattal
	a.mu.Lock()
	st := a.feedStore(c.Code).Status()
	a.mu.Unlock()
	if st.Ready && st.Count > 0 && n < st.Count*8/10 {
		it.Status = "warn"
		it.Details = append(it.Details, fmt.Sprintf("Sokkal kevesebb cikk, mint a gépen tárolt változatban (%d).", st.Count))
	}
	return it
}

type countingReader struct {
	r io.Reader
	n int64
}

func (c *countingReader) Read(p []byte) (int, error) {
	k, err := c.r.Read(p)
	c.n += int64(k)
	return k, err
}

// diagAssetsURL a képtár webcíme: elérhető-e, és ott van-e a logó (a sablonok mindegyike használja).
func (a *App) diagAssetsURL(ctx context.Context, base string) DiagItem {
	it := DiagItem{Group: "Képtár", Name: "Webcím"}
	base = strings.TrimRight(strings.TrimSpace(base), "/")
	if base == "" {
		it.Status, it.Summary = "warn", "A képtár webcíme üres (Tartalom › Alapadatok): kiküldéshez kötelező."
		return it
	}
	if !strings.HasPrefix(base, "https://") && !strings.HasPrefix(base, "http://") {
		it.Status, it.Summary = "error", "A képtár webcíme nem webcím: "+base
		return it
	}
	url := base + "/energofish-mark-light.png"
	it.URL = base + "/"
	cctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(cctx, http.MethodGet, url, nil)
	resp, err := a.diagClient().Do(req)
	if err != nil {
		it.Status, it.Summary = "error", "Nem elérhető: "+h.SafeNetErr(err)
		return it
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4<<20))
	ct := resp.Header.Get("Content-Type")
	switch {
	case resp.StatusCode != http.StatusOK:
		it.Status, it.Summary = "error", fmt.Sprintf("A logó nem tölthető le (HTTP %d) – a képtár nincs feltöltve, vagy rossz a webcím.", resp.StatusCode)
	case !strings.HasPrefix(ct, "image/"):
		it.Status, it.Summary = "warn", "A logó helyén nem kép van ("+ct+") – ellenőrizd a webcímet."
	default:
		it.Status, it.Summary = "ok", "Elérhető, a képek letölthetők."
	}
	it.Details = []string{"Vizsgált kép: " + url}
	return it
}

// diagFTP bejelentkezés és a képtár mappájának listázása.
func (a *App) diagFTP(ctx context.Context) DiagItem {
	it := DiagItem{Group: "Képtár", Name: "FTP-feltöltés"}
	s := a.loadFTPSettings()
	pw := a.loadFTPPassword()
	if !s.configured() {
		it.Status, it.Summary = "info", "Nincs beállítva (Beállítások › Képtár (FTP)); a képtárat kézzel kell feltölteni."
		return it
	}
	if pw == "" {
		it.Status, it.Summary = "error", "Nincs megadva az FTP-jelszó."
		return it
	}
	port := s.Port
	if port == 0 {
		port = 21
	}
	it.URL = fmt.Sprintf("ftp://%s:%d%s (felhasználó: %s)", s.Host, port, s.RemoteDir, s.User)
	cctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	c, secure, note, err := a.ftpConnect(cctx, s, pw)
	if err != nil {
		it.Status, it.Summary = "error", "Nem sikerült csatlakozni: "+err.Error()
		return it
	}
	defer c.Quit()
	files, err := ftpRemote{c}.List(s.RemoteDir)
	if err != nil {
		it.Status, it.Summary = "error", "A képtár mappája nem olvasható: "+err.Error()
		return it
	}
	n := 0
	for k := range files {
		if !strings.HasSuffix(k, "/") {
			n++
		}
	}
	mode := "titkosított (FTPS)"
	if !secure {
		mode = "titkosítás nélküli"
	}
	it.Status, it.Summary = "ok", fmt.Sprintf("Csatlakozás rendben (%s), a képtár mappájában %d fájl van.", mode, n)
	if note != "" {
		it.Details = append(it.Details, note)
	}
	if !secure {
		it.Status = "warn"
		it.Details = append(it.Details, "A kapcsolat nem titkosított: a jelszó titkosítás nélkül megy át.")
	}
	return it
}

// diagPostmark a token, az üzenetfolyam és a leiratkozás-kezelés ellenőrzése.
func (a *App) diagPostmark(ctx context.Context, name, token string, live bool) DiagItem {
	it := DiagItem{Group: "Postmark", Name: name}
	if token == "" {
		it.Status, it.Summary = "warn", "Nincs megadva token: kiküldeni nem lehet (Küldés › Postmark beállítások)."
		return it
	}
	s := a.loadPostmarkSettings()
	cctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	c := a.postmarkClient(token)
	it.URL = strings.TrimRight(c.BaseURL, "/") + "/message-streams/" + s.Stream
	st, err := c.Stream(cctx, s.Stream)
	if err != nil {
		it.Status, it.Summary = "error", "Nem elérhető vagy hibás token: "+err.Error()
		return it
	}
	it.Status = "ok"
	v := streamView(st)
	it.Summary = fmt.Sprintf("Kapcsolat rendben, üzenetfolyam: %s.", s.Stream)
	if hnd, _ := v["handling"].(string); hnd != "" {
		it.Details = append(it.Details, "Leiratkozás-kezelés: "+hnd)
		if live && hnd != "Custom" {
			it.Status = "warn"
			it.Details = append(it.Details, "Éles küldéshez a „Manage unsubscribes on your own” (Custom) beállítás kell.")
		}
	}
	if sup, err := c.Suppressions(cctx, s.Stream); err == nil {
		it.Details = append(it.Details, fmt.Sprintf("Letiltott címek: %d.", len(sup)))
	}
	return it
}

func (a *App) apiDiagRun(w http.ResponseWriter, r *http.Request) (any, error) {
	rep := a.runDiagnostics(r.Context())
	a.mu.Lock()
	a.lastDiag = rep
	a.mu.Unlock()
	return rep, nil
}

// ---------------------------------------------------------------------------
// PDF

var diagTmpl = template.Must(template.New("allapot").Funcs(template.FuncMap{
	"label": func(s string) string {
		return map[string]string{"ok": "rendben", "warn": "figyelem", "error": "hiba", "info": "tájékoztatás"}[s]
	},
	"when": func(t time.Time) string { return t.Format("2006. 01. 02. 15:04") },
	"secs": func(ms int64) string { return fmt.Sprintf("%.1f s", float64(ms)/1000) },
}).Parse(`<!DOCTYPE html><html lang="hu"><head><meta charset="utf-8"><title>Állapot-ellenőrzés</title>
<style>
@page{size:A4;margin:16mm 14mm}
body{font-family:"Segoe UI",Arial,sans-serif;color:#231F20;font-size:10.5pt}
h1{font-size:18pt;margin:0 0 2mm}h2{font-size:12.5pt;margin:7mm 0 2mm;border-bottom:2px solid #F1A32B;padding-bottom:1mm}
.meta{color:#666;margin-bottom:4mm}.sum span{display:inline-block;margin-right:5mm;font-weight:700}
table{width:100%;border-collapse:collapse;page-break-inside:auto}tr{page-break-inside:avoid}
td{border-bottom:1px solid #E5E5E5;padding:2mm 2mm;vertical-align:top}td.n{width:34mm;font-weight:700}td.s{width:24mm}
.pill{display:inline-block;padding:.5mm 2mm;border-radius:3mm;font-size:8.5pt;font-weight:700}
.ok{background:#E7F4EA;color:#2E7D32}.warn{background:#FFF3DC;color:#9A5B00}.error{background:#FDE7E7;color:#C62828}.info{background:#EEF1F5;color:#455A64}
ul{margin:1mm 0 0 4mm;padding:0;color:#444;font-size:9.5pt}.t{color:#999;font-size:8.5pt}
.u{font-family:Consolas,"Courier New",monospace;font-size:8.5pt;color:#555;word-break:break-all;margin-top:1mm}
.note{color:#666;font-size:9pt;margin-top:2mm}
</style></head><body>
<h1>Energofish Partnerhírlevél-generátor – állapot-ellenőrzés</h1>
<div class="meta">{{when .Started}} · programverzió {{.Version}}{{if .Computer}} · gép: {{.Computer}}{{end}} · időtartam: {{secs .Millis}}</div>
<div class="sum"><span class="pill ok">{{index .Counts "ok"}} rendben</span><span class="pill warn">{{index .Counts "warn"}} figyelem</span><span class="pill error">{{index .Counts "error"}} hiba</span><span class="pill info">{{index .Counts "info"}} tájékoztatás</span></div>
{{$g := ""}}{{range .Items}}{{if ne .Group $g}}{{if $g}}</table>{{end}}{{$g = .Group}}<h2>{{.Group}}</h2><table>{{end}}
<tr><td class="n">{{.Name}}</td><td class="s"><span class="pill {{.Status}}">{{label .Status}}</span></td><td>{{.Summary}}{{if .URL}}<div class="u">{{.URL}}</div>{{end}}{{if .Details}}<ul>{{range .Details}}<li>{{.}}</li>{{end}}</ul>{{end}} <span class="t">{{secs .Millis}}</span></td></tr>
{{end}}{{if $g}}</table>{{end}}
<h2>Használt címek</h2>
<table>{{range .Items}}{{if .URL}}<tr><td class="n">{{.Group}} – {{.Name}}</td><td><div class="u">{{.URL}}</div></td></tr>{{end}}{{end}}</table>
<div class="note">A partnertörzs-források tokenje rövidítve szerepel (első és utolsó 4 karakter): a token titkos hozzáférési kulcs, ezért nem kerül a jelentésbe. A teljes linkek a program Beállítások › Partnertörzs-források részében vannak. Jelszó és Postmark-token sem kerül a jelentésbe.</div>
</body></html>`))

func renderDiagHTML(rep *DiagReport) ([]byte, error) {
	var b bytes.Buffer
	err := diagTmpl.Execute(&b, rep)
	return b.Bytes(), err
}

// findPDFBrowser a PDF-nyomtatáshoz használt böngésző (Windowson a beépített Microsoft Edge).
func findPDFBrowser() string {
	var cands []string
	if runtime.GOOS == "windows" {
		for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			if d := os.Getenv(env); d != "" {
				cands = append(cands, filepath.Join(d, "Microsoft", "Edge", "Application", "msedge.exe"))
			}
		}
	}
	for _, c := range cands {
		if st, err := os.Stat(c); err == nil && !st.IsDir() {
			return c
		}
	}
	for _, n := range []string{"msedge", "microsoft-edge", "google-chrome", "chromium", "chromium-browser"} {
		if p, err := exec.LookPath(n); err == nil {
			return p
		}
	}
	return ""
}

// htmlToPDF a HTML-fájlt PDF-be nyomtatja a böngészővel (fej- és lábléc nélkül). A böngésző egy
// ideiglenes, ékezet nélküli helyre ír, onnan másoljuk a cél helyére; ha az új fej nélküli mód nem ad
// fájlt, a régivel is próbálkozik. A részletek a naplóba kerülnek.
func htmlToPDF(ctx context.Context, browser, htmlPath, pdfPath string) error {
	work, err := os.MkdirTemp("", "allapot-pdf")
	if err != nil {
		return err
	}
	defer os.RemoveAll(work)
	tmpPDF := filepath.Join(work, "jelentes.pdf")
	var last string
	for i, mode := range []string{"--headless=new", "--headless"} {
		prof := filepath.Join(work, fmt.Sprintf("profil%d", i))
		cctx, cancel := context.WithTimeout(ctx, 90*time.Second)
		cmd := exec.CommandContext(cctx, browser, mode, "--disable-gpu", "--no-first-run", "--no-default-browser-check",
			"--disable-extensions", "--user-data-dir="+prof, "--no-pdf-header-footer", "--print-to-pdf="+tmpPDF,
			"file:///"+filepath.ToSlash(htmlPath))
		hideWindow(cmd)
		// a program saját WebView2-beállításai (adatmappa stb.) ne hassanak a nyomtató böngészőre
		for _, e := range os.Environ() {
			if !strings.HasPrefix(strings.ToUpper(e), "WEBVIEW2_") {
				cmd.Env = append(cmd.Env, e)
			}
		}
		out, rerr := cmd.CombinedOutput()
		cancel()
		// a böngésző néha a kilépés után fejezi be az írást
		for w := 0; w < 20; w++ {
			if st, e := os.Stat(tmpPDF); e == nil && st.Size() > 0 {
				break
			}
			time.Sleep(250 * time.Millisecond)
		}
		if st, e := os.Stat(tmpPDF); e == nil && st.Size() > 0 {
			data, err := os.ReadFile(tmpPDF)
			if err != nil {
				return err
			}
			if err := os.WriteFile(pdfPath, data, 0o644); err != nil {
				return fmt.Errorf("a PDF elkészült, de nem menthető ide: %s (%v)", pdfPath, err)
			}
			return nil
		}
		msg := strings.TrimSpace(string(out))
		if len(msg) > 400 {
			msg = msg[len(msg)-400:]
		}
		last = fmt.Sprintf("%s: %v %s", mode, rerr, msg)
		log.Printf("PDF-nyomtatás sikertelen (%s, %s): %v %s", filepath.Base(browser), mode, rerr, msg)
	}
	return fmt.Errorf("a böngésző nem készítette el a PDF-et (%s)", last)
}

// apiDiagPDF a legutóbbi állapot-ellenőrzés mentése PDF-be (a hely a mentési ablakban választható).
func (a *App) apiDiagPDF(w http.ResponseWriter, r *http.Request) (any, error) {
	a.mu.Lock()
	rep := a.lastDiag
	out := a.state.Output.Dir
	a.mu.Unlock()
	if rep == nil {
		return nil, errors.New("előbb futtasd le az ellenőrzést")
	}
	browser := findPDFBrowser()
	if browser == "" {
		return nil, errors.New("a PDF-hez a Microsoft Edge kell, de nem található ezen a gépen")
	}
	html, err := renderDiagHTML(rep)
	if err != nil {
		return nil, err
	}
	dir := out
	if st, err := os.Stat(dir); err != nil || !st.IsDir() {
		dir = documentsDir()
	}
	name := "allapot-ellenorzes_" + rep.Started.Format("2006-01-02_15-04") + ".pdf"
	path, err := a.pickSave("Állapot-ellenőrzés mentése PDF-be", dir, name, []fileFilter{{"PDF-dokumentum", []string{"*.pdf"}}})
	if err != nil {
		return nil, err
	}
	if path == "" {
		return map[string]any{"cancelled": true}, nil
	}
	if !strings.HasSuffix(strings.ToLower(path), ".pdf") {
		path += ".pdf"
	}
	if err := a.writeDiagPDF(r.Context(), rep, path); err != nil {
		// tartalék: a jelentés HTML-ben (böngészőben megnyitható, onnan nyomtatható / PDF-be menthető)
		hp := strings.TrimSuffix(path, filepath.Ext(path)) + ".html"
		if werr := os.WriteFile(hp, html, 0o644); werr == nil {
			log.Printf("állapot-ellenőrzés: PDF helyett HTML: %v", err)
			return map[string]any{"ok": true, "path": hp, "html": true, "pdfError": err.Error()}, nil
		}
		return nil, err
	}
	return map[string]any{"ok": true, "path": path}, nil
}

// writeDiagPDF a jelentés PDF-be írása a megadott helyre.
func (a *App) writeDiagPDF(ctx context.Context, rep *DiagReport, path string) error {
	browser := findPDFBrowser()
	if browser == "" {
		return errors.New("a PDF-hez a Microsoft Edge kell, de nem található ezen a gépen")
	}
	html, err := renderDiagHTML(rep)
	if err != nil {
		return err
	}
	tmp, err := os.MkdirTemp("", "allapot-html")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	hp := filepath.Join(tmp, "allapot.html")
	if err := os.WriteFile(hp, html, 0o600); err != nil {
		return err
	}
	return htmlToPDF(ctx, browser, hp, path)
}

// runPDFTest a -pdfteszt kapcsoló: állapot-ellenőrzés a megadott beállításokkal, majd PDF a megadott
// helyre – ugyanazzal az úttal, mint a felület „Mentés PDF-be…” gombja (mentési ablak nélkül).
func runPDFTest(configDir, out string) error {
	app, err := NewApp(configDir)
	if err != nil {
		return err
	}
	rep := app.runDiagnostics(context.Background())
	for _, it := range rep.Items {
		log.Printf("%s / %s: %s – %s", it.Group, it.Name, it.Status, it.Summary)
	}
	abs, err := filepath.Abs(out)
	if err != nil {
		return err
	}
	return app.writeDiagPDF(context.Background(), rep, abs)
}
