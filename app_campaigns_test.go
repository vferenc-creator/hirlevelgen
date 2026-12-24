package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCampaigns(t *testing.T) {
	dir := t.TempDir()
	app, err := NewApp(dir)
	if err != nil {
		t.Fatal(err)
	}
	flushOnCleanup(t, app)
	srv := httptest.NewServer(app.routes())
	defer srv.Close()

	// partnerhalmaz a partnertörzsből (kézzel letöltött export)
	data, err := os.ReadFile("internal/hirlevel/testdata/b2b-minta.json")
	if err != nil {
		t.Fatal(err)
	}
	req, _ := http.NewRequest(http.MethodPost, srv.URL+"/api/b2b/import", bytes.NewReader(data))
	req.Header.Set("X-Token", app.token)
	req.Header.Set("X-Group", "B2B_HU")
	req.Header.Set("X-Filename", "export.json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if code, ld := call(t, srv, app.token, "/api/b2b/load", map[string]any{"group": "B2B_HU", "filter": map[string]any{"reps": []string{"ZSO"}}, "name": "Zsófi partnerei"}); code != 200 {
		t.Fatalf("halmaz: %v", ld)
	}

	// egy partner kézzel kivéve: a kampány megjegyzi (kivonatként, e-mail cím nélkül)
	offOf := func() []any {
		_, ini := call(t, srv, app.token, "/api/init", nil)
		return ini["excel"].(map[string]any)["off"].([]any)
	}
	app.mu.Lock()
	outMail := app.excel.Partners[1].Email
	app.mu.Unlock()
	if len(offOf()) != 0 {
		t.Error("alapból mindenki kijelölt")
	}
	call(t, srv, app.token, "/api/b2b/selection", map[string]any{"off": []string{strings.ToUpper(outMail), "nincs@ilyen.hu"}})
	if off := offOf(); len(off) != 1 || off[0].(float64) != 1 {
		t.Fatalf("kivett partner: %v", off)
	}

	// mentés új kampányként
	app.mu.Lock()
	app.state.Content["meta.subject"] = "Őszi ajánlat"
	app.state.Products = app.state.Products[:2]
	app.mu.Unlock()
	pm := app.loadPostmarkSettings()
	pm.Campaign = "2026-10 ősz"
	_ = app.savePostmarkSettings(pm)
	if code, r := call(t, srv, app.token, "/api/campaigns/save", map[string]any{"name": "  "}); code != 400 {
		t.Errorf("üres név: %v", r)
	}
	_, r := call(t, srv, app.token, "/api/campaigns/save", map[string]any{"name": "Ősz 2026"})
	list := r["campaigns"].([]any)
	if len(list) != 1 || r["current"].(map[string]any)["name"] != "Ősz 2026" {
		t.Fatalf("mentés: %v", r)
	}
	c0 := list[0].(map[string]any)
	id := c0["id"].(string)
	if c0["subject"] != "Őszi ajánlat" || c0["products"].(float64) != 2 || c0["partnerSet"] != "B2B_HU · Zsófi partnerei" || c0["sendName"] != "2026-10 ősz" || c0["current"] != true {
		t.Errorf("lista: %v", c0)
	}
	raw, _ := os.ReadFile(filepath.Join(dir, "kampanyok", id+".json"))
	for _, secret := range []string{"leiratkozas.html", "3130303031abab", "bolt1@example.com", outMail, "HORGÁSZ CENTRUM"} {
		if len(raw) == 0 || strings.Contains(string(raw), secret) {
			t.Errorf("partneradat vagy token a kampányfájlban: %s", secret)
		}
	}
	if code, _ := call(t, srv, app.token, "/api/campaigns/save", map[string]any{"name": "ősz 2026"}); code != 400 {
		t.Error("azonos név (kis-nagybetű nélkül)")
	}

	// duplikálás, átnevezés
	_, r = call(t, srv, app.token, "/api/campaigns/duplicate", map[string]any{"id": id, "name": "Tél 2026"})
	if len(r["campaigns"].([]any)) != 2 || r["current"].(map[string]any)["id"] != id {
		t.Fatalf("duplikálás: %v", r)
	}
	var winter string
	for _, c := range r["campaigns"].([]any) {
		if m := c.(map[string]any); m["name"] == "Tél 2026" {
			winter = m["id"].(string)
		}
	}
	_, r = call(t, srv, app.token, "/api/campaigns/rename", map[string]any{"id": winter, "name": "Tél 2026 – v2"})
	if r["campaigns"] == nil {
		t.Fatalf("átnevezés: %v", r)
	}

	// a mostani munka megváltozik, majd a kampány újranyitása visszahozza
	app.mu.Lock()
	app.state.Content["meta.subject"] = "Valami más"
	app.state.Products = nil
	app.excel, app.b2bSet.Loaded = nil, nil
	app.mu.Unlock()
	pm.Campaign = "más"
	_ = app.savePostmarkSettings(pm)
	_, r = call(t, srv, app.token, "/api/campaigns/open", map[string]any{"id": winter})
	if r["ok"] != true || r["name"] != "Tél 2026 – v2" || len(r["notes"].([]any)) != 0 {
		t.Fatalf("megnyitás: %v", r)
	}
	app.mu.Lock()
	if app.state.Content["meta.subject"] != "Őszi ajánlat" || len(app.state.Products) != 2 || app.excel == nil || app.excel.Source != "b2b" ||
		len(app.excel.Partners) != 3 || app.campaign != winter || app.campaignName != "Tél 2026 – v2" {
		t.Errorf("állapot: %q %d %v %q", app.state.Content["meta.subject"], len(app.state.Products), app.excel != nil, app.campaignName)
	}
	app.mu.Unlock()
	// a másolat új küldés: saját küldési nevet kap, különben mindenki „már elküldve” lenne
	if n := app.loadPostmarkSettings().Campaign; n != "tel-2026" {
		t.Errorf("a másolat küldési neve: %q", n)
	}
	call(t, srv, app.token, "/api/campaigns/open", map[string]any{"id": id})
	if n := app.loadPostmarkSettings().Campaign; n != "2026-10 ősz" {
		t.Errorf("az eredeti küldési neve: %q", n)
	}
	// mentés: a felületen beírt (még nem használt) név is megmarad; új kampány nem örökölheti másikét
	if _, r := call(t, srv, app.token, "/api/campaigns/save", map[string]any{"id": id, "sendName": "beirt-nev"}); r["sendName"] != "beirt-nev" || app.loadPostmarkSettings().Campaign != "beirt-nev" {
		t.Errorf("beírt küldési név: %v", r["sendName"])
	}
	_, r = call(t, srv, app.token, "/api/campaigns/save", map[string]any{"name": "Harmadik – próba!", "sendName": "beirt-nev"})
	if r["sendName"] != "harmadik-proba" {
		t.Errorf("új kampány küldési neve: %v", r["sendName"])
	}
	call(t, srv, app.token, "/api/campaigns/delete", map[string]any{"id": app.campaign})
	call(t, srv, app.token, "/api/campaigns/open", map[string]any{"id": winter})
	if off := offOf(); len(off) != 1 || off[0].(float64) != 1 {
		t.Errorf("a kampány megnyitása után a kivett partner: %v", off)
	}
	_, ini := call(t, srv, app.token, "/api/init", nil)
	if ini["campaign"].(map[string]any)["name"] != "Tél 2026 – v2" {
		t.Errorf("init: %v", ini["campaign"])
	}

	// a megnyitott kampány újraindítás után is megmarad
	app.saveNow()
	app2, err := NewApp(dir)
	if err != nil {
		t.Fatal(err)
	}
	flushOnCleanup(t, app2)
	if app2.campaign != winter {
		t.Errorf("újraindítás: %q", app2.campaign)
	}
	app2.mu.Lock()
	if off := app2.offLocked(); len(off) != 1 || off[0] != 1 {
		t.Errorf("újraindítás után a kivett partner: %v", off)
	}
	app2.mu.Unlock()
	if raw, _ := os.ReadFile(filepath.Join(dir, "beallitasok.json")); len(raw) == 0 || strings.Contains(string(raw), outMail) {
		t.Error("e-mail cím a beállításokban")
	}
	// másik halmaz: mindenki kijelölt
	call(t, srv, app.token, "/api/b2b/load", map[string]any{"group": "B2B_HU", "filter": map[string]any{}, "name": "Mind"})
	if off := offOf(); len(off) != 0 {
		t.Errorf("új halmaznál a régi kijelölés: %v", off)
	}

	// hibás azonosító, törlés
	if code, _ := call(t, srv, app.token, "/api/campaigns/open", map[string]any{"id": "../beallitasok"}); code != 400 {
		t.Error("érvénytelen azonosító")
	}
	_, r = call(t, srv, app.token, "/api/campaigns/delete", map[string]any{"id": winter})
	if len(r["campaigns"].([]any)) != 1 || r["current"] != nil {
		t.Errorf("törlés: %v", r)
	}
}
