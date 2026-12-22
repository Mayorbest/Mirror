package media

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestIsOurs(t *testing.T) {
	base := "http://localhost:8080"
	cases := map[string]bool{
		base + "/media/abc.jpg":            true,
		base + "/media/":                   false,
		base + "/media/../etc/x.jpg":       false,
		"https://evil.example/media/a.jpg": false,
		base + "/media/noext":              false,
	}
	for u, want := range cases {
		if got := IsOurs(base, u); got != want {
			t.Errorf("IsOurs(%q) = %v, want %v", u, got, want)
		}
	}
}

func upload(t *testing.T, h *Handler, content []byte) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	fw, _ := mw.CreateFormFile("file", "x")
	fw.Write(content)
	mw.Close()
	req := httptest.NewRequest(http.MethodPost, "/v1/media", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	rec := httptest.NewRecorder()
	h.upload(rec, req)
	return rec
}

func TestUpload(t *testing.T) {
	h, err := New(t.TempDir(), "http://localhost:8080")
	if err != nil {
		t.Fatal(err)
	}
	png := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 100)...)
	rec := upload(t, h, png)
	if rec.Code != http.StatusCreated {
		t.Fatalf("png upload: %d %s", rec.Code, rec.Body)
	}
	var out map[string]string
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	if !IsOurs(h.PublicURL, out["url"]) || !strings.HasSuffix(out["url"], ".png") {
		t.Fatalf("unexpected url %q", out["url"])
	}

	// Serve it back.
	name := strings.TrimPrefix(out["url"], h.PublicURL+"/media/")
	get := httptest.NewRecorder()
	h.serve().ServeHTTP(get, httptest.NewRequest(http.MethodGet, "/"+name, nil))
	if get.Code != http.StatusOK || get.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("serve: %d", get.Code)
	}

	if rec := upload(t, h, []byte("<html><script>alert(1)</script></html>")); rec.Code != http.StatusBadRequest {
		t.Fatalf("html must be refused, got %d", rec.Code)
	}
}

func TestAllowedCloudPrefix(t *testing.T) {
	prefixes := []string{"http://localhost:8080/media/", "https://abc.public.blob.vercel-storage.com/media/"}
	cases := map[string]bool{
		"https://abc.public.blob.vercel-storage.com/media/x1.webp":   true,
		"https://abc.public.blob.vercel-storage.com/media/a/b.jpg":   false,
		"https://abc.public.blob.vercel-storage.com/media/x.jpg?v=1": false,
		"https://other.public.blob.vercel-storage.com/media/x1.webp": false,
		"http://localhost:8080/media/ok.png":                         true,
	}
	for u, want := range cases {
		if got := Allowed(prefixes, u); got != want {
			t.Errorf("Allowed(%q) = %v, want %v", u, got, want)
		}
	}
}

func TestAllowedIgnoresCaseInAddress(t *testing.T) {
	p := []string{"https://ab12.public.blob.vercel-storage.com/media/"}
	if !Allowed(p, "https://AB12.public.blob.vercel-storage.com/media/abc.jpg") {
		t.Error("capital letters in the address should still match")
	}
	if Allowed(p, "https://other.public.blob.vercel-storage.com/media/abc.jpg") {
		t.Error("another store must not match")
	}
	if Allowed(p, "https://ab12.public.blob.vercel-storage.com/media/") {
		t.Error("folder alone is not an image")
	}
}

func TestAllowedRejectsOddNames(t *testing.T) {
	p := []string{"https://ab12.public.blob.vercel-storage.com/media/"}
	for _, u := range []string{
		"https://ab12.public.blob.vercel-storage.com/media/x);color:red;.png",
		"https://ab12.public.blob.vercel-storage.com/media/a b.jpg",
		"https://ab12.public.blob.vercel-storage.com/media/.hidden.jpg",
		`https://ab12.public.blob.vercel-storage.com/media/a"b.jpg`,
	} {
		if Allowed(p, u) {
			t.Errorf("Allowed(%q) = true, want false", u)
		}
	}
	if !Allowed(p, "https://ab12.public.blob.vercel-storage.com/media/0f3a9c.webp") {
		t.Error("a normal upload name should be allowed")
	}
}
