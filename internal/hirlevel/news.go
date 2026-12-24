package hirlevel

import (
	"fmt"
	"strings"
)

// A hírek a közös tartalomban vannak (news.items.<n>.<mező>), így a kampányokba, az időzített küldésbe,
// az átvitelbe és a tartalom-fájlba is bekerülnek. Egy hely akkor foglalt, ha az „on” mezője nem üres:
// "1" = a levélben van, "0" = kikapcsolva. A felület a foglalt helyeket hézag nélkül, sorrendben tartja.

// MaxNews ennyi hír vehető fel egy levélbe.
const MaxNews = 8

const (
	newsItemsKey  = "news.items"
	newsItemGroup = "hirelem" // nem jelenik meg a Közös tartalom csoportjai között
)

// newsFieldDefs egy hír mezői; a kulcs a news.items.<n>. után áll.
var newsFieldDefs = []Field{
	{Key: "on", Label: "A levélben", Kind: "text"},
	{Key: "label", Label: "Rovat (a cím felett)", Kind: "text", Soft: 30, Half: true, Tokens: true},
	{Key: "title", Label: "Hír címe", Kind: "text", Required: true, Soft: 70, Tokens: true},
	{Key: "text", Label: "Szöveg", Kind: "textarea", Soft: 320, Tokens: true},
	{Key: "image", Label: "Kép", Kind: "image",
		Help: "Az első hírhez fekvő, 1200 px széles kép való, a többihez négyzetes vagy 4:3 arányú (legalább 600 px széles). Kép nélkül a szöveg tölti ki a kártyát."},
	{Key: "imageAlt", Label: "Kép helyettesítő szövege", Kind: "text", Soft: 100},
	{Key: "url", Label: "Link (nem kötelező)", Kind: "url", Tokens: true},
	{Key: "cta", Label: "Gombfelirat", Kind: "text", Soft: 24, Half: true},
}

func newsKey(n int, field string) string { return fmt.Sprintf("%s.%d.%s", newsItemsKey, n, field) }

func init() {
	for n := 1; n <= MaxNews; n++ {
		for _, f := range newsFieldDefs {
			f.Key, f.Group, f.Required = newsKey(n, f.Key), newsItemGroup, false // (a cím hiányát a ValidateNews jelzi)
			Fields = append(Fields, f)
		}
	}
}

// defaultNews a mintahírek: egy új hírlevél ezekkel indul, a ValidateNews figyelmeztet rájuk.
var defaultNews = map[string]string{
	"news.count": "{hirszam} hír",
	"news.label": "01 / Hírek",
	"news.badge": "{hirszam} hír",
	"news.intro": "Röviden, ami a partnereinknek most fontos.",
	"news.cta":   "Tovább",
	"news.more":  "Minden hír a weboldalon",

	newsKey(1, "on"):       "1",
	newsKey(1, "label"):    "Újdonság",
	newsKey(1, "title"):    "Mintahír: megérkezett az új szezon kollekciója",
	newsKey(1, "text"):     "Ide kerül a legfontosabb hír, két-három mondatban. Az első hír mindig nagy képpel, kiemelve jelenik meg.",
	newsKey(1, "image"):    "{assets}/cover-balaton-1200x660.jpg",
	newsKey(1, "imageAlt"): "Horgász a Balaton partján, naplementében",
	newsKey(1, "url"):      "https://energofish.hu/",
	newsKey(2, "on"):       "1",
	newsKey(2, "label"):    "Szolgáltatás",
	newsKey(2, "title"):    "Mintahír: gyorsabb kiszállítás a téli hónapokban",
	newsKey(2, "text"):     "A többi hír kisebb képpel, egymás alatt következik. Egy-két mondat elég, a részletek a link mögött lehetnek.",
	newsKey(2, "image"):    "{assets}/cover-tel-1200x660.jpg",
	newsKey(2, "imageAlt"): "Téli tópart",
	newsKey(2, "url"):      "https://energofish.hu/",
	newsKey(2, "cta"):      "Részletek",
	newsKey(3, "on"):       "1",
	newsKey(3, "label"):    "Rövid hír",
	newsKey(3, "title"):    "Mintahír: kép és link nélkül is működik",
	newsKey(3, "text"):     "Ha nincs kép, a szöveg a teljes szélességet kitölti. Ha nincs link, a gomb elmarad.",
}

// completeBlocks a fájlból vagy mentésből jövő tartalom hiányzó hír- és bejelentésmezőit rendezi.
func (c Content) completeBlocks() Content {
	return c.completeNews().completeGroup(annGroup, "ann.").completeGroup(promoGroup, "promo.").completeGroup(infoGroup, "info.")
}

