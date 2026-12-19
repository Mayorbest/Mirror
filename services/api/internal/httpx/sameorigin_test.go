package httpx

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSameOriginOnVercel(t *testing.T) {
	ok := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })
	h := SameOrigin("https://mirror.example")(ok)
	cases := []struct {
		name    string
		headers map[string]string
		host    string
		want    int
	}{
		{"no origin (curl)", nil, "api.local", 204},
		{"configured origin", map[string]string{"Origin": "https://mirror.example"}, "x", 204},
		{"browser says same-origin", map[string]string{"Origin": "https://mirror-abc.vercel.app", "Sec-Fetch-Site": "same-origin"}, "x", 204},
		{"origin matches forwarded host", map[string]string{"Origin": "https://mirror-abc.vercel.app", "X-Forwarded-Host": "mirror-abc.vercel.app"}, "internal", 204},
		{"origin matches host", map[string]string{"Origin": "https://mirror-abc.vercel.app"}, "mirror-abc.vercel.app", 204},
		{"other site", map[string]string{"Origin": "https://evil.example", "Sec-Fetch-Site": "cross-site", "X-Forwarded-Host": "mirror-abc.vercel.app"}, "x", 403},
		{"other site, no fetch metadata", map[string]string{"Origin": "https://evil.example"}, "mirror.example", 403},
	}
	for _, c := range cases {
		r := httptest.NewRequest(http.MethodPost, "/v1/auth/signup", nil)
		r.Host = c.host
		for k, v := range c.headers {
			r.Header.Set(k, v)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != c.want {
			t.Errorf("%s: got %d, want %d", c.name, w.Code, c.want)
		}
	}
}
