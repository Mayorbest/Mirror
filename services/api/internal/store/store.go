// Package store is Mirror's shop side: one store per adult, product listings,
// saved items and public product questions. Checkout and escrow come later, so
// nothing here moves money.
package store

import (
	"context"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"mirror/api/internal/auth"
	"mirror/api/internal/config"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
	"mirror/api/internal/media"
	"mirror/api/internal/notify"
)

type Handler struct {
	DB  *pgxpool.Pool
	Cfg config.Config
}

func (h *Handler) Routes(mux *http.ServeMux) {
	req := auth.Require

	mux.HandleFunc("GET /v1/stores", h.listStores)
	mux.HandleFunc("POST /v1/stores", req(h.createStore))
	mux.HandleFunc("GET /v1/stores/{slug}", h.getStore)
	mux.HandleFunc("PUT /v1/stores/{slug}", req(h.updateStore))
	mux.HandleFunc("GET /v1/stores/{slug}/products", h.storeProducts)

	mux.HandleFunc("GET /v1/products", h.browseProducts)
	mux.HandleFunc("POST /v1/products", req(h.createProduct))
	mux.HandleFunc("GET /v1/products/{id}", h.getProduct)
	mux.HandleFunc("PUT /v1/products/{id}", req(h.updateProduct))
	mux.HandleFunc("DELETE /v1/products/{id}", req(h.deleteProduct))
	mux.HandleFunc("PUT /v1/products/{id}/save", req(h.saveProduct))
	mux.HandleFunc("DELETE /v1/products/{id}/save", req(h.unsaveProduct))
	mux.HandleFunc("GET /v1/me/saved-products", req(h.savedProducts))

	mux.HandleFunc("GET /v1/products/{id}/comments", h.listComments)
	mux.HandleFunc("POST /v1/products/{id}/comments", req(h.createComment))
	mux.HandleFunc("DELETE /v1/product-comments/{id}", req(h.deleteComment))

	mux.HandleFunc("GET /v1/admin/stores", auth.RequireAdmin(h.adminStores))
	mux.HandleFunc("POST /v1/admin/stores/{slug}/status", auth.RequireAdmin(h.adminSetStatus))
}

// ---------------------------------------------------------------- stores

type Owner struct {
	Username    string  `json:"username"`
	DisplayName *string `json:"displayName"`
	AvatarURL   *string `json:"avatarUrl"`
}

type Store struct {
	ID           string    `json:"id"`
	Slug         string    `json:"slug"`
	Name         string    `json:"name"`
	Bio          *string   `json:"bio"`
	LogoURL      *string   `json:"logoUrl"`
	BannerURL    *string   `json:"bannerUrl"`
	Location     *string   `json:"location"`
	DeliveryNote *string   `json:"deliveryNote"`
	ReturnsNote  *string   `json:"returnsNote"`
	Status       string    `json:"status"`
	ProductCount int       `json:"productCount"`
	Owner        Owner     `json:"owner"`
	IsMine       bool      `json:"isMine"`
	CreatedAt    time.Time `json:"createdAt"`
}

// $1 viewer id (may be NULL), $2 viewer is admin.
// Paused and suspended stores are seen only by their owner and admins.
const storeSelect = `
SELECT s.id::text, s.slug::text, s.name, s.bio, s.logo_url, s.banner_url, s.location, s.delivery_note,
       s.returns_note, s.status, s.product_count, s.created_at,
       pr.username::text, pr.display_name, pr.avatar_url, COALESCE(s.owner_id = $1::uuid, false)
FROM stores s
JOIN users u     ON u.id = s.owner_id AND u.status = 'active'
JOIN profiles pr ON pr.user_id = s.owner_id
WHERE (s.status = 'active' OR s.owner_id = $1::uuid OR $2::boolean)
  AND NOT EXISTS (SELECT 1 FROM blocks b
                  WHERE (b.blocker_id = $1::uuid AND b.blocked_id = s.owner_id)
                     OR (b.blocker_id = s.owner_id AND b.blocked_id = $1::uuid))`

