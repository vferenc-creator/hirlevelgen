package hirlevel

import (
	"os"
	"regexp"
	"strings"
	"testing"
)

func TestSizeImages(t *testing.T) {
	rememberImageSize("https://k.hu/a.jpg?x=1&y=2", 1000, 400)
	rememberImageSize("https://k.hu/allo.jpg", 300, 900)
	for in, want := range map[string]string{
		`<img src="https://k.hu/a.jpg?x=1&amp;y=2" width="600" height="330" style="height:auto;">`:         `<img src="https://k.hu/a.jpg?x=1&amp;y=2" width="600" height="240" style="height:auto;">`,
		`<img src="https://k.hu/a.jpg?x=1&amp;y=2" width="600" style="height:auto;">`:                      `<img src="https://k.hu/a.jpg?x=1&amp;y=2" width="600" height="240" style="height:auto;">`,
		`<img src="https://k.hu/allo.jpg" width="130" height="130" style="height:auto;max-height:130px;">`: `<img src="https://k.hu/allo.jpg" width="130" height="130" style="height:auto;max-height:130px;">`,
		`<img src="https://k.hu/ismeretlen.jpg" width="600" height="330" style="height:auto;">`:            `<img src="https://k.hu/ismeretlen.jpg" width="600" height="330" style="height:auto;">`,
		`<img src="https://k.hu/allo.jpg" width="36" height="36" style="height:36px;">`:                    `<img src="https://k.hu/allo.jpg" width="36" height="36" style="height:36px;">`,
	} {
		if got := SizeImages(in); got != want {
			t.Errorf("kapott: %s\n várt:   %s", got, want)
		}
	}
}

// Klasszikus Outlook: minden kép magassága számmal is szerepel, a gombok és a térközök az Outlooknak is
// meg vannak adva (a <a> és a <div> belső margóját a Word-motor nem ismeri).
func TestTemplatesOutlookReady(t *testing.T) {
	tpls, err := LoadTemplates(os.DirFS("../.."), "sablonok")
	if err != nil {
		t.Fatal(err)
	}
	img := regexp.MustCompile(`<img\b[^>]*>`)
	button := regexp.MustCompile(`<td[^>]*><a [^>]*display:block;padding:[^>]*>`)
	spaced := regexp.MustCompile(`<div style="[^"]*padding(?:-top|-bottom)?:[^"]*"`)
	for _, tpl := range tpls {
		for _, x := range img.FindAllString(tpl.Raw, -1) {
			if !regexp.MustCompile(` width="\d+"`).MatchString(x) || !regexp.MustCompile(` height="\d+"`).MatchString(x) {
				t.Errorf("%s: szélesség vagy magasság nélküli kép: %s", tpl.ID, x)
			}
		}
		for _, x := range button.FindAllString(tpl.Raw, -1) {
			if !strings.Contains(x, "mso-padding-alt:") {
				t.Errorf("%s: a gomb belső margója az Outlookban elvész: %.120s", tpl.ID, x)
			}
		}
		for _, x := range spaced.FindAllString(tpl.Raw, -1) {
			if !strings.Contains(x, "mso-margin-") {
				t.Errorf("%s: a térköz az Outlookban elvész: %.160s", tpl.ID, x)
			}
		}
	}
}
