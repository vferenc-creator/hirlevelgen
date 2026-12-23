package hirlevel

// Akció (promo.*): kedvezmény, kuponkód, határidő, fő gomb, feltételek és választható színvilág. A termékek
// ugyanazok, mint a termékajánlóban, de itt nem kötelezők. A mezők a 3. lépésben vannak.

const promoGroup = "akcio" // nem a Közös tartalom, hanem a 3. lépés mutatja

// PromoTheme egy színvilág. A sablon a {{promo.bg}} … kulcsokkal használja; a kontrasztot teszt ellenőrzi.
type PromoTheme struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Bg       string `json:"bg"`       // a nyitó panel háttere
	Fg       string `json:"fg"`       // főcím a panelen
	Muted    string `json:"muted"`    // bevezető a panelen
	Accent   string `json:"accent"`   // kedvezmény, gombok, határidősáv
	OnAccent string `json:"onAccent"` // szöveg a gombon és a határidősávon
	Link     string `json:"link"`     // ár és kedvezmény fehér alapon
	Stripe   string `json:"stripe"`   // csík a fejléc alatt
}

// PromoThemes a választható színvilágok; az első az alapértelmezett.
var PromoThemes = []PromoTheme{
	{"fekete", "Black Friday", "#1A171E", "#FFFFFF", "#D6D6D6", "#F1A32B", "#1A171E", "#9E5F0C", "#F1A32B"},
	{"karacsony", "Karácsony", "#7A1620", "#FFFFFF", "#F3D9D5", "#F2C14E", "#3A0A10", "#9B1C28", "#F2C14E"},
	{"tel", "Tél", "#12344D", "#FFFFFF", "#CFE0EB", "#F1A32B", "#1A171E", "#1B5E86", "#F1A32B"},
	{"tavasz", "Tavasz", "#1E4D35", "#FFFFFF", "#D3E5DA", "#F2C14E", "#1A171E", "#256B47", "#F2C14E"},
	{"nyar", "Nyár", "#F1A32B", "#1A171E", "#33230A", "#1A171E", "#FFFFFF", "#9E5F0C", "#F1A32B"},
}

// FindPromoTheme a színvilág azonosító szerint; ismeretlennél az első.
func FindPromoTheme(id string) *PromoTheme {
	for i := range PromoThemes {
		if PromoThemes[i].ID == id {
			return &PromoThemes[i]
		}
	}
	return &PromoThemes[0]
}

// colors a sablon színkulcsai.
func (t *PromoTheme) colors() map[string]string {
	return map[string]string{"promo.bg": t.Bg, "promo.fg": t.Fg, "promo.muted": t.Muted, "promo.accent": t.Accent,
		"promo.onAccent": t.OnAccent, "promo.link": t.Link, "promo.stripe": t.Stripe}
}

func init() {
	for _, f := range []Field{
		{Key: "promo.theme", Label: "Színvilág", Kind: "text"},
		{Key: "promo.discount", Label: "Kedvezmény (nagy betűvel)", Kind: "text", Soft: 8, Half: true, Placeholder: "pl. −30%"},
		{Key: "promo.discountNote", Label: "Mire vonatkozik", Kind: "text", Soft: 45, Half: true, Placeholder: "pl. minden feeder botra"},
		{Key: "promo.deadlineLabel", Label: "Határidő címkéje", Kind: "text", Soft: 24, Half: true},
		{Key: "promo.deadline", Label: "Határidő", Kind: "text", Soft: 45, Half: true, Placeholder: "pl. november 27–30."},
		{Key: "promo.codeLabel", Label: "Kuponkód címkéje", Kind: "text", Soft: 24, Half: true},
		{Key: "promo.code", Label: "Kuponkód", Kind: "text", Soft: 16, Half: true, Help: "Üresen hagyva a kupon kerete elmarad."},
		{Key: "promo.cta", Label: "Gombfelirat", Kind: "text", Soft: 28, Half: true},
		{Key: "promo.cta.url", Label: "Gomb linkje", Kind: "url", Tokens: true, Half: true, Help: "Üresen hagyva a gomb elmarad."},
		{Key: "promo.terms", Label: "Feltételek (apró betűvel)", Kind: "textarea", Soft: 300, Tokens: true},
	} {
		f.Group = promoGroup
		Fields = append(Fields, f)
	}
}

// defaultPromo a minta; a kedvezményre és a „Minta” kezdetű szövegekre a program figyelmeztet.
var defaultPromo = map[string]string{
	"promo.theme":         "fekete",
	"promo.discount":      "−20%",
	"promo.discountNote":  "Minta: a kiválasztott termékekre",
	"promo.deadlineLabel": "Meddig tart",
	"promo.deadline":      "Minta: november 27–30.",
	"promo.codeLabel":     "Kuponkód",
	"promo.cta":           "Irány az akció",
	"promo.cta.url":       "https://energofish.hu/",
	"promo.terms":         "Minta: az akció a készlet erejéig érvényes.",
}

// ValidatePromo az akció mezőit ellenőrzi.
func ValidatePromo(c Content) []Issue {
	return validateGroup(c, promoGroup, "promo.cta", defaultPromo)
}
