package config

import "testing"

func TestLoadRequiresDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	if _, err := Load(); err == nil {
		t.Fatal("expected an error when DATABASE_URL is empty")
	}
}

func TestLoadRejectsWeakSecretInProduction(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("APP_ENV", "production")
	t.Setenv("WEB_ORIGIN", "https://mirror.app")
	t.Setenv("API_PUBLIC_URL", "https://api.mirror.app")
	t.Setenv("JWT_SECRET", "change-me")
	if _, err := Load(); err == nil {
		t.Fatal("expected an error for a weak secret in production")
	}
}

func TestLoadDefaults(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("APP_ENV", "")
	t.Setenv("API_PORT", "")
	t.Setenv("WEB_ORIGIN", "http://localhost:3000/")
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != "8080" || c.Env != "development" || c.WebOrigin != "http://localhost:3000" {
		t.Fatalf("unexpected defaults: %+v", c)
	}
	if c.SecureCookies() || c.GoogleEnabled() {
		t.Fatal("local defaults should not use secure cookies or Google")
	}
}

func TestBlobMediaPrefix(t *testing.T) {
	cases := map[string]string{
		"vercel_blob_rw_Ab12Cd34Ef56Gh78_SecretPart123": "https://ab12cd34ef56gh78.public.blob.vercel-storage.com/media/",
		"":                       "",
		"something_else":         "",
		"vercel_blob_rw__secret": "",
	}
	for token, want := range cases {
		if got := BlobMediaPrefix(token); got != want {
			t.Errorf("BlobMediaPrefix(%q) = %q, want %q", token, got, want)
		}
	}
}
