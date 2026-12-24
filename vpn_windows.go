//go:build windows

package main

import (
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// openVPN az OpenVPN GUI: a profilokat a szokásos mappákból sorolja fel (csak a fájlnevüket nézi), az állapotot
// a GUI kapcsolatnaplójából és a futó openvpn.exe-ből olvassa.
type openVPN struct {
	gui     string
	configs []string
	logDir  string
}

func newVPNDriver() vpnDriver {
	dir := `C:\Program Files\OpenVPN`
	if k, err := registry.OpenKey(registry.LOCAL_MACHINE, `SOFTWARE\OpenVPN`, registry.QUERY_VALUE); err == nil {
		if v, _, err := k.GetStringValue(""); err == nil && v != "" {
			dir = strings.TrimRight(v, `\`)
		}
		k.Close()
	}
	gui := filepath.Join(dir, "bin", "openvpn-gui.exe")
	if _, err := os.Stat(gui); err != nil {
		return nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return nil
	}
	o := &openVPN{gui: gui, configs: []string{filepath.Join(home, "OpenVPN", "config"), filepath.Join(dir, "config")}, logDir: filepath.Join(home, "OpenVPN", "log")}
	if k, err := registry.OpenKey(registry.CURRENT_USER, `Software\OpenVPN-GUI`, registry.QUERY_VALUE); err == nil {
		// a GUI beállításaiban átírt mappák
		if v, _, err := k.GetStringValue("config_dir"); err == nil && v != "" {
			o.configs[0] = v
		}
		if v, _, err := k.GetStringValue("log_dir"); err == nil && v != "" {
			o.logDir = v
		}
		k.Close()
	}
	return o
}

func (o *openVPN) Profiles() []string {
	seen := map[string]bool{}
	var out []string
	for _, dir := range o.configs {
		_ = filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				if rel, _ := filepath.Rel(dir, p); strings.Count(rel, string(filepath.Separator)) >= 3 {
					return filepath.SkipDir
				}
				return nil
			}
			name := strings.TrimSuffix(d.Name(), filepath.Ext(d.Name()))
			if strings.EqualFold(filepath.Ext(d.Name()), ".ovpn") && !seen[strings.ToLower(name)] {
				seen[strings.ToLower(name)] = true
				out = append(out, name)
			}
			return nil
		})
	}
	sort.Strings(out)
	return out
}

func (o *openVPN) State(profile string) string {
	if !processRunning("openvpn.exe") {
		return vpnOff // a napló egy korábbi (pl. áramszünettel megszakadt) kapcsolaté lehet
	}
	f, err := os.Open(filepath.Join(o.logDir, profile+".log"))
	if err != nil {
		return vpnOff // ezzel a profillal még nem volt kapcsolódás: másik profil openvpn.exe-je fut
	}
	defer f.Close()
	if st, err := f.Stat(); err == nil && st.Size() > 256<<10 {
		_, _ = f.Seek(-(256 << 10), io.SeekEnd)
	}
	b, _ := io.ReadAll(f)
	if vpnLogState(string(b)) {
		return vpnOn
	}
	if strings.Contains(lastLines(string(b), 3), "process exiting") {
		return vpnOff // másik profil openvpn.exe-je fut
	}
	return vpnConnecting
}

func lastLines(s string, n int) string {
	l := strings.Split(strings.TrimSpace(s), "\n")
	return strings.Join(l[max(0, len(l)-n):], "\n")
}

func (o *openVPN) Connect(profile string) error {
	if processRunning("openvpn-gui.exe") {
		return o.start("--command", "connect", profile)
	}
	return o.start("--connect", profile+".ovpn") // elindítja a GUI-t, és rögtön kapcsolódik
}

func (o *openVPN) Disconnect(profile string) error {
	return o.start("--command", "disconnect", profile)
}

func (o *openVPN) start(args ...string) error {
	cmd := exec.Command(o.gui, args...)
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }() // a GUI tovább futhat, nem várjuk meg
	return nil
}

// processRunning igaz, ha fut ilyen nevű program.
func processRunning(name string) bool {
	snap, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(snap)
	var e windows.ProcessEntry32
	e.Size = uint32(unsafe.Sizeof(e))
	for err = windows.Process32First(snap, &e); err == nil; err = windows.Process32Next(snap, &e) {
		if strings.EqualFold(windows.UTF16ToString(e.ExeFile[:]), name) {
			return true
		}
	}
	return false
}
