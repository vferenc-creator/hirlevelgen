package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"

	"github.com/ncruces/zenity"
)

type fileFilter struct {
	Name     string
	Patterns []string
}

func (a *App) dialogOptions(title string, filters []fileFilter) []zenity.Option {
	opts := []zenity.Option{zenity.Title(title)}
	a.mu.Lock()
	hwnd := a.hwnd
	a.mu.Unlock()
	opts = append(opts, dialogOwner(hwnd)...)
	if len(filters) > 0 {
		ff := zenity.FileFilters{}
		for _, f := range filters {
			ff = append(ff, zenity.FileFilter{Name: f.Name, Patterns: f.Patterns, CaseFold: true})
		}
		opts = append(opts, ff)
	}
	return opts
}

func dialogErr(path string, err error) (string, error) {
	if errors.Is(err, zenity.ErrCanceled) {
		return "", nil
	}
	if err != nil {
		if strings.Contains(err.Error(), "executable file not found") {
			return "", errors.New("a fájlválasztó ablak ezen a gépen nem érhető el")
		}
		return "", err
	}
	return path, nil
}

func existingDir(dir string) string {
	for dir != "" {
		if st, err := os.Stat(dir); err == nil && st.IsDir() {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return documentsDir()
}

// uiTestPick az automatikus felületi tesztekhez (uitest/): ha az EF_UITESZT_VALASZTO környezeti változó
// egy mappát ad meg, a fájlválasztó ablak nem nyílik meg, a válasz a mappa valasz.txt fájljából jön
// (soronként egy út; hiányzó vagy üres fájl = Mégse), és a fájl utána törlődik.
func uiTestPick() ([]string, bool) {
	dir := os.Getenv("EF_UITESZT_VALASZTO")
	if dir == "" {
		return nil, false
	}
	p := filepath.Join(dir, "valasz.txt")
	data, err := os.ReadFile(p)
	_ = os.Remove(p)
	if err != nil {
		return nil, true
	}
	var out []string
	for _, l := range strings.Split(strings.ReplaceAll(string(data), "\r", ""), "\n") {
		if l = strings.TrimSpace(l); l != "" {
			out = append(out, l)
		}
	}
	return out, true
}

// uiTestOpened a felületi tesztek alatt a megnyitás (mappa, fájl, böngésző) helyett csak feljegyzi a
// célt a megnyitott.txt-be, hogy ne nyíljanak ablakok.
func uiTestOpened(target string) bool {
	dir := os.Getenv("EF_UITESZT_VALASZTO")
	if dir == "" {
		return false
	}
	f, err := os.OpenFile(filepath.Join(dir, "megnyitott.txt"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err == nil {
		_, _ = f.WriteString(target + "\n")
		_ = f.Close()
	}
	return true
}

func uiTestPickOne() (string, bool) {
	l, ok := uiTestPick()
	if !ok || len(l) == 0 {
		return "", ok
	}
	return l[0], true
}

func (a *App) pickFile(title, dir string, filters []fileFilter) (string, error) {
	if p, ok := uiTestPickOne(); ok {
		return p, nil
	}
	opts := a.dialogOptions(title, filters)
	opts = append(opts, zenity.Filename(existingDir(dir)+string(os.PathSeparator)))
	return dialogErr(zenity.SelectFile(opts...))
}

func (a *App) pickSave(title, dir, name string, filters []fileFilter) (string, error) {
	if p, ok := uiTestPickOne(); ok {
		return p, nil
	}
	opts := a.dialogOptions(title, filters)
	opts = append(opts, zenity.Filename(filepath.Join(existingDir(dir), name)), zenity.ConfirmOverwrite())
	return dialogErr(zenity.SelectFileSave(opts...))
}

func (a *App) pickFolder(title, dir string) (string, error) {
	if p, ok := uiTestPickOne(); ok {
		return p, nil
	}
	opts := a.dialogOptions(title, nil)
	opts = append(opts, zenity.Directory(), zenity.Filename(existingDir(dir)+string(os.PathSeparator)))
	return dialogErr(zenity.SelectFile(opts...))
}

func defaultOutputDir() string {
	return filepath.Join(documentsDir(), "Energofish hírlevelek")
}

func (a *App) pickFiles(title, dir string, filters []fileFilter) ([]string, error) {
	if l, ok := uiTestPick(); ok {
		return l, nil
	}
	opts := a.dialogOptions(title, filters)
	opts = append(opts, zenity.Filename(existingDir(dir)+string(os.PathSeparator)))
	paths, err := zenity.SelectFileMultiple(opts...)
	if _, err := dialogErr("", err); err != nil {
		return nil, err
	}
	return paths, nil
}