func scanStore(row interface{ Scan(...any) error }) (Store, error) {
	var s Store
	err := row.Scan(&s.ID, &s.Slug, &s.Name, &s.Bio, &s.LogoURL, &s.BannerURL, &s.Location, &s.DeliveryNote,
		&s.ReturnsNote, &s.Status, &s.ProductCount, &s.CreatedAt,
		&s.Owner.Username, &s.Owner.DisplayName, &s.Owner.AvatarURL, &s.IsMine)
	return s, err
}

func isAdmin(v *auth.Viewer) bool { return v != nil && v.IsAdmin() }

func (h *Handler) findStore(ctx context.Context, v *auth.Viewer, slug string) (*Store, error) {
	s, err := scanStore(h.DB.QueryRow(ctx, storeSelect+` AND s.slug = $3`, auth.ID(v), isAdmin(v), strings.ToLower(slug)))
	if database.IsNoRows(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &s, nil
}

// listStores: open stores, newest first. ?q= searches names; ?cursor= is an offset.
func (h *Handler) listStores(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	offset := pageOffset(r)
	rows, err := h.DB.Query(ctx, storeSelect+`
		  AND s.status = 'active' AND s.product_count > 0
		  AND ($3 = '' OR s.name ILIKE '%' || $3 || '%' OR s.slug ILIKE '%' || $3 || '%')
		ORDER BY s.created_at DESC, s.id DESC LIMIT $4 OFFSET $5`,
		auth.ID(v), isAdmin(v), likeSafe(q), pageSize+1, offset)
	if err != nil {
		internalError(w)
		return
	}
	defer rows.Close()
	list := []Store{}
	for rows.Next() {
		s, err := scanStore(rows)
		if err != nil {
			internalError(w)
			return
		}
		list = append(list, s)
	}
	if rows.Err() != nil {
		internalError(w)
		return
	}
	writePage(w, list, offset)
}

func (h *Handler) getStore(w http.ResponseWriter, r *http.Request) {
	s, err := h.findStore(r.Context(), auth.ViewerFrom(r.Context()), r.PathValue("slug"))
	if err != nil {
		internalError(w)
		return
	}
	if s == nil {
		notFound(w, "Store")
		return
	}
	httpx.JSON(w, http.StatusOK, s)
}

type StoreInput struct {
	Name         string  `json:"name"`
	Slug         string  `json:"slug"`
	Bio          *string `json:"bio"`
	LogoURL      *string `json:"logoUrl"`
	BannerURL    *string `json:"bannerUrl"`
	Location     *string `json:"location"`
	DeliveryNote *string `json:"deliveryNote"`
	ReturnsNote  *string `json:"returnsNote"`
	// Status is only read on update: "active" (open) or "paused" (hidden while away).
	Status string `json:"status"`
}

var (
	slugRe  = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$`)
	nonSlug = regexp.MustCompile(`[^a-z0-9]+`)
)

func slugify(s string) string {
	s = strings.Trim(nonSlug.ReplaceAllString(strings.ToLower(s), "-"), "-")
	if len(s) > 40 {
		s = strings.Trim(s[:40], "-")
	}
	return s
}

// optText trims an optional text field; empty becomes NULL. ok is false when it is too long.
func optText(p *string, max int) (*string, bool) {
	if p == nil {
		return nil, true
	}
	t := strings.TrimSpace(*p)
	if t == "" {
		return nil, true
	}
	if len([]rune(t)) > max {
		return nil, false
	}
	return &t, true
}

// clean checks a store form. It returns a message for the person when something is wrong.
func (h *Handler) cleanStore(in *StoreInput) string {
	in.Name = strings.TrimSpace(in.Name)
	if n := len([]rune(in.Name)); n < 2 || n > 60 {
		return "Store names are 2 to 60 characters."
	}
	in.Slug = strings.ToLower(strings.TrimSpace(in.Slug))
	if in.Slug == "" {
		in.Slug = slugify(in.Name)
	}
	if !slugRe.MatchString(in.Slug) || strings.Contains(in.Slug, "--") {
		return "Store links are 3 to 40 letters, numbers and dashes, like ada-couture."
	}
	var ok bool
	limits := []struct {
		p   **string
		max int
		msg string
	}{
		{&in.Bio, 500, "The store description is up to 500 characters."},
		{&in.Location, 60, "Location is up to 60 characters."},
		{&in.DeliveryNote, 300, "Delivery details are up to 300 characters."},
		{&in.ReturnsNote, 300, "Returns details are up to 300 characters."},
	}
	for _, l := range limits {
		if *l.p, ok = optText(*l.p, l.max); !ok {
			return l.msg
		}
	}
	for _, p := range []**string{&in.LogoURL, &in.BannerURL} {
		*p, _ = optText(*p, 1000)
		if *p != nil && !media.Allowed(h.Cfg.MediaPrefixes(), **p) {
			return "Upload the photo again."
		}
	}
	return ""
}

func (h *Handler) createStore(w http.ResponseWriter, r *http.Request) {
	var in StoreInput
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	if !v.IsAdult() {
		httpx.Error(w, http.StatusForbidden, "adults_only",
			"Stores are for adults for now. Selling with a guardian is coming for ages 15 to 17.")
		return
	}
	if msg := h.cleanStore(&in); msg != "" {
		httpx.Error(w, http.StatusBadRequest, "invalid_store", msg)
		return
	}
	_, err := h.DB.Exec(ctx, `
		INSERT INTO stores (owner_id, slug, name, bio, logo_url, banner_url, location, delivery_note, returns_note)
		VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9)`,
		v.ID, in.Slug, in.Name, in.Bio, in.LogoURL, in.BannerURL, in.Location, in.DeliveryNote, in.ReturnsNote)
	switch database.UniqueViolation(err) {
	case "":
	case "stores_owner_id_key":
		httpx.Error(w, http.StatusConflict, "has_store", "You already have a store.")
		return
	default:
		httpx.Error(w, http.StatusConflict, "slug_taken", "That store link is taken. Try another.")
		return
	}
	if err != nil {
		internalError(w)
		return
	}
	s, err := h.findStore(ctx, v, in.Slug)
	if err != nil || s == nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, s)
}

func (h *Handler) updateStore(w http.ResponseWriter, r *http.Request) {
	var in StoreInput
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	s, err := h.findStore(ctx, v, r.PathValue("slug"))
	if err != nil {
		internalError(w)
		return
	}
	if s == nil || !s.IsMine {
		notFound(w, "Store")
		return
	}
	if msg := h.cleanStore(&in); msg != "" {
		httpx.Error(w, http.StatusBadRequest, "invalid_store", msg)
		return
	}
	status := s.Status
	switch {
	case s.Status == "suspended":
		// only an admin can lift a suspension
	case in.Status == "active" || in.Status == "paused":
		status = in.Status
	case in.Status != "":
		httpx.Error(w, http.StatusBadRequest, "bad_status", "A store is either open or paused.")
		return
	}
	_, err = h.DB.Exec(ctx, `
		UPDATE stores SET slug = $2, name = $3, bio = $4, logo_url = $5, banner_url = $6, location = $7,
		       delivery_note = $8, returns_note = $9, status = $10, updated_at = now()
		WHERE id = $1::uuid`,
		s.ID, in.Slug, in.Name, in.Bio, in.LogoURL, in.BannerURL, in.Location, in.DeliveryNote, in.ReturnsNote, status)
	if database.UniqueViolation(err) != "" {
		httpx.Error(w, http.StatusConflict, "slug_taken", "That store link is taken. Try another.")
		return
	}
	if err != nil {
		internalError(w)
		return
	}
	s, err = h.findStore(ctx, v, in.Slug)
	if err != nil || s == nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusOK, s)
}

// ---------------------------------------------------------------- admin

type AdminStore struct {
	Slug         string    `json:"slug"`
	Name         string    `json:"name"`
	Owner        string    `json:"owner"`
	Status       string    `json:"status"`
	ProductCount int       `json:"productCount"`
	CreatedAt    time.Time `json:"createdAt"`
}

func (h *Handler) adminStores(w http.ResponseWriter, r *http.Request) {
	rows, err := h.DB.Query(r.Context(), `
		SELECT s.slug::text, s.name, pr.username::text, s.status, s.product_count, s.created_at
		FROM stores s JOIN profiles pr ON pr.user_id = s.owner_id
		WHERE ($1 = '' OR s.name ILIKE '%' || $1 || '%' OR pr.username ILIKE '%' || $1 || '%')
		ORDER BY s.created_at DESC LIMIT 200`, likeSafe(strings.TrimSpace(r.URL.Query().Get("q"))))
	if err != nil {
		internalError(w)
		return
	}
	defer rows.Close()
	list := []AdminStore{}
	for rows.Next() {
		var s AdminStore
		if err := rows.Scan(&s.Slug, &s.Name, &s.Owner, &s.Status, &s.ProductCount, &s.CreatedAt); err != nil {
			internalError(w)
			return
		}
		list = append(list, s)
	}
	httpx.JSON(w, http.StatusOK, list)
}

// adminSetStatus suspends a store (hidden from everyone but its owner) or reopens it.
func (h *Handler) adminSetStatus(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Status string `json:"status"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	if in.Status != "active" && in.Status != "suspended" {
		httpx.Error(w, http.StatusBadRequest, "bad_status", "Choose active or suspended.")
		return
	}
	ctx := r.Context()
	var owner, name string
	err := h.DB.QueryRow(ctx, `UPDATE stores SET status = $2, updated_at = now() WHERE slug = $1
		RETURNING owner_id::text, name`, strings.ToLower(r.PathValue("slug")), in.Status).Scan(&owner, &name)
	if database.IsNoRows(err) {
		notFound(w, "Store")
		return
	}
	if err != nil {
		internalError(w)
		return
	}
	msg := "Your store " + name + " was suspended for breaking the rules. Contact Mirror support to appeal."
	if in.Status == "active" {
		msg = "Your store " + name + " is open again."
	}
	notify.Send(ctx, h.DB, owner, "", "", "system", msg)
	w.WriteHeader(http.StatusNoContent)
}

