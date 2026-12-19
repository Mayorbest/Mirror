package auth

import (
	"strings"
	"testing"
	"time"
)

func TestPasswordHashing(t *testing.T) {
	h, err := HashPassword("correct horse")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(h, "pbkdf2_sha256$600000$") {
		t.Fatalf("unexpected format %q", h)
	}
	if !CheckPassword("correct horse", h) {
		t.Fatal("right password should match")
	}
	if CheckPassword("wrong horse", h) || CheckPassword("correct horse", "garbage") {
		t.Fatal("wrong password or bad hash must not match")
	}
}

func TestJWT(t *testing.T) {
	tok, err := SignJWT(Claims{Subject: "u1", Type: "access"}, "secret", time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	c, err := ParseJWT(tok, "secret", "access")
	if err != nil || c.Subject != "u1" {
		t.Fatalf("parse failed: %+v %v", c, err)
	}
	if _, err := ParseJWT(tok, "other-secret", "access"); err != ErrBadToken {
		t.Fatal("wrong secret must fail")
	}
	if _, err := ParseJWT(tok, "secret", "google_signup"); err != ErrBadToken {
		t.Fatal("wrong token type must fail")
	}
	expired, _ := SignJWT(Claims{Subject: "u1", Type: "access"}, "secret", -time.Second)
	if _, err := ParseJWT(expired, "secret", "access"); err != ErrExpiredToken {
		t.Fatal("expired token must fail")
	}
	parts := strings.Split(tok, ".")
	tampered := parts[0] + "." + parts[1] + "x." + parts[2]
	if _, err := ParseJWT(tampered, "secret", "access"); err == nil {
		t.Fatal("tampered token must fail")
	}
}

func TestAgeOn(t *testing.T) {
	d := func(s string) time.Time { v, _ := time.Parse("2006-01-02", s); return v }
	cases := []struct {
		dob, now string
		want     int
	}{
		{"2010-06-15", "2023-06-14", 12},
		{"2010-06-15", "2023-06-15", 13},
		{"2009-01-01", "2027-01-01", 18},
		{"2009-01-02", "2027-01-01", 17},
		{"2008-02-29", "2026-02-28", 17},
		{"2008-02-29", "2026-03-01", 18},
	}
	for _, c := range cases {
		if got := AgeOn(d(c.dob), d(c.now)); got != c.want {
			t.Errorf("AgeOn(%s, %s) = %d, want %d", c.dob, c.now, got, c.want)
		}
	}
}

func TestTokens(t *testing.T) {
	raw, hash, err := NewToken()
	if err != nil || len(raw) < 40 {
		t.Fatal("token too short or error")
	}
	if string(HashToken(raw)) != string(hash) {
		t.Fatal("hash must be stable")
	}
}
