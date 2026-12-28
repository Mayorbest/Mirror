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
	mux.HandleFunc("GET /v1/products/{id}/reviews", h.listReviews)
	mux.HandleFunc("PUT /v1/products/{id}/reviews/me", req(h.saveReview))
	mux.HandleFunc("DELETE /v1/products/{id}/reviews/me", req(h.deleteMyReview))
	mux.HandleFunc("PUT /v1/product-reviews/{id}/reply", req(h.replyToReview))
	mux.HandleFunc("DELETE /v1/product-reviews/{id}", auth.RequireAdmin(h.adminDeleteReview))

	mux.HandleFunc("GET /v1/admin/stores", auth.RequireAdmin(h.adminStores))
	mux.HandleFunc("POST /v1/admin/stores/{slug}/status", auth.RequireAdmin(h.adminSetStatus))
}

// ---------------------------------------------------------------- stores

type Owner struct {
	Username    string  `json:"username"`
	DisplayName *string `json:"displayName"`
	AvatarURL   *string `json:"avatarUrl"`
	Verified    *string `json:"verified"`
}

type Store struct {
	ID           string    `json:"id"`
	Slug         string    `json:"slug"`
	Name         string    `json:"name"`
	Bio          *string   `json:"bio"`
	LogoURL      *string   `json:"logoUrl"`
	BannerURL    *string   `json:"bannerUrl"`
	Rating       Rating    `json:"rating"`
	Location     *string   `json:"location"`
	DeliveryNote *string   `json:"deliveryNote"`
	ReturnsNote  *string   `json:"returnsNote"`
	Status       string    `json:"status"`
	ProductCount int       `json:"productCount"`
	Owner        Owner     `json:"owner"`
	IsMine       bool      `json:"isMine"`
	CreatedAt    time.Time `json:"createdAt"`

	// Delivery, shown at checkout.
	DeliveryMode    string  `json:"deliveryMode"` // free | fee
	FeeLagosKobo    int64   `json:"feeLagosKobo"`
	FeeOtherKobo    int64   `json:"feeOtherKobo"`
	PickupAvailable bool    `json:"pickupAvailable"`
	PickupNote      *string `json:"pickupNote"`

	// Only for the owner.
	Payout        *PayoutAccount `json:"payout,omitempty"`
	FeeBps        *int           `json:"feeBps,omitempty"` // Mirror's cut now (500 for founding sellers)
	FoundingUntil *time.Time     `json:"foundingUntil,omitempty"`
}

type PayoutAccount struct {
	BankName    *string `json:"bankName"`
	AccountName string  `json:"accountName"`
	Last4       string  `json:"last4"`
}

// $1 viewer id (may be NULL), $2 viewer is admin.
// Paused and suspended stores are seen only by their owner and admins.
const storeSelect = `
SELECT s.id::text, s.slug::text, s.name, s.bio, s.logo_url, s.banner_url, s.location, s.delivery_note,
       s.returns_note, s.status, s.product_count, s.created_at,
       pr.username::text, pr.display_name, pr.avatar_url, pr.verified, COALESCE(s.owner_id = $1::uuid, false),
       s.delivery_mode, s.fee_lagos_kobo, s.fee_other_kobo, s.pickup_available, s.pickup_note,
       s.payout_bank_name, s.payout_account_name, s.payout_account_number, s.fee_bps, s.founding_until,
       s.rating_sum, s.rating_count
FROM stores s
JOIN users u     ON u.id = s.owner_id AND u.status = 'active'
JOIN profiles pr ON pr.user_id = s.owner_id
WHERE (s.status = 'active' OR s.owner_id = $1::uuid OR $2::boolean)
  AND NOT EXISTS (SELECT 1 FROM blocks b
                  WHERE (b.blocker_id = $1::uuid AND b.blocked_id = s.owner_id)
                     OR (b.blocker_id = s.owner_id AND b.blocked_id = $1::uuid))`

