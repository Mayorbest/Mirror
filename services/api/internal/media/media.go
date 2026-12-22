// Package media stores uploaded images and serves them back.
//
// For the MVP images live on the API server's disk (MEDIA_DIR). Before running more
// than one server, swap Store for S3 or Cloudinary: only this file changes.
package media

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"mirror/api/internal/httpx"
)

const maxUpload = 8 << 20 // 8 MB

var allowed = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/gif":  ".gif",
	"image/webp": ".webp",
}

type Handler struct {
	Dir       string // folder on disk
	PublicURL string // the API's public URL, e.g. http://localhost:8080
	limiter   *httpx.RateLimiter
}

func New(dir, publicURL string) (*Handler, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	return &Handler{Dir: dir, PublicURL: publicURL, limiter: httpx.NewRateLimiter(30, time.Minute)}, nil
}

// Routes: uploads need a signed-in user, so the caller wraps Upload with auth.Require.
func (h *Handler) Routes(mux *http.ServeMux, requireUser func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("POST /v1/media", requireUser(h.limiter.Limit(h.upload)))
	mux.Handle("GET /media/", http.StripPrefix("/media/", h.serve()))
}

// safeName: our uploads are named <random hex>.<ext>; anything else isn't ours.
var safeName = regexp.MustCompile(`^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$`)

// IsOurs reports whether u is an image this API stored.
func IsOurs(publicURL, u string) bool { return Allowed([]string{publicURL + "/media/"}, u) }

// Allowed reports whether u is a single image file directly under one of the prefixes
// (this API's /media/ folder or the cloud storage folder).
func Allowed(prefixes []string, u string) bool {
	for _, p := range prefixes {
		// The address part is compared without caring about capital letters.
		if len(u) <= len(p) || !strings.EqualFold(u[:len(p)], p) {
			continue
		}
		name := u[len(p):]
		if safeName.MatchString(name) && filepath.Ext(name) != "" {
			return true
		}
	}
	return false
}

func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload+1<<20)
	file, _, err := r.FormFile("file")
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "no_file", "Attach one image under 8 MB as the 'file' field.")
		return
	}
	defer file.Close()

	head := make([]byte, 512)
	n, _ := io.ReadFull(file, head)
	ext, ok := allowed[http.DetectContentType(head[:n])]
	if !ok {
		httpx.Error(w, http.StatusBadRequest, "bad_type", "Only JPEG, PNG, GIF and WebP images are allowed.")
		return
	}
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	name := hex.EncodeToString(b) + ext

	out, err := os.OpenFile(filepath.Join(h.Dir, name), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Could not save the image.")
		return
	}
	written, err := io.Copy(out, io.MultiReader(bytes.NewReader(head[:n]), io.LimitReader(file, maxUpload)))
	closeErr := out.Close()
	if err != nil || closeErr != nil || written > maxUpload {
		_ = os.Remove(filepath.Join(h.Dir, name))
		var tooBig *http.MaxBytesError
		if written > maxUpload || errors.As(err, &tooBig) {
			httpx.Error(w, http.StatusBadRequest, "too_big", "Images must be under 8 MB.")
			return
		}
		slog.Error("save upload", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "internal", "Could not save the image.")
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]string{"url": h.PublicURL + "/media/" + name})
}

// serve sends stored files only: no folder listings, no guessing other file types.
func (h *Handler) serve() http.Handler {
	fs := http.FileServer(http.Dir(h.Dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "" || strings.HasSuffix(r.URL.Path, "/") || strings.Contains(r.URL.Path, "..") {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		fs.ServeHTTP(w, r)
	})
}