// completeNews ha a tartalomban van hír, a hiányzó hírmezőket üresre állítja, hogy ne keveredjenek bele
// a mintahírek vagy a korábbi hírek. Az „on” nélküli, kitöltött hír (kézzel írt fájl) bekapcsolt.
func (c Content) completeNews() Content {
	found := false
	for k := range c {
		if strings.HasPrefix(k, newsItemsKey+".") {
			found = true
			break
		}
	}
	if !found {
		return c
	}
	out := make(Content, len(c)+MaxNews*len(newsFieldDefs))
	for k, v := range c {
		out[k] = v
	}
	for n := 1; n <= MaxNews; n++ {
		if _, ok := out[newsKey(n, "on")]; !ok && strings.TrimSpace(out[newsKey(n, "title")]) != "" {
			out[newsKey(n, "on")] = "1"
		}
		for _, f := range newsFieldDefs {
			if _, ok := out[newsKey(n, f.Key)]; !ok {
				out[newsKey(n, f.Key)] = ""
			}
		}
	}
	return out
}

// SelectedNews a levélbe kerülő hírek sorszámai (1-től).
func SelectedNews(c Content) []int {
	var out []int
	for n := 1; n <= MaxNews; n++ {
		if strings.TrimSpace(c[newsKey(n, "on")]) == "1" {
			out = append(out, n)
		}
	}
	return out
}

// buildNews a hírek kitöltési értékei (a values már a partner változóival behelyettesítve).
func buildNews(news []int, values map[string]string, params, login string) []map[string]string {
	out := make([]map[string]string, 0, len(news))
	for i, n := range news {
		it := map[string]string{"first": ""}
		for _, f := range newsFieldDefs {
			it[f.Key] = values[newsKey(n, f.Key)]
		}
		if i == 0 {
			it["first"] = "1"
		}
		if it["imageAlt"] == "" {
			it["imageAlt"] = it["title"]
		}
		if it["cta"] == "" {
			it["cta"] = values["news.cta"]
		}
		it["url"] = AddLogin(AppendParams(it["url"], params), login)
		out = append(out, it)
	}
	return out
}

// sampleNews igaz, ha az érték valamelyik mintahír ugyanilyen mezője (a hírek sorrendje cserélhető).
func sampleNews(field, v string) bool {
	for n := 1; n <= 3; n++ {
		if v == defaultNews[newsKey(n, field)] {
			return true
		}
	}
	return false
}

// ValidateNews a híreket ellenőrzi (az Issue.Key a mező teljes kulcsa, az Index a hír helye 0-tól).
func ValidateNews(c Content) []Issue {
	var out []Issue
	tokens := PartnerTokens(&SamplePartner)
	tokens["assets"] = "https://pelda.hu/assets"
	sel := SelectedNews(c)
	for _, n := range sel {
		add := func(level, field, msg string) {
			out = append(out, Issue{Level: level, Scope: ScopeBlock, Key: newsKey(n, field), Index: n - 1, Message: fmt.Sprintf("%d. hír: %s", n, msg)})
		}
		get := func(field string) string { return strings.TrimSpace(c[newsKey(n, field)]) }
		if get("title") == "" {
			add(LevelError, "title", "hiányzik a címe")
		} else if sampleNews("title", get("title")) {
			add(LevelWarn, "title", "ez még a program mintahíre – írd át, vagy töröld")
			out[len(out)-1].Sample = true
		}
		if get("text") == "" {
			add(LevelWarn, "text", "nincs szövege")
		} else if sampleNews("text", get("text")) {
			add(LevelWarn, "text", "a szövege még a program mintája – írd át")
			out[len(out)-1].Sample = true
		}
		for _, f := range newsFieldDefs {
			v, _, _ := Expand(get(f.Key), tokens, f.IsURLKind())
			if v == "" {
				continue
			}
			if f.IsURLKind() {
				if f.Kind == "image" && IsLocalAsset(get(f.Key)) {
					continue
				}
				if lvl, msg := checkURL(v, f.Kind); lvl != "" {
					add(lvl, f.Key, strings.ToLower(strings.SplitN(f.Label, " (", 2)[0])+": "+msg)
				}
			} else if l := runeLen(v); f.Soft > 0 && l > f.Soft {
				add(LevelWarn, f.Key, fmt.Sprintf("%s: %d karakter, javasolt legfeljebb %d", strings.ToLower(f.Label), l, f.Soft))
			}
		}
		if get("cta") != "" && get("url") == "" {
			add(LevelWarn, "url", "van gombfelirata, de nincs linkje, ezért a gomb nem jelenik meg")
		}
	}
	if len(sel) == 0 {
		out = append(out, Issue{Level: LevelError, Scope: ScopeBlock, Index: -1, Message: "Nincs hír a levélben: vegyél fel hírt az „Új hír” gombbal."})
	}
	return out
}
