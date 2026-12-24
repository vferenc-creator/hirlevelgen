package hirlevel

import (
	"fmt"
	"strconv"
	"strings"
)

// Bejelentés / meghívó (ann.*): egy téma, egy fő gomb; ha az esemény adatai közül bármelyik ki van töltve,
// megjelenik az esemény-sáv; legfeljebb MaxPoints pont vagy programpont. A mezők a 3. lépésben vannak.

// MaxPoints ennyi pont adható meg.
const MaxPoints = 5

const (
	annGroup     = "bejelentes" // nem a Közös tartalom, hanem a 3. lépés mutatja
	annPointsKey = "ann.points" // a kitöltött pontok listája; feltételként igaz, ha van pont
	annEventKey  = "ann.event"  // feltételként igaz, ha van eseményadat
)

// annEventFields az esemény-sáv mezői (ann.<név>, felirata ann.<név>Label).
var annEventFields = []string{"when", "where", "deadline"}

func pointKey(n int, field string) string { return fmt.Sprintf("%s.%d.%s", annPointsKey, n, field) }

func init() {
	add := func(f Field) {
		f.Group = annGroup
		Fields = append(Fields, f)
	}
	add(Field{Key: "ann.cta", Label: "Gombfelirat", Kind: "text", Soft: 28, Half: true})
	add(Field{Key: "ann.cta.url", Label: "Gomb linkje", Kind: "url", Tokens: true, Half: true, Help: "Üresen hagyva a gomb elmarad."})
	add(Field{Key: "ann.closing", Label: "Záró mondat", Kind: "textarea", Soft: 140, Tokens: true,
		Help: "A levél végén, alatta a gomb megismételve. Üresen hagyva a záró rész elmarad."})
	add(Field{Key: "ann.whenLabel", Label: "Időpont címkéje", Kind: "text", Soft: 20, Half: true})
	add(Field{Key: "ann.when", Label: "Időpont", Kind: "textarea", Soft: 60, Half: true, Placeholder: "pl. 2027. január 22., 10:00"})
	add(Field{Key: "ann.whereLabel", Label: "Helyszín címkéje", Kind: "text", Soft: 20, Half: true})
	add(Field{Key: "ann.where", Label: "Helyszín", Kind: "textarea", Soft: 80, Half: true})
	add(Field{Key: "ann.deadlineLabel", Label: "Határidő címkéje", Kind: "text", Soft: 20, Half: true})
	add(Field{Key: "ann.deadline", Label: "Határidő", Kind: "textarea", Soft: 60, Half: true})
	add(Field{Key: "ann.pointsLabel", Label: "A pontok címkéje", Kind: "text", Soft: 40})
	for n := 1; n <= MaxPoints; n++ {
		add(Field{Key: pointKey(n, "title"), Label: fmt.Sprintf("%d. pont címe", n), Kind: "text", Soft: 60, Tokens: true})
		add(Field{Key: pointKey(n, "text"), Label: fmt.Sprintf("%d. pont szövege", n), Kind: "textarea", Soft: 180, Tokens: true})
	}
}

// defaultAnn a mintabejelentés; a ValidateAnn figyelmeztet, amíg a tartalma nincs átírva.
var defaultAnn = map[string]string{
	"ann.cta":            "Megnézem a részleteket",
	"ann.cta.url":        "https://energofish.hu/",
	"ann.closing":        "Találkozzunk személyesen is!",
	"ann.whenLabel":      "Mikor",
	"ann.when":           "Minta: 2027. január 22., 10:00",
	"ann.whereLabel":     "Hol",
	"ann.where":          "Minta: bemutatóterem, Budapest",
	"ann.deadlineLabel":  "Jelentkezés",
	"ann.deadline":       "Minta: január 15-ig",
	"ann.pointsLabel":    "Amit érdemes tudni",
	pointKey(1, "title"): "Mintapont: mi az újdonság?",
	pointKey(1, "text"):  "Egy-két mondat arról, miért fontos ez a partnernek.",
	pointKey(2, "title"): "Mintapont: mi a teendő?",
	pointKey(2, "text"):  "Meghívónál ide kerülhet a program is, időpontonként egy pont.",
}

