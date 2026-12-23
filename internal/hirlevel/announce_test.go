package hirlevel

import (
	"os"
	"strings"
	"testing"
)

func TestAnnouncement(t *testing.T) {
	c, _ := testContent(t)
	tpls, err := LoadTemplates(os.DirFS("../.."), "sablonok")
	if err != nil {
		t.Fatal(err)
	}
	tpl := FindTemplate(tpls, "v11-bejelentes")
	if !tpl.HasAnn || tpl.HasOffer || tpl.HasNews {
		t.Fatalf("jellemzők: %+v", tpl.Unused)
	}
	all := func() []Issue { return append(ValidateContent(c, nil, tpl), ValidateItems(c, nil, tpl)...) }
	warned := 0
	for _, is := range all() {
		if strings.Contains(is.Message, "mintaszövege") {
			warned++
		}
	}
	if e := errorsOf(all()); len(e) != 0 || warned != 5 {
		t.Errorf("minta: hibák %v, figyelmeztetés %d", e, warned)
	}
	render := func() string {
		p := SamplePartner
		p.Token = "DEMOTOKEN"
		d := Build(c, nil, &p, tpl, "../assets")
		html, missing := tpl.Render(d)
		if len(missing) > 0 || strings.Contains(html, "{{") || strings.Contains(html, `href=""`) {
			t.Fatalf("kitöltés: %v", missing)
		}
		return html
	}
	c[AutoLoginKey] = "1"
	html := render()
	if strings.Count(html, "https://energofish.hu/?v=DEMOTOKEN") != 2 || strings.Count(html, `class="ev"`) != 3 {
		t.Error("a gomb kétszer, az esemény három adata egyszer kell")
	}
	// csak az időpont marad, link nélkül nincs gomb, üres pontok kimaradnak
	for _, k := range []string{"ann.where", "ann.deadline", "ann.cta.url", pointKey(1, "title"), pointKey(1, "text")} {
		c[k] = ""
	}
	html = render()
	if strings.Count(html, `class="ev"`) != 1 || strings.Contains(html, `class="cta"`) || strings.Contains(html, ">2</td>") || !strings.Contains(html, "mi a teendő?") {
		t.Error("az üres részek nem maradtak el")
	}
	for _, k := range []string{"ann.when", "ann.closing", pointKey(2, "title")} {
		c[k] = ""
	}
	if e := errorsOf(all()); len(e) != 1 || !strings.Contains(e[0], "nincs címe") {
		t.Errorf("cím nélküli pont: %v", e)
	}
	c[pointKey(2, "text")] = ""
	if html = render(); strings.Contains(html, `class="ev"`) || strings.Contains(html, "Amit érdemes tudni") {
		t.Error("esemény és pontok nélkül is megjelent a blokk")
	}
	// fájlból: a hiányzó mezők üresek, a címkék megmaradnak
	in, _, _ := ImportJSON([]byte(`{"ann":{"when":"holnap"}}`))
	def, _ := testContent(t)
	n := in.Normalize(def)
	if n["ann.when"] != "holnap" || n["ann.where"] != "" || n["ann.whereLabel"] != "Hol" || n[pointKey(1, "title")] != "" {
		t.Errorf("betöltés: %q %q %q", n["ann.where"], n["ann.whereLabel"], n[pointKey(1, "title")])
	}
	data, _ := ExportJSON(n, nil)
	back, _, _ := ImportJSON(data)
	for k, v := range n {
		if back[k] != v {
			t.Errorf("oda-vissza %s: %q helyett %q", k, v, back[k])
		}
	}
}
