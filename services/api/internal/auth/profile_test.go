package auth

import "testing"

func TestCleanWebsite(t *testing.T) {
	cases := map[string]struct {
		want string
		ok   bool
	}{
		"":                         {"", true},
		"mirror.ng":                {"https://mirror.ng", true},
		"http://shop.example/page": {"http://shop.example/page", true},
		"localhost":                {"", false},
		"javascript:alert(1)":      {"", false},
		"two words.com":            {"", false},
	}
	for in, c := range cases {
		got, ok := cleanWebsite(in)
		if got != c.want || ok != c.ok {
			t.Errorf("cleanWebsite(%q) = %q, %v; want %q, %v", in, got, ok, c.want, c.ok)
		}
	}
}