// completeGroup ha a tartalomban van a csoporthoz (bejelentés, akció) tartozó mező, a hiányzó mezőket üresre
// állítja (a címkék kivételével), hogy a minta ne keveredjen bele.
func (c Content) completeGroup(group, prefix string) Content {
	found := false
	for k := range c {
		if strings.HasPrefix(k, prefix) {
			found = true
			break
		}
	}
	if !found {
		return c
	}
	out := make(Content, len(c)+32)
	for k, v := range c {
		out[k] = v
	}
	for i := range Fields {
		k := Fields[i].Key
		if _, ok := out[k]; !ok && Fields[i].Group == group && !strings.HasSuffix(k, "Label") {
			out[k] = ""
		}
	}
	return out
}

// buildPoints a kitöltött pontok, és a sablon feltételeihez az ann.points / ann.event érték.
func buildPoints(values map[string]string) []map[string]string {
	var out []map[string]string
	for n := 1; n <= MaxPoints; n++ {
		title, text := values[pointKey(n, "title")], values[pointKey(n, "text")]
		if title == "" {
			continue
		}
		it := map[string]string{"num": strconv.Itoa(len(out) + 1), "title": title, "text": text, "first": ""}
		if len(out) == 0 {
			it["first"] = "1"
		}
		out = append(out, it)
	}
	values[annPointsKey], values[annEventKey] = "", ""
	if len(out) > 0 {
		values[annPointsKey] = "1"
	}
	for _, k := range annEventFields {
		if values["ann."+k] != "" {
			values[annEventKey] = "1"
		}
	}
	return out
}

// validateGroup a 3. lépés egy mezőcsoportját ellenőrzi: mintaszöveg, hossz, linkek, a gomb felirata és linkje.
func validateGroup(c Content, group, ctaKey string, samples map[string]string) (out []Issue) {
	add := func(level, key, msg string) {
		out = append(out, Issue{Level: level, Scope: ScopeBlock, Key: key, Index: 0, Message: msg})
	}
	get := func(k string) string { return strings.TrimSpace(c[k]) }
	tokens := PartnerTokens(&SamplePartner)
	for i := range Fields {
		f := &Fields[i]
		if f.Group != group || get(f.Key) == "" {
			continue
		}
		if def := samples[f.Key]; get(f.Key) == def && def != "" && (strings.HasPrefix(def, "Minta") || f.Key == "promo.discount" || (strings.HasPrefix(f.Key, "ann.points.") && strings.HasSuffix(f.Key, ".text"))) {
			add(LevelWarn, f.Key, f.Label+": ez még a program mintaszövege – írd át, vagy töröld")
			out[len(out)-1].Sample = true
			continue
		}
		v, _, _ := Expand(get(f.Key), tokens, f.IsURLKind())
		if f.IsURLKind() {
			if f.Kind == "image" && IsLocalAsset(get(f.Key)) {
				continue
			}
			if lvl, msg := checkURL(v, f.Kind); lvl != "" {
				add(lvl, f.Key, f.Label+": "+msg)
			}
		} else if n := runeLen(v); f.Soft > 0 && n > f.Soft {
			add(LevelWarn, f.Key, fmt.Sprintf("%s: %d karakter, javasolt legfeljebb %d", f.Label, n, f.Soft))
		}
	}
	if get(ctaKey+".url") != "" && get(ctaKey) == "" {
		add(LevelError, ctaKey, "Van link, de a gombnak nincs felirata.")
	}
	if get(ctaKey) != "" && get(ctaKey+".url") == "" {
		add(LevelWarn, ctaKey+".url", "A gombnak nincs linkje, ezért nem jelenik meg.")
	}
	return out
}

// ValidateAnn a bejelentést ellenőrzi.
func ValidateAnn(c Content) []Issue {
	out := validateGroup(c, annGroup, "ann.cta", defaultAnn)
	for n := 1; n <= MaxPoints; n++ {
		if strings.TrimSpace(c[pointKey(n, "title")]) == "" && strings.TrimSpace(c[pointKey(n, "text")]) != "" {
			out = append(out, Issue{Level: LevelError, Scope: ScopeBlock, Key: pointKey(n, "title"),
				Message: fmt.Sprintf("A(z) %d. pontnak van szövege, de nincs címe, így nem jelenne meg.", n)})
		}
	}
	return out
}
