package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestVPNLogState(t *testing.T) {
	const up = "2026-12-24 16:33:45 Initialization Sequence Completed\n"
	for log, want := range map[string]bool{
		"": false, "indul\n": false, up: true,
		up + "2026-12-24 16:33:47 SIGTERM[hard,] received, process exiting\n":           false,
		up + "SIGUSR1[soft,ping-restart] received, process restarting\nRestart pause\n": false,
		up + "SIGUSR1[soft,ping-restart] received, process restarting\n" + up:           true,
		"AUTH: Received control message: AUTH_FAILED\n":                                 false,
	} {
		if got := vpnLogState(log); got != want {
			t.Errorf("%q: %v", log, got)
		}
	}
}

func TestVPNSettingsDefaults(t *testing.T) {
	app, _ := newTestServer(t)
	if app.vpnView()["available"] != false || app.vpnHint() != "" {
		t.Error("OpenVPN nélkül nem látszhat")
	}
	dir := t.TempDir()
	set := func(s string) { _ = os.WriteFile(filepath.Join(dir, "profilok.txt"), []byte(s), 0o644) }
	app.vpn.driver = vpnFake{dir}
	set("otthoni munka")
	if s := app.loadVPNSettings(); s.Auto || s.Profile != "otthoni" {
		t.Errorf("idegen profilhoz nem kapcsolódhat magától: %+v", s)
	}
	set("otthoni Energofish-uj")
	if s := app.loadVPNSettings(); !s.Auto || s.Profile != "Energofish-uj" {
		t.Errorf("a céges profil automatikus: %+v", s)
	}
}
