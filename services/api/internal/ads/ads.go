// Package ads serves fashion, beauty, lifestyle and travel ads in feeds, and lets
// admins create and edit them. See docs/ADS.md for how the team runs ads.
package ads

import (
	"context"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"mirror/api/internal/auth"
	"mirror/api/internal/httpx"
	"mirror/api/internal/media"
)

type Handler struct {
	DB            *pgxpool.Pool
	MediaPrefixes []string // where ad images may come from
}

func (h *Handler) Routes(mux *http.ServeMux) {
	mux.HandleFunc("POST /v1/ads/{id}/impression", h.impression)
	mux.HandleFunc("GET /v1/ads/{id}/click", h.click)
	mux.HandleFunc("GET /v1/admin/ads", auth.RequireAdmin(h.list))
	mux.HandleFunc("POST /v1/admin/ads", auth.RequireAdmin(h.create))
	mux.HandleFunc("PUT /v1/admin/ads/{id}", auth.RequireAdmin(h.update))
}

// Sponsored is what a feed shows. The link stays on the server; clicks go through /click.
type Sponsored struct {
	ID         string  `json:"id"`
	Advertiser string  `json:"advertiser"`
	Title      string  `json:"title"`
	Body       *string `json:"body"`
	ImageURL   string  `json:"imageUrl"`
	Category   string  `json:"category"`
}

// Pick returns up to n running ads at random. Teens and signed-out visitors only get
// ads marked for everyone. No ad is targeted on personal data.
func (h *Handler) Pick(ctx context.Context, adult bool, n int) []any {
	if n <= 0 {
		return nil
	}
	rows, err := h.DB.Query(ctx, `
		SELECT id::text, advertiser, title, body, image_url, category FROM ads
		WHERE active AND now() >= starts_at AND now() < ends_at AND (audience = 'all' OR $1)
		ORDER BY random() LIMIT $2`, adult, n)
	if err != nil {
		slog.Error("pick ads", "err", err)
		return nil
	}
	defer rows.Close()
	var out []any
	for rows.Next() {
		var a Sponsored
		if rows.Scan(&a.ID, &a.Advertiser, &a.Title, &a.Body, &a.ImageURL, &a.Category) == nil {
			out = append(out, a)
		}
	}
	return out
}

var uuidRe = regexp.MustCompile(`^[0-9a-fA-F-]{36}$`)

func (h *Handler) impression(w http.ResponseWriter, r *http.Request) {
	if id := r.PathValue("id"); uuidRe.MatchString(id) {
		_, _ = h.DB.Exec(r.Context(), `UPDATE ads SET impressions = impressions + 1 WHERE id = $1::uuid`, id)
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) click(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var link string
	if !uuidRe.MatchString(id) || h.DB.QueryRow(r.Context(),
		`UPDATE ads SET clicks = clicks + 1 WHERE id = $1::uuid RETURNING link_url`, id).Scan(&link) != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "Ad not found.")
		return
	}
	http.Redirect(w, r, link, http.StatusFound)
}

// ---------------------------------------------------------------- admin

type Ad struct {
	ID          string    `json:"id"`
	Advertiser  string    `json:"advertiser"`
	Title       string    `json:"title"`
	Body        string    `json:"body"`
	ImageURL    string    `json:"imageUrl"`
	LinkURL     string    `json:"linkUrl"`
	Category    string    `json:"category"`
	Audience    string    `json:"audience"`
	StartsAt    time.Time `json:"startsAt"`
	EndsAt      time.Time `json:"endsAt"`
	Active      bool      `json:"active"`
	Impressions int64     `json:"impressions"`
	Clicks      int64     `json:"clicks"`
	CreatedAt   time.Time `json:"createdAt"`
}

var categories = map[string]bool{"fashion": true, "beauty": true, "hair": true, "jewellery": true, "footwear": true,
	"photography": true, "events": true, "travel": true, "lifestyle": true}

const adSelect = `SELECT id::text, advertiser, title, COALESCE(body, ''), image_url, link_url, category, audience,
       starts_at, ends_at, active, impressions, clicks, created_at FROM ads`