// ---------------------------------------------------------------- helpers

const pageSize = 24

type page[T any] struct {
	Items      []T     `json:"items"`
	NextCursor *string `json:"nextCursor"`
}

// pageOffset reads ?cursor=, which for shop lists is a plain offset.
func pageOffset(r *http.Request) int {
	n, err := strconv.Atoi(r.URL.Query().Get("cursor"))
	if err != nil || n < 0 {
		return 0
	}
	return min(n, 5000)
}

// writePage sends items (fetched with one extra) and the next offset when there is more.
func writePage[T any](w http.ResponseWriter, items []T, offset int) {
	p := page[T]{Items: items}
	if len(items) > pageSize {
		p.Items = items[:pageSize]
		next := strconv.Itoa(offset + pageSize)
		p.NextCursor = &next
	}
	httpx.JSON(w, http.StatusOK, p)
}

// likeSafe escapes % and _ so search text matches literally.
func likeSafe(s string) string {
	if len([]rune(s)) > 60 {
		s = string([]rune(s)[:60])
	}
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

var uuidRe = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func pathID(w http.ResponseWriter, r *http.Request) (string, bool) {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		httpx.Error(w, http.StatusNotFound, "not_found", "Not found.")
		return "", false
	}
	return id, true
}

func internalError(w http.ResponseWriter) {
	httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
}

func notFound(w http.ResponseWriter, what string) {
	httpx.Error(w, http.StatusNotFound, "not_found", what+" not found.")
}
