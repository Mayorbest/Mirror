package orders

import (
	"regexp"
	"testing"
	"time"
)

func TestPrice(t *testing.T) {
	// ₦38,500 dress, delivery ₦3,000, 8%.
	q := price(3_850_000, 1, 300_000, 800)
	if q.Subtotal != 3_850_000 || q.Total != 4_150_000 || q.Fee != 308_000 || q.Seller != 3_842_000 {
		t.Fatalf("8%%: %+v", q)
	}
	// Founding seller, 2 items, free delivery: 5% of ₦50,000 = ₦2,500.
	q = price(2_500_000, 2, 0, 500)
	if q.Fee != 250_000 || q.Seller != 4_750_000 || q.Total != 5_000_000 {
		t.Fatalf("5%%: %+v", q)
	}
	// Rounds to the nearest kobo: 8% of ₦333.33 = 2666.64 kobo → 2667.
	if q := price(33_333, 1, 0, 800); q.Fee != 2667 || q.Seller+q.Fee != q.Subtotal {
		t.Fatalf("rounding: %+v", q)
	}
}

func TestRate(t *testing.T) {
	now := time.Now()
	later := now.Add(24 * time.Hour)
	before := now.Add(-time.Hour)
	if r := (&listing{feeBps: 800, foundingUntil: &later}).rate(now); r != 500 {
		t.Errorf("founding: %d", r)
	}
	if r := (&listing{feeBps: 800, foundingUntil: &before}).rate(now); r != 800 {
		t.Errorf("expired founding: %d", r)
	}
	if r := (&listing{feeBps: 300, foundingUntil: &later}).rate(now); r != 300 {
		t.Errorf("a lower custom rate stays: %d", r)
	}
}

func TestCanDispute(t *testing.T) {
	now := time.Now()
	in := func(d time.Duration) *time.Time { x := now.Add(d); return &x }
	days := 3
	cases := []struct {
		name string
		x    row
		want bool
	}{
		{"delivered, window open", row{Order: Order{Status: "delivered", ReleaseAt: in(time.Hour)}}, true},
		{"delivered, window over", row{Order: Order{Status: "delivered", ReleaseAt: in(-time.Minute)}}, false},
		{"shipped on time", row{Order: Order{Status: "shipped", PaidAt: in(-2 * 24 * time.Hour)}, deliveryDays: &days}, false},
		{"shipped and late", row{Order: Order{Status: "shipped", PaidAt: in(-7 * 24 * time.Hour)}, deliveryDays: &days}, true},
		{"completed", row{Order: Order{Status: "completed"}}, false},
		{"unpaid", row{Order: Order{Status: "pending_payment"}}, false},
	}
	for _, c := range cases {
		if got := canDispute(&c.x, now); got != c.want {
			t.Errorf("%s: got %v", c.name, got)
		}
	}
}

func TestCodesAndFormatting(t *testing.T) {
	if !regexp.MustCompile(`^MR-[2-9A-HJ-NP-Z]{6}$`).MatchString(randomCode()) {
		t.Error("order code")
	}
	for i := 0; i < 50; i++ {
		if !regexp.MustCompile(`^[0-9]{6}$`).MatchString(deliveryCode()) {
			t.Fatal("delivery code")
		}
	}
	if !tokenRe.MatchString(token(24)) {
		t.Error("rider token")
	}
	if naira(4_150_000) != "₦41,500" || naira(10_000) != "₦100" || naira(123_456_700) != "₦1,234,567" {
		t.Errorf("naira: %s %s %s", naira(4_150_000), naira(10_000), naira(123_456_700))
	}
	if !validState("Lagos") || !validState("FCT (Abuja)") || validState("Lagos State") || len(States) != 37 {
		t.Error("states")
	}
}

func TestShapeHidesSecrets(t *testing.T) {
	h := &Handler{}
	buyer, seller := "b", "s"
	x := &row{Order: Order{ID: "o", Status: "shipped", DeliveryMethod: "delivery"}, buyerID: &buyer, sellerID: &seller,
		code: "123456", riderToken: "tok", feeKobo: 10, sellerKobo: 90}
	type viewer = struct{ id, role string }
	b := h.shape(x, viewerOf("b", ""))
	if b == nil || b.Role != "buyer" || b.DeliveryCode == nil || b.FeeKobo != nil || b.RiderLink != nil {
		t.Fatalf("buyer view: %+v", b)
	}
	s := h.shape(x, viewerOf("s", ""))
	if s == nil || s.DeliveryCode != nil || s.RiderLink == nil || s.SellerKobo == nil || !s.CanDeliver {
		t.Fatalf("seller view: %+v", s)
	}
	if h.shape(x, viewerOf("someone", "")) != nil {
		t.Fatal("stranger can see the order")
	}
	if a := h.shape(x, viewerOf("admin1", "admin")); a == nil || a.DeliveryCode != nil {
		t.Fatal("admin view")
	}
	x.Status = "pending_payment"
	if h.shape(x, viewerOf("s", "")) != nil {
		t.Fatal("seller sees an unpaid order")
	}
	_ = viewer{}
}