func scanAd(row interface{ Scan(...any) error }) (Ad, error) {
	var a Ad
	err := row.Scan(&a.ID, &a.Advertiser, &a.Title, &a.Body, &a.ImageURL, &a.LinkURL, &a.Category, &a.Audience,
		&a.StartsAt, &a.EndsAt, &a.Active, &a.Impressions, &a.Clicks, &a.CreatedAt)
	return a, err
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	rows, err := h.DB.Query(r.Context(), adSelect+` ORDER BY active DESC, ends_at DESC LIMIT 500`)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	defer rows.Close()
	list := []Ad{}
	for rows.Next() {
		a, err := scanAd(rows)
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
			return
		}
		list = append(list, a)
	}
	httpx.JSON(w, http.StatusOK, list)
}

// readInput decodes and checks an ad. It writes the error and returns false when invalid.
func (h *Handler) readInput(w http.ResponseWriter, r *http.Request) (Ad, bool) {
	var a Ad
	if !httpx.DecodeJSON(w, r, &a) {
		return a, false
	}
	a.Advertiser, a.Title, a.Body = strings.TrimSpace(a.Advertiser), strings.TrimSpace(a.Title), strings.TrimSpace(a.Body)
	u, err := url.Parse(a.LinkURL)
	fail := func(code, msg string) (Ad, bool) {
		httpx.Error(w, http.StatusBadRequest, code, msg)
		return a, false
	}
	switch {
	case a.Advertiser == "" || len([]rune(a.Advertiser)) > 80:
		return fail("bad_advertiser", "Advertiser name is required (up to 80 characters).")
	case a.Title == "" || len([]rune(a.Title)) > 90:
		return fail("bad_title", "Headline is required (up to 90 characters).")
	case len([]rune(a.Body)) > 200:
		return fail("bad_body", "Ad text is up to 200 characters.")
	case !media.Allowed(h.MediaPrefixes, a.ImageURL):
		return fail("bad_image", "Upload the ad image first.")
	case err != nil || u.Scheme != "https" || u.Host == "":
		return fail("bad_link", "The link must start with https://")
	case !categories[a.Category]:
		return fail("bad_category", "Pick a fashion, beauty, hair, jewellery, footwear, photography, events, travel or lifestyle category.")
	case a.Audience != "all" && a.Audience != "adults":
		return fail("bad_audience", "Audience must be 'all' or 'adults'.")
	case !a.EndsAt.After(a.StartsAt):
		return fail("bad_dates", "The end date must be after the start date.")
	}
	return a, true
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	a, ok := h.readInput(w, r)
	if !ok {
		return
	}
	out, err := scanAd(h.DB.QueryRow(r.Context(), `
		INSERT INTO ads (advertiser, title, body, image_url, link_url, category, audience, starts_at, ends_at, active, created_by)
		VALUES ($1, $2, NULLIF($3, ''), $4, $5, $6, $7, $8, $9, $10, $11::uuid)
		RETURNING id::text, advertiser, title, COALESCE(body, ''), image_url, link_url, category, audience,
		          starts_at, ends_at, active, impressions, clicks, created_at`,
		a.Advertiser, a.Title, a.Body, a.ImageURL, a.LinkURL, a.Category, a.Audience, a.StartsAt, a.EndsAt, a.Active,
		auth.ViewerFrom(r.Context()).ID))
	if err != nil {
		slog.Error("create ad", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	httpx.JSON(w, http.StatusCreated, out)
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		httpx.Error(w, http.StatusNotFound, "not_found", "Ad not found.")
		return
	}
	a, ok := h.readInput(w, r)
	if !ok {
		return
	}
	out, err := scanAd(h.DB.QueryRow(r.Context(), `
		UPDATE ads SET advertiser = $2, title = $3, body = NULLIF($4, ''), image_url = $5, link_url = $6,
		       category = $7, audience = $8, starts_at = $9, ends_at = $10, active = $11
		WHERE id = $1::uuid
		RETURNING id::text, advertiser, title, COALESCE(body, ''), image_url, link_url, category, audience,
		          starts_at, ends_at, active, impressions, clicks, created_at`,
		id, a.Advertiser, a.Title, a.Body, a.ImageURL, a.LinkURL, a.Category, a.Audience, a.StartsAt, a.EndsAt, a.Active))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "Ad not found.")
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}
