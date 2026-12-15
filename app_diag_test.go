package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	h "energofish/hirlevel/internal/hirlevel"
)

func TestDiagnostics(t *testing.T) {
	const tok = "0123456789abcdef0123456789abcdef" // kitalált
	b2b, _ := os.ReadFile("internal/hirlevel/testdata/b2b-minta.json")
	feed, _ := os.ReadFile("internal/hirlevel/testdata/feed-minta.xml")
	logo, _ := os.ReadFile("assets/energofish-mark-light.png")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.Contains(r.URL.Path, "leiratkozas"):
			t.Error("a leiratkozó linket meghívták!")
		case r.URL.Path == "/export":
			if r.URL.Query().Get("token") != tok {
				http.Error(w, "forbidden", 403)
				return
			}
			_, _ = w.Write(b2b)
		case r.URL.Path == "/feed/termekadatok_hu.xml":
			_, _ = w.Write(feed)
		case r.URL.Path == "/feed/termekadatok_cz.xml": // megváltozott formátum
			_, _ = w.Write([]byte(`<?xml version="1.0"?><products><item/></products>`))
		case strings.HasPrefix(r.URL.Path, "/feed/"): // a többi ország most nem elérhető
			http.NotFound(w, r)
		case r.URL.Path == "/kepek/energofish-mark-light.png":
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write(logo)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	dir := t.TempDir()
	app, err := NewApp(dir)
	if err != nil {
		t.Fatal(err)
	}
	flushOnCleanup(t, app)
	if err := app.saveSources(map[string]string{"B2B_HU": srv.URL + "/export?action=export&token=" + tok,
		"B2B_SK": srv.URL + "/export?action=export&token=" + strings.Repeat("f", 32)}); err != nil {
		t.Fatal(err)
	}
	app.mu.Lock()
	app.state.Feed.URLs = map[string]string{}
	for _, c := range h.FeedCountries {
		app.state.Feed.URLs[c.Code] = srv.URL + "/feed/termekadatok_" + c.Code + ".xml"
	}
	app.state.Content["assets.base"] = srv.URL + "/kepek/"
	app.mu.Unlock()
	api := httptest.NewServer(app.routes())
	defer api.Close()

	code, r := call(t, api, app.token, "/api/diag/run", nil)
	if code != 200 {
		t.Fatalf("futtatás: %d %v", code, r)
	}
	raw, _ := json.Marshal(r)
	if strings.Contains(string(raw), tok) || strings.Contains(string(raw), "ffffffffffffffff") || strings.Contains(string(raw), "bolt1@example.com") {
		t.Error("titok vagy teljes e-mail cím az eredményben")
	}
	byName := map[string]map[string]any{}
	for _, x := range r["items"].([]any) {
		it := x.(map[string]any)
		byName[it["group"].(string)+"/"+it["name"].(string)] = it
	}
	want := map[string]string{
		"Partnertörzs/B2B HU":    "warn",  // a minta szándékosan tartalmaz új mezőket és hibás rekordokat
		"Partnertörzs/B2B SK":    "error", // rossz token
		"Cikktörzs/Magyar (HU)":  "ok",
		"Cikktörzs/Cseh (CZ)":    "error", // formátumváltozás
		"Cikktörzs/Osztrák (AT)": "error", // nem elérhető
		"Képtár/Webcím":          "ok",
		"Képtár/FTP-feltöltés":   "info",
		"Postmark/Éles szerver":  "warn",
	}
	for k, st := range want {
		it := byName[k]
		if it == nil {
			t.Errorf("hiányzik: %s (%v)", k, keys(byName))
			continue
		}
		if it["status"] != st {
			t.Errorf("%s: %v (%v várt) – %v %v", k, it["status"], st, it["summary"], it["details"])
		}
	}
	if s := byName["Cikktörzs/Cseh (CZ)"]["summary"].(string); !strings.Contains(s, "formátum") {
		t.Errorf("formátumváltozás üzenete: %s", s)
	}
	if s := byName["Partnertörzs/B2B HU"]["summary"].(string); !strings.Contains(s, "rekord") {
		t.Errorf("partnertörzs: %s", s)
	}
	if d, _ := json.Marshal(byName["Partnertörzs/B2B HU"]["details"]); !strings.Contains(string(d), "Uj_mezo") || !strings.Contains(string(d), "formátumváltozás") {
		t.Errorf("az új mező (formátumváltozás) nincs jelezve: %s", d)
	}
	// a használt címek: a cikktörzsé pontosan, a partnertörzsé rövidített tokennel
	if u := byName["Partnertörzs/B2B HU"]["url"].(string); u != srv.URL+"/export?action=export&token=0123…cdef" {
		t.Errorf("partnertörzs címe: %s", u)
	}
	if u := byName["Cikktörzs/Magyar (HU)"]["url"].(string); u != srv.URL+"/feed/termekadatok_hu.xml" {
		t.Errorf("cikktörzs címe: %s", u)
	}
	if u := byName["Képtár/Webcím"]["url"].(string); u != srv.URL+"/kepek/" {
		t.Errorf("képtár címe: %s", u)
	}

	// a gépen lévő partnertörzs nem változott (a letöltés ideiglenes mappába ment)
	if m, _ := filepath.Glob(filepath.Join(dir, "partnertorzs-*")); len(m) != 0 {
		t.Errorf("az ellenőrzés a valódi partnertörzshöz nyúlt: %v", m)
	}

	// a PDF alapja: HTML jelentés titkok nélkül
	app.mu.Lock()
	rep := app.lastDiag
	app.mu.Unlock()
	html, err := renderDiagHTML(rep)
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{"állapot-ellenőrzés", "Partnertörzs", "Cikktörzs", "Cseh (CZ)", "hiba", "rendben", "Használt címek", "/feed/termekadatok_cz.xml", "token=0123…cdef"} {
		if !strings.Contains(string(html), s) {
			t.Errorf("a jelentésből hiányzik: %s", s)
		}
	}
	if strings.Contains(string(html), tok) {
		t.Error("token a jelentésben")
	}
}

func keys(m map[string]map[string]any) []string {
	var out []string
	for k := range m {
		out = append(out, k)
	}
	return out
}
