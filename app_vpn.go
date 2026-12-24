package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// Automatikus VPN-kapcsolódás: a képtár FTP-je a céges VPN-en át érhető el. A program az OpenVPN GUI-t kéri
// meg a kapcsolódásra (parancssorból), a profil tartalmához, a jelszóhoz és a kódokhoz nem fér hozzá – ha az
// OpenVPN kér valamit, a saját ablakában kéri.

// VPN-állapotok.
const (
	vpnOff        = "off"        // nincs kapcsolat
	vpnConnecting = "connecting" // kapcsolódik (vagy belépési adatra vár)
	vpnOn         = "connected"
)

// vpnStartup ennyi ideig tarthat, mire a GUI a kérés után elindítja a kapcsolódást.
const vpnStartup = 6 * time.Second

// vpnDriver az OpenVPN GUI kezelése (Windows: vpn_windows.go; tesztben: vpnFake).
type vpnDriver interface {
	Profiles() []string
	State(profile string) string
	Connect(profile string) error
	Disconnect(profile string) error
}

// VPNSettings a vpn.json tartalma.
type VPNSettings struct {
	Auto       bool   `json:"auto"`       // kapcsolódás induláskor és FTP előtt
	Profile    string `json:"profile"`    // az OpenVPN-profil neve
	Disconnect bool   `json:"disconnect"` // kilépéskor bontás, ha a program kapcsolódott
}

type vpnState struct {
	driver  vpnDriver
	asked   time.Time // mikor kérte a program (vagy a felhasználó a programból) a kapcsolódást
	started bool      // ezt a kapcsolatot a program kérte
	lastErr string
}

// StartVPN felderíti az OpenVPN-t, és ha be van kapcsolva, a háttérben kapcsolódik. isolated: külön
// beállítás-mappával (teszt, próba) indult a program – ilyenkor a valódi VPN-hez nem nyúl.
func (a *App) StartVPN(isolated bool) {
	var d vpnDriver
	if dir := os.Getenv("EF_UITESZT_VPN"); dir != "" {
		d = vpnFake{dir}
	} else if !isolated {
		d = newVPNDriver()
	}
	if d == nil || len(d.Profiles()) == 0 {
		return
	}
	a.mu.Lock()
	a.vpn.driver = d
	a.mu.Unlock()
	if s := a.loadVPNSettings(); s.Auto {
		go func() {
			if err := a.vpnConnect(); err != nil {
				log.Printf("VPN: %v", err)
			}
		}()
	}
}

func (a *App) vpnDriver() vpnDriver {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.vpn.driver
}

// loadVPNSettings a mentett beállítás; első alkalommal az „energofish” nevű profil automatikus.
func (a *App) loadVPNSettings() VPNSettings {
	d := a.vpnDriver()
	if d == nil {
		return VPNSettings{}
	}
	list := d.Profiles()
	var s VPNSettings
	saved := false
	if p := a.postmarkFile("vpn.json"); p != "" {
		if data, err := os.ReadFile(p); err == nil {
			saved = json.Unmarshal(data, &s) == nil
		}
	}
	if slices.Contains(list, s.Profile) {
		return s
	}
	// nincs mentve, vagy a profilt azóta átnevezték / törölték
	s.Profile = ""
	for _, p := range list {
		if strings.Contains(strings.ToLower(p), "energofish") {
			s.Profile = p
			break
		}
	}
	if !saved {
		s.Auto = s.Profile != ""
	} else if s.Profile == "" {
		s.Auto = false // másik, ismeretlen profilhoz nem kapcsolódik magától
	}
	if s.Profile == "" && len(list) > 0 {
		s.Profile = list[0]
	}
	return s
}

// vpnState a VPN állapota. Ha felépült, a kérés lezárult: egy későbbi bontás már nem sikertelen kapcsolódás,
// és azonnal újra lehet kapcsolódni.
func (a *App) vpnState(d vpnDriver, profile string) string {
	st := d.State(profile)
	if st == vpnOn {
		a.mu.Lock()
		a.vpn.asked = time.Time{}
		a.mu.Unlock()
	}
	return st
}

