package hirlevel

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestMeasureMailSizes(t *testing.T) {
	in := sendFixture(t)
	partners := in.Partners[:2]
	partners[1].Overrides = map[string]string{"note.body": strings.Repeat("Hosszú személyes levél, sok-sok szöveggel. ", 2600)}
	rep, err := MeasureMailSizes(in.Content, in.Products, partners, nil, in.Tpl, CampaignUTM(DefaultUTM, "teszt"))
	if err != nil {
		t.Fatal(err)
	}
	if rep.Checked != 2 || len(rep.Over) != 1 || rep.Over[0].Index != 1 || rep.Max.Index != 1 || rep.LimitKB != 100 {
		t.Fatalf("mérés: %+v", rep)
	}
	if rep.Over[0].Bytes <= GmailClipBytes {
		t.Errorf("méret: %d", rep.Over[0].Bytes)
	}
	// a kijelölés számít: csak az első partner
	rep, err = MeasureMailSizes(in.Content, in.Products, partners, []int{0}, in.Tpl, "")
	if err != nil || rep.Checked != 1 || len(rep.Over) != 0 || rep.Max.Bytes <= 0 {
		t.Fatalf("kijelölés: %+v %v", rep, err)
	}
	// partner nélkül a mintapartnerrel mér
	rep, err = MeasureMailSizes(in.Content, in.Products, nil, nil, in.Tpl, "")
	if err != nil || rep.Checked != 1 || rep.Max.Index != -1 {
		t.Fatalf("mintapartner: %+v %v", rep, err)
	}

	// a küldési terv és a generálás is figyelmeztet, a partner nevével
	in.Partners[1].Overrides = partners[1].Overrides
	plan := BuildSendPlan(in)
	if plan.Big != 1 || len(plan.BigNames) != 1 || plan.BigNames[0] != "Kovács Anna" {
		t.Fatalf("terv: big=%d %v", plan.Big, plan.BigNames)
	}
	if !strings.Contains(strings.Join(plan.Warnings, "\n"), "Gmail") {
		t.Errorf("nincs figyelmeztetés: %v", plan.Warnings)
	}
	res, err := Generate(os.DirFS("../../assets"), in.Tpl, in.Content, in.Products, in.Partners[:2], GenerateOptions{OutputDir: filepath.Join(t.TempDir(), "ki")})
	if err != nil {
		t.Fatal(err)
	}
	if w := strings.Join(res.Warnings, "\n"); !strings.Contains(w, "1 levél nagyobb 100 KB-nál") || !strings.Contains(w, "Kovács Anna") {
		t.Errorf("generálás: %v", res.Warnings)
	}
}

func TestClipExamples(t *testing.T) {
	if got := clipExamples([]string{"a", "b"}, 3); got != "a, b" {
		t.Error(got)
	}
	if got := clipExamples([]string{"a", "b", "c", "d", "e"}, 3); got != "a, b, c és még 2" {
		t.Error(got)
	}
}
