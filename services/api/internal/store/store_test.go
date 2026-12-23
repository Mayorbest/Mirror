package store

import (
	"strings"
	"testing"
)

const pre = "https://x.public.blob.vercel-storage.com/media/"

func good() ProductInput {
	stock := 3
	return ProductInput{Title: "  Adire   wrap dress ", PriceKobo: 2_500_000, Category: "clothing",
		Sizes: []string{"S", " M ", "m", ""}, Stock: &stock, Images: []string{pre + "a.jpg", pre + "a.jpg"}, Visible: true}
}

func TestCleanProductGood(t *testing.T) {
	in := good()
	if msg := cleanProduct(&in, []string{pre}); msg != "" {
		t.Fatal(msg)
	}
	if in.Title != "Adire wrap dress" || len(in.Sizes) != 2 || len(in.Images) != 1 || in.DeliveryDays != 3 {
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
		"long size":   func(p *ProductInput) { p.Sizes = []string{strings.Repeat("x", 21)} },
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
