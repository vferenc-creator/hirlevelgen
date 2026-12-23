package hirlevel

import (
	"os"
	"strings"
	"testing"
)

func newsTemplate(t *testing.T) *Template {
	t.Helper()
	tpls, err := LoadTemplates(os.DirFS("../.."), "sablonok")
	if err != nil {
		t.Fatal(err)
	}
	tpl := FindTemplate(tpls, "v10-hirek")
	if tpl == nil || !tpl.HasNews || tpl.HasOffer || FindTemplate(tpls, "v1").HasNews || !FindTemplate(tpls, "v1").HasOffer {
		t.Fatal("a hírek sablon jellemzői hibásak")
	}
	return tpl
}

func errorsOf(list []Issue) (out []string) {
	for _, is := range list {
		if is.Level == LevelError {
			out = append(out, is.Key+": "+is.Message)
		}
	}
	return out
}

func TestNewsRender(t *testing.T) {
	c, products := testContent(t)
	tpl := newsTemplate(t)
	c[newsKey(2, "text")] = "Kedves {nev}, <b>új</b>\nmásodik sor"
	c[newsKey(1, "url")] = "https://energofish.hu/hir?a=1"
	c[newsKey(2, "url")] = "https://masik.example.com/"
	c["news.more.url"] = "https://energofish.hu/hirek"
	c["offer.linkParams"] = "utm_source=hirlevel"
	c[AutoLoginKey] = "1"
	p := SamplePartner
	p.Token = "DEMOTOKEN"
	d := Build(c, products, &p, tpl, "../assets")
	html, missing := tpl.Render(d)
	if len(missing) > 0 || len(d.Items) != 0 || len(d.News) != 3 {
		t.Fatalf("hiányzó: %v, termék: %d, hír: %d", missing, len(d.Items), len(d.News))
	}
	for _, want := range []string{"3 hír", "Kedves Kovács Péter, &lt;b&gt;új&lt;/b&gt;<br>második sor",
		`href="https://energofish.hu/hir?a=1&amp;utm_source=hirlevel&amp;v=DEMOTOKEN"`, `href="https://masik.example.com/?utm_source=hirlevel"`,
		`href="https://energofish.hu/hirek?utm_source=hirlevel&amp;v=DEMOTOKEN"`, ">Tovább</a>", ">Részletek</a>"} {
		if !strings.Contains(html, want) {
			t.Errorf("hiányzik: %s", want)
		}
	}
	if strings.Count(html, `class="n-lead"`) != 1 || strings.Contains(html, "{{") {
		t.Error("pontosan egy kiemelt hír kell, és nem maradhat helyőrző")
	}
	// a 3. hírnek nincs képe és linkje: nincs üres kép és gomb
	if strings.Contains(html, `src=""`) || strings.Contains(html, `href=""`) || strings.Count(html, `class="n-img"`) != 1 {
		t.Error("üres kép vagy link a levélben")
	}
	text := BuildText(d, tpl)
	if !strings.Contains(text, "Mintahír: kép és link nélkül") || strings.Contains(text, "OKTÓBERI AJÁNLAT") {
		t.Errorf("szöveges változat:\n%s", text)
	}
	// a hírek képei a képellenőrzésben, a termékeké nem
	kinds := map[string]int{}
	for _, x := range CollectImageTargets(c, products, nil, tpl) {
		kinds[x.Kind]++
	}
	if kinds["news"] == 0 || kinds["product"] != 0 {
		t.Errorf("képek: %v", kinds)
	}
}

func TestNewsValidate(t *testing.T) {
	c, _ := testContent(t)
	tpl := newsTemplate(t)
	all := func() []Issue { return append(ValidateContent(c, nil, tpl), ValidateItems(c, nil, tpl)...) }
	// termék nélkül is küldhető, a mintahírre figyelmeztet
	if e := errorsOf(all()); len(e) != 0 {
		t.Errorf("termék nélkül hiba: %v", e)
	}
	warned := 0
	for _, is := range all() {
		if is.Scope == ScopeBlock && strings.Contains(is.Message, "mintahíre") {
			warned++
		}
	}
	if warned != 3 {
		t.Errorf("mintahír-figyelmeztetés: %d", warned)
	}
	c[newsKey(1, "title")], c[newsKey(2, "url")] = "", "nem link"
	if e := errorsOf(all()); len(e) != 2 {
		t.Errorf("hibák: %v", e)
	}
	c[newsKey(1, "on")], c[newsKey(2, "on")], c[newsKey(3, "on")] = "0", "0", ""
	if e := errorsOf(all()); len(e) != 1 || !strings.Contains(e[0], "Nincs hír") {
		t.Errorf("hír nélkül: %v", e)
	}
	// a termékes sablont a hírek nem érintik
	tpls, _ := LoadTemplates(os.DirFS("../.."), "sablonok")
	for _, is := range append(ValidateContent(c, nil, FindTemplate(tpls, "v1")), ValidateItems(c, nil, FindTemplate(tpls, "v1"))...) {
		if is.Scope == ScopeBlock || strings.HasPrefix(is.Key, "news.") {
			t.Errorf("v1: %s", is.Message)
		}
	}
}

// Fájlból betöltve és régi mentésből: a mintahírek nem keverednek a felhasználó hírei közé.
func TestNewsImportNormalize(t *testing.T) {
	def, _ := testContent(t)
	c, _, err := ImportJSON([]byte(`{"news":{"items":[{"title":"Egyetlen hír","text":"x"}]}}`))
	if err != nil {
		t.Fatal(err)
	}
	n := c.Normalize(def)
	if s := SelectedNews(n); len(s) != 1 || n[newsKey(1, "title")] != "Egyetlen hír" || n[newsKey(1, "image")] != "" || n[newsKey(2, "title")] != "" {
		t.Errorf("betöltés: %v %q", s, n[newsKey(2, "title")])
	}
	// oda-vissza ugyanaz
	data, err := ExportJSON(n, nil)
	if err != nil {
		t.Fatal(err)
	}
	back, _, _ := ImportJSON(data)
	for k, v := range n {
		if back[k] != v {
			t.Errorf("%s: %q helyett %q", k, v, back[k])
		}
	}
	// hírek nélküli régi mentés: a mintahírek töltődnek be
	if s := SelectedNews(Content{"cover.headline": "Régi"}.Normalize(def)); len(s) != 3 {
		t.Errorf("régi mentés: %v", s)
	}
}