// vpnConnect kapcsolódást kér, ha a VPN még nem él.
func (a *App) vpnConnect() error {
	d := a.vpnDriver()
	s := a.loadVPNSettings()
	if d == nil || s.Profile == "" {
		return errors.New("ezen a gépen nincs beállított OpenVPN")
	}
	if d.State(s.Profile) != vpnOff {
		return nil
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.vpn.lastErr == "" && time.Since(a.vpn.asked) < vpnStartup {
		return nil // már kértük (pl. induláskor), a GUI most indítja
	}
	err := d.Connect(s.Profile) // csak elindítja a parancsot, nem vár
	a.vpn.lastErr = ""
	if err != nil {
		a.vpn.lastErr = "az OpenVPN GUI nem indítható: " + err.Error()
		return errors.New(a.vpn.lastErr)
	}
	a.vpn.asked, a.vpn.started = time.Now(), true
	log.Printf("VPN: kapcsolódás kérve (%s)", s.Profile)
	return nil
}

// ensureVPN FTP előtt: ha az automatikus kapcsolódás be van kapcsolva, megvárja az élő kapcsolatot (legfeljebb
// 30 másodpercig). Hibát nem ad: a szerver VPN nélkül is elérhető lehet (pl. az irodából).
func (a *App) ensureVPN(ctx context.Context) {
	d := a.vpnDriver()
	s := a.loadVPNSettings()
	if d == nil || !s.Auto || a.vpnState(d, s.Profile) == vpnOn || a.vpnConnect() != nil {
		return
	}
	for end := time.Now().Add(30 * time.Second); time.Now().Before(end); {
		select {
		case <-ctx.Done():
			return
		case <-time.After(400 * time.Millisecond):
		}
		st := a.vpnState(d, s.Profile)
		if st == vpnOn {
			return
		}
		a.mu.Lock()
		since := time.Since(a.vpn.asked)
		a.mu.Unlock()
		if st == vpnOff && since > vpnStartup {
			return // a kapcsolódás meghiúsult vagy megszakították
		}
	}
}

// vpnHint kiegészítés az FTP-hibához, ha a VPN nem él.
func (a *App) vpnHint() string {
	d := a.vpnDriver()
	s := a.loadVPNSettings()
	if d == nil || !s.Auto || d.State(s.Profile) == vpnOn {
		return ""
	}
	return " – a VPN nincs kapcsolódva, a képtár valószínűleg ezért nem érhető el (fent a VPN gombbal kapcsolódhatsz)"
}

// StopVPN kilépéskor bont, ha ezt kérték, és a kapcsolatot a program indította.
func (a *App) StopVPN() {
	d := a.vpnDriver()
	a.mu.Lock()
	started := a.vpn.started
	a.mu.Unlock()
	if d == nil || !started {
		return
	}
	if s := a.loadVPNSettings(); s.Disconnect && d.State(s.Profile) != vpnOff {
		if err := d.Disconnect(s.Profile); err != nil {
			log.Printf("VPN: a bontás nem sikerült: %v", err)
		}
	}
}

func (a *App) vpnView() map[string]any {
	d := a.vpnDriver()
	if d == nil {
		return map[string]any{"available": false}
	}
	s := a.loadVPNSettings()
	st := a.vpnState(d, s.Profile)
	a.mu.Lock()
	defer a.mu.Unlock()
	since := time.Since(a.vpn.asked)
	if a.vpn.asked.IsZero() {
		since = time.Hour
	}
	if st == vpnOff && since < vpnStartup && a.vpn.lastErr == "" {
		st = vpnConnecting // a GUI most indítja
	}
	return map[string]any{"available": true, "profiles": d.Profiles(), "settings": s, "state": st, "error": a.vpn.lastErr,
		"failed": st == vpnOff && !a.vpn.asked.IsZero(), "waiting": st == vpnConnecting && since > 20*time.Second && since < time.Hour}
}

func (a *App) apiVPNStatus(w http.ResponseWriter, r *http.Request) (any, error) {
	return a.vpnView(), nil
}

func (a *App) apiVPNConnect(w http.ResponseWriter, r *http.Request) (any, error) {
	if err := a.vpnConnect(); err != nil {
		return nil, err
	}
	return a.vpnView(), nil
}

func (a *App) apiVPNDisconnect(w http.ResponseWriter, r *http.Request) (any, error) {
	d := a.vpnDriver()
	if d == nil {
		return nil, errors.New("ezen a gépen nincs beállított OpenVPN")
	}
	if err := d.Disconnect(a.loadVPNSettings().Profile); err != nil {
		return nil, err
	}
	a.mu.Lock()
	a.vpn.asked, a.vpn.started, a.vpn.lastErr = time.Time{}, false, ""
	a.mu.Unlock()
	return a.vpnView(), nil
}

func (a *App) apiVPNSave(w http.ResponseWriter, r *http.Request) (any, error) {
	var s VPNSettings
	if err := decode(r, &s); err != nil {
		return nil, err
	}
	d := a.vpnDriver()
	if d == nil || !slices.Contains(d.Profiles(), s.Profile) {
		return nil, errors.New("ismeretlen OpenVPN-profil")
	}
	data, _ := json.MarshalIndent(s, "", "  ")
	p := a.postmarkFile("vpn.json")
	if p == "" {
		return nil, errors.New("nincs beállítás-mappa")
	}
	if err := writeFileAtomic(p, data); err != nil {
		return nil, err
	}
	return a.vpnView(), nil
}

// vpnLogState az OpenVPN naplójának utolsó állapotjelző sora: igaz, ha a kapcsolat felépült, és azóta nem bomlott.
func vpnLogState(text string) bool {
	up := false
	for _, line := range strings.Split(text, "\n") {
		switch {
		case strings.Contains(line, "Initialization Sequence Completed"):
			up = true
		case strings.Contains(line, "process exiting"), strings.Contains(line, "process restarting"), strings.Contains(line, "Restart pause"),
			strings.Contains(line, "AUTH_FAILED"), strings.Contains(line, "SIGUSR1["), strings.Contains(line, "SIGTERM["), strings.Contains(line, "SIGHUP["):
			up = false
		}
	}
	return up
}

// vpnFake a felületi tesztek VPN-je: a mappa allapot.txt fájlja az állapot, a kérések a parancsok.txt-be kerülnek.
type vpnFake struct{ dir string }

func (f vpnFake) Profiles() []string {
	b, _ := os.ReadFile(filepath.Join(f.dir, "profilok.txt"))
	return strings.Fields(string(b))
}

func (f vpnFake) State(string) string {
	b, _ := os.ReadFile(filepath.Join(f.dir, "allapot.txt"))
	if s := strings.TrimSpace(string(b)); s != "" {
		return s
	}
	return vpnOff
}

func (f vpnFake) command(s string) error {
	h, err := os.OpenFile(filepath.Join(f.dir, "parancsok.txt"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer h.Close()
	_, err = h.WriteString(s + "\n")
	return err
}

func (f vpnFake) Connect(p string) error    { return f.command("connect " + p) }
func (f vpnFake) Disconnect(p string) error { return f.command("disconnect " + p) }