func scanStore(row interface{ Scan(...any) error }) (Store, error) {
	var s Store
	var bank, acctName, acct *string
	var bps int
	var founding *time.Time
	err := row.Scan(&s.ID, &s.Slug, &s.Name, &s.Bio, &s.LogoURL, &s.BannerURL, &s.Location, &s.DeliveryNote,
		&s.ReturnsNote, &s.Status, &s.ProductCount, &s.CreatedAt,
		&s.Owner.Username, &s.Owner.DisplayName, &s.Owner.AvatarURL, &s.Owner.Verified, &s.IsMine,
		&s.DeliveryMode, &s.FeeLagosKobo, &s.FeeOtherKobo, &s.PickupAvailable, &s.PickupNote,
		&bank, &acctName, &acct, &bps, &founding, &s.Rating.sum, &s.Rating.Count)
	s.Rating.fill()
	if s.IsMine {
		if acct != nil && acctName != nil {
			s.Payout = &PayoutAccount{BankName: bank, AccountName: *acctName, Last4: (*acct)[len(*acct)-4:]}
		}
		if founding != nil && time.Now().Before(*founding) && bps > 500 {
			bps = 500
		} else {
			founding = nil
		}
		s.FeeBps, s.FoundingUntil = &bps, founding
	}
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

	DeliveryMode    string  `json:"deliveryMode"` // free (delivery included in prices) | fee
	FeeLagosKobo    int64   `json:"feeLagosKobo"`
	FeeOtherKobo    int64   `json:"feeOtherKobo"`
	PickupAvailable bool    `json:"pickupAvailable"`
	PickupNote      *string `json:"pickupNote"`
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
	if in.DeliveryMode == "" {
		in.DeliveryMode = "fee"
	}
	if in.DeliveryMode != "free" && in.DeliveryMode != "fee" {
		return "Choose free delivery or a delivery fee."
	}
	if in.DeliveryMode == "fee" {
		for _, f := range []int64{in.FeeLagosKobo, in.FeeOtherKobo} {
			if f < 0 || f > 10_000_000 || f%100 != 0 {
				return "Delivery fees are whole naira, up to ₦100,000."
			}
		}
	} else {
		in.FeeLagosKobo, in.FeeOtherKobo = 0, 0
	}
	if in.PickupNote, ok = optText(in.PickupNote, 200); !ok {
		return "Pick-up details are up to 200 characters."
	}
	if !in.PickupAvailable {
		in.PickupNote = nil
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
		INSERT INTO stores (owner_id, slug, name, bio, logo_url, banner_url, location, delivery_note, returns_note,
		                    delivery_mode, fee_lagos_kobo, fee_other_kobo, pickup_available, pickup_note)
		VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
		v.ID, in.Slug, in.Name, in.Bio, in.LogoURL, in.BannerURL, in.Location, in.DeliveryNote, in.ReturnsNote,
		in.DeliveryMode, in.FeeLagosKobo, in.FeeOtherKobo, in.PickupAvailable, in.PickupNote)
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
		       delivery_note = $8, returns_note = $9, status = $10, delivery_mode = $11, fee_lagos_kobo = $12,
		       fee_other_kobo = $13, pickup_available = $14, pickup_note = $15, updated_at = now()
		WHERE id = $1::uuid`,
		s.ID, in.Slug, in.Name, in.Bio, in.LogoURL, in.BannerURL, in.Location, in.DeliveryNote, in.ReturnsNote, status,
		in.DeliveryMode, in.FeeLagosKobo, in.FeeOtherKobo, in.PickupAvailable, in.PickupNote)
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
	// FoundingUntil is set while the store has the founding seller rate.
	FoundingUntil *time.Time `json:"foundingUntil"`
}

func (h *Handler) adminStores(w http.ResponseWriter, r *http.Request) {
	rows, err := h.DB.Query(r.Context(), `
		SELECT s.slug::text, s.name, pr.username::text, s.status, s.product_count, s.created_at,
		       CASE WHEN s.founding_until > now() THEN s.founding_until END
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
		if err := rows.Scan(&s.Slug, &s.Name, &s.Owner, &s.Status, &s.ProductCount, &s.CreatedAt, &s.FoundingUntil); err != nil {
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

// Search finds open stores (with at least one product) by name, handle or location,
// for the app's search page. Names starting with the words come first, then busier stores.
func (h *Handler) Search(ctx context.Context, v *auth.Viewer, q string, n int) ([]any, error) {
	rows, err := h.DB.Query(ctx, storeSelect+`
		  AND s.status = 'active' AND s.product_count > 0
		  AND (s.name ILIKE '%' || $3 || '%' OR s.slug::text ILIKE '%' || $3 || '%' OR s.location ILIKE '%' || $3 || '%')
		ORDER BY (s.name ILIKE $3 || '%') DESC, s.product_count DESC, s.name LIMIT $4`,
		auth.ID(v), false, likeSafe(q), n)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []any{}
	for rows.Next() {
		s, err := scanStore(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}
