package hirlevel

import (
	"os"
	"strings"
	"testing"
)

func TestInfo(t *testing.T) {
	c, _ := testContent(t)
	tpls, err := LoadTemplates(os.DirFS("../.."), "sablonok")
	if err != nil {
		t.Fatal(err)
	}
	tpl := FindTemplate(tpls, "v13-tajekoztato")
	if !tpl.HasInfo || tpl.HasOffer || tpl.HasNews || tpl.HasAnn || tpl.HasPromo {
		t.Fatal("a sablon jellemzői hibásak")
	}
	all := func() []Issue { return append(ValidateContent(c, nil, tpl), ValidateItems(c, nil, tpl)...) }
	render := func() (string, string) {
		d := Build(c, nil, &SamplePartner, tpl, "../assets")
		html, missing := tpl.Render(d)
		if len(missing) > 0 || strings.Contains(html, "{{") || strings.Contains(html, `href=""`) || strings.Contains(html, `src=""`) {
			t.Fatalf("kitöltés: %v", missing)
		}
		return html, BuildText(d, tpl)
	}
	c["cover.image"] = "" // ebben a sablonban nincs borítókép, a hiánya nem hiba
	warned := 0
	for _, is := range all() {
		if strings.Contains(is.Message, "mintaszövege") {
			warned++
		}
	}
	if e := errorsOf(all()); len(e) != 0 || warned != 3 {
		t.Errorf("minta: hibák %v, figyelmeztetés %d", e, warned)
	}
	c["info.cta"], c["info.cta.url"], c["info.image"] = "Rendelés", "https://b2b.energofish.hu/", "{assets}/cover-tel-1200x660.jpg"
	html, text := render()
	for _, want := range []string{"zárva", "../assets/cover-tel-1200x660.jpg", ">Rendelés</a>"} {
		if !strings.Contains(html, want) {
			t.Errorf("hiányzik: %s", want)
		}
	}
	if !strings.Contains(text, "Minta: december 23.: 8:00–14:00") {
		t.Errorf("szöveges változat: %s", text)
	}
	found := false
	for _, x := range CollectImageTargets(c, nil, nil, tpl) {
		found = found || x.Key == "info.image"
		if x.Key == "cover.image" {
			t.Error("a nem használt borítókép is ellenőrzésre kerül")
		}
	}
	if !found {
		t.Error("a kép nem kerül ellenőrzésre")
	}
	// köszöntő: keret, táblázat és gomb nélkül; jobb oldal bal nélkül hiba
	c["info.key"], c["info.cta"], c["info.cta.url"] = "", "", ""
	for n := 1; n <= MaxInfoRows; n++ {
		c[rowKey(n, "label")], c[rowKey(n, "value")] = "", ""
	}
	html, _ = render()
	if strings.Contains(html, "A legfontosabb") || strings.Contains(html, "Nyitvatartás") || strings.Contains(html, `class="cta"`) || len(errorsOf(all())) != 0 {
		t.Error("az üres részek nem maradtak el")
	}
	c[rowKey(3, "value")] = "zárva"
	if e := errorsOf(all()); len(e) != 1 || !strings.Contains(e[0], "3. sorának bal oldala") {
		t.Errorf("hiányos sor: %v", e)
	}
}
