package hirlevel

import (
	"fmt"
	"sort"
	"strings"
)

// GmailClipBytes a levél HTML-jének az a mérete, amely fölött a Gmail levágja a levelet
// („[Az üzenet le van vágva]”, kb. 102 KB): a lábléc és a leiratkozó link sem látszik.
// Biztonsági tartalékkal 100 KB-nál jelzünk.
const GmailClipBytes = 100 * 1024

// GmailNearBytes fölött a levél „közel van” a levágási határhoz.
const GmailNearBytes = 90 * 1024

// MailSize egy partner kész levelének mérete.
type MailSize struct {
	Index int    `json:"index"` // a partner sorszáma a betöltött listában (-1: mintapartner)
	Row   int    `json:"row"`
	Name  string `json:"name"`
	Email string `json:"email"`
	Bytes int    `json:"bytes"`
}

// MailSizeReport a levélméret-ellenőrzés eredménye.
type MailSizeReport struct {
	Checked int        `json:"checked"`
	Over    []MailSize `json:"over"` // GmailClipBytes fölött: a Gmail levágja
	Near    []MailSize `json:"near"` // GmailNearBytes és GmailClipBytes között
	Max     MailSize   `json:"max"`
	LimitKB int        `json:"limitKB"`
	NearKB  int        `json:"nearKB"`
}

// SizeKB a bájtszám kilobájtban, felfelé kerekítve.
func SizeKB(n int) int { return (n + 1023) / 1024 }

// MailHTML a partner levelének HTML-je úgy, ahogy kiküldésre kerül: kitöltött sablon, „csak
// világos” jelölés, Outlook-barát képek és a kampány linkparaméterei (UTM). A mérethez kell;
// a valódi küldés a BuildSendPlan-ben készül.
func MailHTML(c Content, products []Product, p *Partner, tpl *Template, params string) (string, error) {
	d := Build(c, products, p, tpl, "")
	html, missing := tpl.Render(d)
	if len(missing) > 0 {
		return "", fmt.Errorf("a sablon ismeretlen mezőket használ: %s", strings.Join(missing, ", "))
	}
	html = LightOnly(html)
	if OutlookSafeOn(c) {
		html = OutlookSafeHTML(html, c["assets.base"])
	}
	html = SizeImages(html)
	return AddLinkParams(html, params, strings.TrimSpace(d.Values["footer.unsubscribe.url"])), nil
}

// MeasureMailSizes a kijelölt partnerek (only üres: mind) leveleinek méretét méri, és
// kigyűjti a Gmail-levágás határán túliakat és a határhoz közelieket (legnagyobb elöl).
func MeasureMailSizes(c Content, products []Product, partners []Partner, only []int, tpl *Template, params string) (*MailSizeReport, error) {
	rep := &MailSizeReport{Over: []MailSize{}, Near: []MailSize{}, Max: MailSize{Index: -1},
		LimitKB: GmailClipBytes / 1024, NearKB: GmailNearBytes / 1024}
	if tpl == nil {
		return nil, fmt.Errorf("nincs kiválasztott sablon")
	}
	measure := func(idx int, p *Partner) error {
		html, err := MailHTML(c, products, p, tpl, params)
		if err != nil {
			return err
		}
		m := MailSize{Index: idx, Row: p.Row, Name: firstNonEmpty(p.Name, p.Company), Email: p.Email, Bytes: len(html)}
		rep.Checked++
		if m.Bytes > rep.Max.Bytes {
			rep.Max = m
		}
		switch {
		case m.Bytes > GmailClipBytes:
			rep.Over = append(rep.Over, m)
		case m.Bytes > GmailNearBytes:
			rep.Near = append(rep.Near, m)
		}
		return nil
	}
	if len(partners) == 0 {
		sp := SamplePartner
		if err := measure(-1, &sp); err != nil {
			return nil, err
		}
	} else {
		list := only
		if len(list) == 0 {
			list = make([]int, len(partners))
			for i := range partners {
				list[i] = i
			}
		}
		for _, i := range list {
			if i < 0 || i >= len(partners) || PartnerBlocked(&partners[i]) {
				continue
			}
			if err := measure(i, &partners[i]); err != nil {
				return nil, err
			}
		}
	}
	bySize := func(l []MailSize) { sort.SliceStable(l, func(i, j int) bool { return l[i].Bytes > l[j].Bytes }) }
	bySize(rep.Over)
	bySize(rep.Near)
	return rep, nil
}

// clipExamples legfeljebb n partner neve / e-mail címe a figyelmeztetésekhez.
func clipExamples(names []string, n int) string {
	if len(names) <= n {
		return strings.Join(names, ", ")
	}
	return strings.Join(names[:n], ", ") + fmt.Sprintf(" és még %d", len(names)-n)
}
