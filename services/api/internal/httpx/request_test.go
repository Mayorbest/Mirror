package httpx

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestCursorRoundTrip(t *testing.T) {
	now := time.Date(2027, 1, 5, 10, 30, 0, 123456789, time.UTC)
	c, err := DecodeCursor(EncodeCursor(now, "abc"))
	if err != nil || c == nil || !c.Time.Equal(now) || c.ID != "abc" {
		t.Fatalf("round trip failed: %+v %v", c, err)
	}
	if c, err := DecodeCursor(""); c != nil || err != nil {
		t.Fatal("empty cursor should be nil")
	}
	if _, err := DecodeCursor("!!!"); err == nil {
		t.Fatal("garbage cursor should fail")
	}
}

func TestRateLimiter(t *testing.T) {
	l := NewRateLimiter(2, time.Minute)
	if !l.Allow("ip") || !l.Allow("ip") {
		t.Fatal("first two should pass")
	}
	if l.Allow("ip") {
		t.Fatal("third should be blocked")
	}
	if !l.Allow("other") {
		t.Fatal("other keys are counted separately")
	}
}

func TestSameOrigin(t *testing.T) {
	h := SameOrigin("http://localhost:3000")(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	cases := []struct {
		method, origin string
		want           int
	}{
		{http.MethodPost, "http://localhost:3000", http.StatusNoContent},
		{http.MethodPost, "", http.StatusNoContent},
		{http.MethodPost, "https://evil.example", http.StatusForbidden},
		{http.MethodGet, "https://evil.example", http.StatusNoContent},
	}
	for _, c := range cases {
		req := httptest.NewRequest(c.method, "/", nil)
		if c.origin != "" {
			req.Header.Set("Origin", c.origin)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != c.want {
			t.Errorf("%s from %q: got %d, want %d", c.method, c.origin, rec.Code, c.want)
		}
	}
}
