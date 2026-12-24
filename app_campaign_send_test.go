package main

import (
	"os"
	"path/filepath"
	"testing"

	h "energofish/hirlevel/internal/hirlevel"
)

// Küldési név nélkül mentett kampány: megnyitáskor kapott neve megmarad. Enélkül a küldés utáni újranyitás új
// nevet adna, és a napló híján mindenki másodszor is megkapná a levelet.
func TestCampaignSendNameSticks(t *testing.T) {
	app, srv := newTestServer(t)
	_, r := call(t, srv, app.token, "/api/campaigns/save", map[string]any{"name": "Téli levél"})
	id := r["current"].(map[string]any)["id"].(string)
	open := func() string {
		if code, r := call(t, srv, app.token, "/api/campaigns/open", map[string]any{"id": id}); code != 200 {
			t.Fatal(r)
		}
		return app.loadPostmarkSettings().Campaign
	}
	if c, _ := app.readCampaign(id); c == nil || c.SendName == "" {
		t.Error("küldési név nélkül mentődött")
	} else { // régi változatból származó fájl: név nélkül
		c.SendName = ""
		if err := app.writeCampaign(c); err != nil {
			t.Fatal(err)
		}
	}
	first := open()
	p := h.SendLogPath(app.state.Output.Dir, first, h.ModeLive)
	_ = os.MkdirAll(filepath.Dir(p), 0o755)
	if err := os.WriteFile(p, []byte("x"), 0o644); err != nil { // kiment élesben
		t.Fatal(err)
	}
	if again := open(); first == "" || again != first {
		t.Errorf("küldés után új küldési név: %q → %q", first, again)
	}
}

// Mentés után, a Küldés lépésben átírt névvel kiküldött kampány újranyitva a kiküldött nevet hozza vissza.
func TestCampaignKeepsSentName(t *testing.T) {
	app, srv := newTestServer(t)
	_, r := call(t, srv, app.token, "/api/campaigns/save", map[string]any{"name": "Téli levél", "sendName": "regi-nev"})
	id := r["current"].(map[string]any)["id"].(string)
	app.rememberSendName("uj-nev")
	call(t, srv, app.token, "/api/campaigns/open", map[string]any{"id": id})
	if got := app.loadPostmarkSettings().Campaign; got != "uj-nev" {
		t.Errorf("küldési név: %q", got)
	}
}

// A belső teszt emléke mentett kampány nélkül is megmarad újraindítás után.
func TestLastTestSurvivesRestart(t *testing.T) {
	dir := t.TempDir()
	app, err := NewApp(dir)
	if err != nil {
		t.Fatal(err)
	}
	flushOnCleanup(t, app)
	app.lastTest = &lastTest{Fingerprint: "abc"}
	app.saveNow()
	again, err := NewApp(dir)
	if err != nil {
		t.Fatal(err)
	}
	flushOnCleanup(t, again)
	if again.lastTest == nil || again.lastTest.Fingerprint != "abc" {
		t.Error("elveszett a belső teszt emléke")
	}
}
