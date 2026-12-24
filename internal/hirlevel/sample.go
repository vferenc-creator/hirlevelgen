package hirlevel

import (
	"fmt"
	"strings"
)

// Mintaszöveg-őr: a program októberi mintatartalma (tárgy, főcím, levél…) átírás nélkül nem mehet ki a
// partnereknek. Teszteknél csak figyelmeztet, éles küldésnél tilt; ami szándékos, az „Így jó” gombbal
// mezőnként elfogadható (SampleOKKey).

// SampleOKKey az elfogadott mintaszövegek kulcsai vesszővel (csak addig érvényes, amíg a mező a minta).
const SampleOKKey = "meta.sampleOk"

// SampleProductsKey a mintatermékek jelzésének kulcsa.
const SampleProductsKey = "products"

// sampleKeys a közös tartalom levelenként átírandó mezői.
var sampleKeys = []string{"meta.subject", "meta.preheader", "utility.label", "utility.browserLink.url", "header.date",
	"cover.kicker", "cover.headline", "cover.standfirst", "cover.meta.issue", "note.body", "note.signer.name",
	"offer.label", "offer.badge", "offer.intro", "offer.more", "offer.more.url"}

// ValidateSamples a mintán maradt közös mezőket és a mintatermékeket jelzi (def: a program mintája).
func ValidateSamples(c Content, products []Product, tpl *Template, def Content, defProducts []Product) []Issue {
	var out []Issue
	sel := SelectedProducts(products)
	noProducts := tpl != nil && (!tpl.HasOffer || (tpl.HasPromo && len(sel) == 0)) // az ajánlatblokk nem jelenik meg
	for _, k := range sampleKeys {
		f := FieldByKey(k)
		v := strings.TrimSpace(c[k])
		if f == nil || v == "" || v != strings.TrimSpace(def[k]) || !f.UsedIn(tpl) || (noProducts && strings.HasPrefix(k, "offer.")) {
			continue
		}
		out = append(out, Issue{Level: LevelWarn, Scope: ScopeContent, Key: k, Index: -1, Sample: true,
			Message: f.Label + ": ez még a program mintaszövege – írd át"})
	}
	if n := sampleProducts(sel, defProducts); !noProducts && n > 0 {
		out = append(out, Issue{Level: LevelWarn, Scope: ScopeProduct, Key: SampleProductsKey, Index: -1, Sample: true,
			Message: fmt.Sprintf("%d termék még a program mintaterméke, régi árral – töröld, vagy vedd fel helyette a sajátodat", n)})
	}
	return out
}

// sampleProducts a kijelöltek közül ennyi a változatlan mintatermék (saját termék mellett is jelezni kell).
func sampleProducts(sel, def []Product) int {
	n := 0
	for _, p := range sel {
		for _, d := range def {
			if p.Code == d.Code && p.Name == d.Name && p.Price == d.Price {
				n++
				break
			}
		}
	}
	return n
}

// DropAccepted kihagyja a felhasználó által elfogadott mintaszövegek jelzéseit.
func DropAccepted(list []Issue, c Content) []Issue {
	ok := map[string]bool{}
	for _, k := range strings.Split(c[SampleOKKey], ",") {
		if k = strings.TrimSpace(k); k != "" {
			ok[k] = true
		}
	}
	if len(ok) == 0 {
		return list
	}
	out := list[:0:0]
	for _, is := range list {
		if !(is.Sample && !is.NoAccept && ok[is.Key]) {
			out = append(out, is)
		}
	}
	return out
}

// SampleSummary egy mondat a megmaradt mintaszövegekről (üres, ha nincs).
func SampleSummary(list []Issue) string {
	var names []string
	for _, is := range list {
		if !is.Sample {
			continue
		}
		name := "mintatermékek"
		if f := FieldByKey(is.Key); f != nil {
			name = f.Label
		}
		names = append(names, name)
	}
	if len(names) == 0 {
		return ""
	}
	n := len(names)
	if n > 6 {
		names = append(names[:6], "…")
	}
	return fmt.Sprintf("Még a program mintaszövege van a levélben (%d helyen: %s).", n, strings.Join(names, ", "))
}
