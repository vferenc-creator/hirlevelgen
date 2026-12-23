package hirlevel

import (
	"math"
	"os"
	"strconv"
	"strings"
	"testing"
)

func luminance(hex string) float64 {
	var out float64
	for i, w := range []float64{0.2126, 0.7152, 0.0722} {
		n, _ := strconv.ParseInt(hex[1+2*i:3+2*i], 16, 32)
		c := float64(n) / 255
		if c <= 0.03928 {
			c /= 12.92
		} else {
			c = math.Pow((c+0.055)/1.055, 2.4)
		}
		out += w * c
	}
	return out
}

func contrast(a, b string) float64 {
	x, y := luminance(a), luminance(b)
	return (math.Max(x, y) + 0.05) / (math.Min(x, y) + 0.05)
}

// Minden színvilágban minden szöveg jól olvasható (WCAG AA: legalább 4,5).
func TestPromoThemesReadable(t *testing.T) {
	seen := map[string]bool{}
	for _, th := range PromoThemes {
		if seen[th.ID] {
			t.Errorf("ismétlődő színvilág: %s", th.ID)
		}
		seen[th.ID] = true
		for name, pair := range map[string][2]string{"főcím": {th.Fg, th.Bg}, "bevezető": {th.Muted, th.Bg}, "kedvezmény": {th.Accent, th.Bg},
			"gomb": {th.OnAccent, th.Accent}, "ár": {th.Link, "#FFFFFF"}} {
			if c := contrast(pair[0], pair[1]); c < 4.5 {
				t.Errorf("%s / %s: kontraszt %.2f", th.ID, name, c)
			}
		}
	}
}

func TestPromo(t *testing.T) {
	c, products := testContent(t)
	tpls, err := LoadTemplates(os.DirFS("../.."), "sablonok")
	if err != nil {
		t.Fatal(err)
	}
	tpl := FindTemplate(tpls, "v12-akcio")
	if !tpl.HasPromo || !tpl.HasOffer || tpl.HasNews || tpl.HasAnn || FindTemplate(tpls, "v9").HasPromo {
		t.Fatal("a sablon jellemzői hibásak")
	}
	products[0].OldPrice = "4 390 Ft"
	all := func(pr []Product) []Issue { return append(ValidateContent(c, pr, tpl), ValidateItems(c, pr, tpl)...) }
	render := func(pr []Product) (string, string) {
		d := Build(c, pr, &SamplePartner, tpl, "../assets")
		html, missing := tpl.Render(d)
		if len(missing) > 0 || strings.Contains(html, "{{") || strings.Contains(html, `href=""`) || strings.Contains(html, "color:;") {
			t.Fatalf("kitöltés: %v", missing)
		}
		return html, BuildText(d, tpl)
	}
	html, text := render(products)
	if strings.Count(html, "line-through") != 1 || !strings.Contains(html, ">4 390 Ft</span>") || !strings.Contains(text, "(eredeti ár: 4 390 Ft)") {
		t.Error("áthúzott ár")
	}
	if strings.Count(html, `class="tile"`) != 6 || strings.Contains(html, "dashed") {
		t.Error("6 termék kell, kuponkód nélkül kupon nem")
	}
	// az eredeti ár a többi sablonban nem jelenik meg
	v1 := FindTemplate(tpls, "v1")
	if h, _ := v1.Render(Build(c, products, &SamplePartner, v1, "")); strings.Contains(h, "4 390 Ft") {
		t.Error("áthúzott ár a termékajánlóban")
	}
	warned := 0
	for _, is := range all(products) {
		if strings.Contains(is.Message, "mintaszövege") {
			warned++
		}
	}
	if e := errorsOf(all(products)); len(e) != 0 || warned != 4 {
		t.Errorf("minta: hibák %v, figyelmeztetés %d", e, warned)
	}
	// termék nélkül is küldhető, a termékblokk elmarad; a színvilág vált, a kupon megjelenik
	c["promo.theme"], c["promo.code"] = "karacsony", "TESZT10"
	html, text = render(nil)
	if e := errorsOf(all(nil)); len(e) != 0 {
		t.Errorf("termék nélkül hiba: %v", e)
	}
	if strings.Contains(html, `class="tile"`) || strings.Contains(html, "01 / Októberi") || strings.Contains(text, "01 / OKTÓBERI") {
		t.Error("termék nélkül is megjelent az ajánlatblokk")
	}
	if !strings.Contains(html, "#7A1620") || !strings.Contains(html, "TESZT10") || !strings.Contains(text, "TESZT10") {
		t.Error("színvilág vagy kuponkód")
	}
	// minden akciós mező üres: nincs üres sáv vagy gomb; ismeretlen színvilág: az alapértelmezett
	for _, f := range Fields {
		if f.Group == promoGroup {
			c[f.Key] = ""
		}
	}
	c["promo.theme"] = "nincs-ilyen"
	html, _ = render(nil)
	if strings.Contains(html, `class="big"`) || strings.Contains(html, `class="cta"`) || strings.Contains(html, "dashed") || !strings.Contains(html, "background-color:#1A171E") {
		t.Error("az üres részek nem maradtak el")
	}
}
