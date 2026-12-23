package store

import (
	"strings"
	"testing"
)

const pre = "https://x.public.blob.vercel-storage.com/media/"

func good() ProductInput {
	stock := 3
	return ProductInput{Title: "  Adire   wrap dress ", PriceKobo: 2_500_000, Category: "clothing",
		Stock: &stock, Images: []string{pre + "a.jpg", pre + "a.jpg"}, Visible: true}
}

func TestCleanProductGood(t *testing.T) {
	in := good()
	if msg := cleanProduct(&in, []string{pre}); msg != "" {
		t.Fatal(msg)
	}
	if in.Title != "Adire wrap dress" || in.SizeType != "none" || len(in.Images) != 1 || in.DeliveryDays != 3 {
		t.Fatalf("not cleaned: %+v", in)
	}
}

func TestCleanProductRejects(t *testing.T) {
	cases := map[string]func(*ProductInput){
		"cheap":       func(p *ProductInput) { p.PriceKobo = 5000 },
		"kobo":        func(p *ProductInput) { p.PriceKobo = 2_500_050 },
		"category":    func(p *ProductInput) { p.Category = "cars" },
		"no stock":    func(p *ProductInput) { p.Stock = nil },
		"foreign img": func(p *ProductInput) { p.Images = []string{"https://evil.example/a.jpg"} },
		"no img":      func(p *ProductInput) { p.Images = nil },
		"long size": func(p *ProductInput) {
			p.SizeType = "letter"
			p.Options = []OptionInput{{Label: strings.Repeat("x", 21), Stock: p.Stock}}
		},
		"no options":  func(p *ProductInput) { p.SizeType = "volume" },
		"bad type":    func(p *ProductInput) { p.SizeType = "huge" },
		"measure rtw": func(p *ProductInput) { p.SizeType = "measure"; p.Measurements = []string{"bust"} },
		"option stock": func(p *ProductInput) {
			p.SizeType = "uk"
			p.Options = []OptionInput{{Label: "UK 10"}}
		},
		"option price": func(p *ProductInput) {
			p.SizeType = "uk"
			p.Options = []OptionInput{{Label: "UK 10", PriceKobo: k(5000), Stock: p.Stock}}
		},
		"slow":        func(p *ProductInput) { p.DeliveryDays = 61 },
		"short title": func(p *ProductInput) { p.Title = "a" },
		"too many img": func(p *ProductInput) {
			p.Images = []string{pre + "1.jpg", pre + "2.jpg", pre + "3.jpg", pre + "4.jpg", pre + "5.jpg", pre + "6.jpg", pre + "7.jpg", pre + "8.jpg", pre + "9.jpg"}
		},
	}
	for name, change := range cases {
		in := good()
		change(&in)
		if cleanProduct(&in, []string{pre}) == "" {
			t.Errorf("%s: accepted", name)
		}
	}
	in := good()
	in.Stock, in.MadeToOrder = nil, true
	if msg := cleanProduct(&in, []string{pre}); msg != "" {
		t.Errorf("made to order without stock refused: %s", msg)
	}
}

func TestSlugAndLike(t *testing.T) {
	if got := slugify("Ada's Couture — Lagos!"); got != "ada-s-couture-lagos" {
		t.Errorf("slugify: %q", got)
	}
	if got := likeSafe(`50%_off\`); got != `50\%\_off\\` {
		t.Errorf("likeSafe: %q", got)
	}
}

func i(n int) *int     { return &n }
func k(n int64) *int64 { return &n }

func TestSizingOptions(t *testing.T) {
	in := good()
	in.Category, in.SizeType = "fragrance", "volume"
	in.PriceKobo = 3_000_000
	in.Options = []OptionInput{
		{Label: " 50ml ", Stock: i(4)},
		{Label: "100ML", PriceKobo: k(5_500_000), Stock: i(2)},
		{Label: "100ml", Stock: i(9)},                         // duplicate, dropped
		{Label: "30ml", PriceKobo: k(3_000_000), Stock: i(0)}, // same as main price → nil
	}
	in.Measurements = []string{"bust"} // ignored: not made to order
	if msg := cleanProduct(&in, []string{pre}); msg != "" {
		t.Fatal(msg)
	}
	if len(in.Options) != 3 || in.Options[0].Label != "50ml" || in.Options[2].PriceKobo != nil {
		t.Fatalf("options: %+v", in.Options)
	}
	if in.Stock == nil || *in.Stock != 6 {
		t.Fatalf("stock should be the total, got %v", in.Stock)
	}
	if len(in.Measurements) != 0 {
		t.Fatal("measurements kept on a ready-made product")
	}
	if lo, hi := priceRange(&in); lo != 3_000_000 || hi != 5_500_000 {
		t.Fatalf("range %d-%d", lo, hi)
	}

	m := good()
	m.SizeType, m.MadeToOrder, m.Stock = "measure", true, nil
	m.Measurements = []string{"Bust", "waist", "bust", "hips"}
	m.Options = []OptionInput{{Label: "M"}}
	if msg := cleanProduct(&m, []string{pre}); msg != "" {
		t.Fatal(msg)
	}
	if len(m.Measurements) != 3 || len(m.Options) != 0 || m.Stock != nil {
		t.Fatalf("measure: %+v", m)
	}
	bad := good()
	bad.SizeType, bad.MadeToOrder, bad.Stock, bad.Measurements = "measure", true, nil, []string{"shoe size"}
	if cleanProduct(&bad, []string{pre}) == "" {
		t.Error("unknown measurement accepted")
	}
}
