package hirlevel

import (
	"fmt"
	"strings"
)

// Tájékoztató / köszöntő (info.*): levélszerű üzenet; nem kötelező kép, kiemelt lényeg, kétoszlopos kis
// táblázat (pl. nyitvatartás) és gomb. A mezők a 3. lépésben vannak.

// MaxInfoRows ennyi táblázatsor adható meg.
const MaxInfoRows = 8

const (
	infoGroup   = "tajekoztato" // nem a Közös tartalom, hanem a 3. lépés mutatja
	infoRowsKey = "info.rows"   // a kitöltött sorok; feltételként igaz, ha van sor
)

func rowKey(n int, field string) string { return fmt.Sprintf("%s.%d.%s", infoRowsKey, n, field) }

func init() {
	list := []Field{
		{Key: "info.keyLabel", Label: "A keret címkéje", Kind: "text", Soft: 30},
		{Key: "info.key", Label: "A lényeg egy mondatban", Kind: "textarea", Soft: 140, Tokens: true, Help: "Üresen hagyva a kiemelt keret elmarad."},
		{Key: "info.rowsLabel", Label: "A táblázat címkéje", Kind: "text", Soft: 50},
		{Key: "info.cta", Label: "Gombfelirat", Kind: "text", Soft: 28, Half: true},
		{Key: "info.cta.url", Label: "Gomb linkje", Kind: "url", Tokens: true, Half: true, Help: "Üresen hagyva a gomb elmarad."},
		{Key: "info.image", Label: "Kép a levél tetején (nem kötelező)", Kind: "image", Help: "Fekvő, 1200 px széles kép; ünnepi köszöntőhöz ajánlott."},
		{Key: "info.imageAlt", Label: "Kép helyettesítő szövege", Kind: "text", Soft: 100},
	}
	for n := 1; n <= MaxInfoRows; n++ {
		list = append(list, Field{Key: rowKey(n, "label"), Label: fmt.Sprintf("%d. sor, bal oldal", n), Kind: "text", Soft: 50, Half: true},
			Field{Key: rowKey(n, "value"), Label: fmt.Sprintf("%d. sor, jobb oldal", n), Kind: "text", Soft: 50, Half: true})
	}
	for _, f := range list {
		f.Group = infoGroup
		Fields = append(Fields, f)
	}
}

// defaultInfo a minta; a „Minta” kezdetű szövegekre a program figyelmeztet.
var defaultInfo = map[string]string{
	"info.keyLabel":    "A legfontosabb",
	"info.key":         "Minta: december 24. és január 1. között zárva tartunk.",
	"info.rowsLabel":   "Nyitvatartás",
	rowKey(1, "label"): "Minta: december 23.",
	rowKey(1, "value"): "8:00–14:00",
	rowKey(2, "label"): "Minta: december 24. – január 1.",
	rowKey(2, "value"): "zárva",
}

// buildRows a kitöltött sorok, és a sablon feltételéhez az info.rows érték.
func buildRows(values map[string]string) []map[string]string {
	var out []map[string]string
	for n := 1; n <= MaxInfoRows; n++ {
		if l := values[rowKey(n, "label")]; l != "" {
			out = append(out, map[string]string{"label": l, "value": values[rowKey(n, "value")]})
		}
	}
	values[infoRowsKey] = ""
	if len(out) > 0 {
		values[infoRowsKey] = "1"
	}
	return out
}

// ValidateInfo a tájékoztatót ellenőrzi.
func ValidateInfo(c Content) []Issue {
	out := validateGroup(c, infoGroup, "info.cta", defaultInfo)
	for n := 1; n <= MaxInfoRows; n++ {
		l, v := strings.TrimSpace(c[rowKey(n, "label")]), strings.TrimSpace(c[rowKey(n, "value")])
		if l == "" && v != "" {
			out = append(out, Issue{Level: LevelError, Scope: ScopeBlock, Key: rowKey(n, "label"),
				Message: fmt.Sprintf("A táblázat %d. sorának bal oldala üres, így a sor nem jelenne meg.", n)})
		}
		if l != "" && v == "" {
			out = append(out, Issue{Level: LevelWarn, Scope: ScopeBlock, Key: rowKey(n, "value"),
				Message: fmt.Sprintf("A táblázat %d. sorának jobb oldala üres.", n)})
		}
	}
	return out
}
