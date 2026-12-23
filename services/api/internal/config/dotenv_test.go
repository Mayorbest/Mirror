package config

import "testing"

func TestParseLine(t *testing.T) {
	cases := map[string][2]string{
		`DATABASE_URL=postgres://a:b@h/db?sslmode=require`: {"DATABASE_URL", "postgres://a:b@h/db?sslmode=require"},
		`export JWT_SECRET="abc def"`:                      {"JWT_SECRET", "abc def"},
		`EMAIL_FROM=Mirror <no-reply@mirror.app>`:          {"EMAIL_FROM", "Mirror <no-reply@mirror.app>"},
		`API_PORT=8080   # local`:                          {"API_PORT", "8080"},
		`SMTP_URL=`:                                        {"SMTP_URL", ""},
	}
	for in, want := range cases {
		k, v, ok := parseLine(in)
		if !ok || k != want[0] || v != want[1] {
			t.Errorf("%q → %q %q %v", in, k, v, ok)
		}
	}
	for _, in := range []string{"", "# comment", "novalue"} {
		if _, _, ok := parseLine(in); ok {
			t.Errorf("%q should be skipped", in)
		}
	}
}
