package hirlevel

import "testing"

// Átírt cím mellett a mintaszövegen hagyott hír vagy pont is jelzést ad (élesben tilt).
func TestSampleBodies(t *testing.T) {
	flagged := func(list []Issue, key string) bool {
		for _, is := range list {
			if is.Key == key && is.Sample {
				return true
			}
		}
		return false
	}
	c := Content{newsKey(2, "on"): "1", newsKey(2, "title"): "Saját cím", newsKey(2, "text"): defaultNews[newsKey(1, "text")]}
	if !flagged(ValidateNews(c), newsKey(2, "text")) {
		t.Error("a hír mintaszövege átcsúszik")
	}
	c[newsKey(2, "text")] = "Saját szöveg"
	if flagged(ValidateNews(c), newsKey(2, "text")) {
		t.Error("a saját szöveget is mintának veszi")
	}
	def := []Product{{On: true, Code: "1", Name: "Minta", Price: "10 Ft"}}
	sel := append([]Product{{On: true, Code: "2", Name: "Saját", Price: "20 Ft"}}, def...)
	if !flagged(ValidateSamples(Content{}, sel, nil, Content{}, def), SampleProductsKey) || flagged(ValidateSamples(Content{}, sel[:1], nil, Content{}, def), SampleProductsKey) {
		t.Error("saját termék mellett maradt mintatermék")
	}
	a := Content{}
	for k, v := range defaultAnn {
		a[k] = v
	}
	a["ann.points.1.title"] = "Saját pont"
	if !flagged(ValidateAnn(a), "ann.points.1.text") {
		t.Error("a pont mintaszövege átcsúszik")
	}
}
