package store

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
	"mirror/api/internal/media"
	"mirror/api/internal/notify"
)

// Categories, in the order the shop shows them.
var Categories = []string{"clothing", "shoes", "bags", "accessories", "jewellery", "beauty", "hair", "fabrics", "home", "art", "other"}

const maxProductsPerStore = 500

type StoreRef struct {
	Slug     string  `json:"slug"`
	Name     string  `json:"name"`
	LogoURL  *string `json:"logoUrl"`
	Location *string `json:"location"`
	Owner    string  `json:"owner"`
}

type Product struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	Description  *string   `json:"description"`
	PriceKobo    int64     `json:"priceKobo"`
	Category     string    `json:"category"`
	Sizes        []string  `json:"sizes"`
	MadeToOrder  bool      `json:"madeToOrder"`
	Stock        *int      `json:"stock"`
	DeliveryDays int       `json:"deliveryDays"`
	Images       []string  `json:"images"`
	Visible      bool      `json:"visible"`
	SaveCount    int       `json:"saveCount"`
	CommentCount int       `json:"commentCount"`
	Store        StoreRef  `json:"store"`
	IsMine       bool      `json:"isMine"`
	CanModerate  bool      `json:"canModerate"`
	SavedByMe    bool      `json:"savedByMe"`
	NotifyMe     bool      `json:"notifyMe"`
	CreatedAt    time.Time `json:"createdAt"`
	UpdatedAt    time.Time `json:"updatedAt"`
}

// $1 viewer id (may be NULL), $2 viewer is admin.
// Hidden listings and products of paused stores are seen only by the seller and admins.
const productSelect = `
SELECT p.id::text, p.title, p.description, p.price_kobo, p.category, p.sizes, p.made_to_order, p.stock,
       p.delivery_days, p.images, p.visible, p.save_count, p.comment_count, p.created_at, p.updated_at,
       s.slug::text, s.name, s.logo_url, s.location, pr.username::text,
       COALESCE(s.owner_id = $1::uuid, false), ps.user_id IS NOT NULL, COALESCE(ps.notify, false)
FROM products p
JOIN stores s    ON s.id = p.store_id
JOIN users u     ON u.id = s.owner_id AND u.status = 'active'
JOIN profiles pr ON pr.user_id = s.owner_id
LEFT JOIN product_saves ps ON ps.product_id = p.id AND ps.user_id = $1::uuid
WHERE p.deleted_at IS NULL
  AND ((p.visible AND s.status = 'active') OR s.owner_id = $1::uuid OR $2::boolean)
  AND NOT EXISTS (SELECT 1 FROM blocks b
                  WHERE (b.blocker_id = $1::uuid AND b.blocked_id = s.owner_id)
                     OR (b.blocker_id = s.owner_id AND b.blocked_id = $1::uuid))`

func scanProduct(row interface{ Scan(...any) error }, admin bool) (Product, error) {
	var p Product
	err := row.Scan(&p.ID, &p.Title, &p.Description, &p.PriceKobo, &p.Category, &p.Sizes, &p.MadeToOrder, &p.Stock,
		&p.DeliveryDays, &p.Images, &p.Visible, &p.SaveCount, &p.CommentCount, &p.CreatedAt, &p.UpdatedAt,
		&p.Store.Slug, &p.Store.Name, &p.Store.LogoURL, &p.Store.Location, &p.Store.Owner,
		&p.IsMine, &p.SavedByMe, &p.NotifyMe)
	if p.Sizes == nil {
		p.Sizes = []string{}
	}
	p.CanModerate = admin && !p.IsMine
	return p, err
}

func (h *Handler) findProduct(ctx context.Context, v *auth.Viewer, id string) (*Product, error) {
	p, err := scanProduct(h.DB.QueryRow(ctx, productSelect+` AND p.id = $3::uuid`, auth.ID(v), isAdmin(v), id), isAdmin(v))
	if database.IsNoRows(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (h *Handler) queryProducts(w http.ResponseWriter, r *http.Request, offset int, where, order string, args ...any) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	all := append([]any{auth.ID(v), isAdmin(v)}, args...)
	n := len(all)
	sql := productSelect + where + order + fmt.Sprintf(` LIMIT $%d OFFSET $%d`, n+1, n+2)
	rows, err := h.DB.Query(ctx, sql, append(all, pageSize+1, offset)...)
	if err != nil {
		slog.Error("products", "err", err)
		internalError(w)
		return
	}
	defer rows.Close()
	list := []Product{}
	for rows.Next() {
		p, err := scanProduct(rows, isAdmin(v))
		if err != nil {
			internalError(w)
			return
		}
		list = append(list, p)
	}
	if rows.Err() != nil {
		internalError(w)
		return
	}
	writePage(w, list, offset)
}

// browseProducts is the Shop: ?category=, ?q=, ?sort=new|price_low|price_high, ?cursor=.
// Only open stores and visible listings appear here, even for the seller.
func (h *Handler) browseProducts(w http.ResponseWriter, r *http.Request) {
	qs := r.URL.Query()
	cat := qs.Get("category")
	if cat != "" && !validCategory(cat) {
		httpx.Error(w, http.StatusBadRequest, "bad_category", "Unknown category.")
		return
	}
	order := map[string]string{
		"":           ` ORDER BY p.created_at DESC, p.id DESC`,
		"new":        ` ORDER BY p.created_at DESC, p.id DESC`,
		"price_low":  ` ORDER BY p.price_kobo, p.id`,
		"price_high": ` ORDER BY p.price_kobo DESC, p.id`,
	}[qs.Get("sort")]
	if order == "" {
		httpx.Error(w, http.StatusBadRequest, "bad_sort", "Unknown sort.")
		return
	}
	h.queryProducts(w, r, pageOffset(r), `
		  AND p.visible AND s.status = 'active'
		  AND ($3 = '' OR p.category = $3)
		  AND ($4 = '' OR p.title ILIKE '%' || $4 || '%' OR p.description ILIKE '%' || $4 || '%' OR s.name ILIKE '%' || $4 || '%')`,
		order, cat, likeSafe(strings.TrimSpace(qs.Get("q"))))
}

// storeProducts lists one store's products. The seller also sees hidden ones.
func (h *Handler) storeProducts(w http.ResponseWriter, r *http.Request) {
	s, err := h.findStore(r.Context(), auth.ViewerFrom(r.Context()), r.PathValue("slug"))
	if err != nil {
		internalError(w)
		return
	}
	if s == nil {
		notFound(w, "Store")
		return
	}
	h.queryProducts(w, r, pageOffset(r), ` AND s.id = $3::uuid`, ` ORDER BY p.created_at DESC, p.id DESC`, s.ID)
}

func (h *Handler) savedProducts(w http.ResponseWriter, r *http.Request) {
	h.queryProducts(w, r, pageOffset(r), ` AND ps.user_id IS NOT NULL AND p.visible AND s.status = 'active'`,
		` ORDER BY ps.created_at DESC, p.id DESC`)
}

func (h *Handler) getProduct(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	p, err := h.findProduct(r.Context(), auth.ViewerFrom(r.Context()), id)
	if err != nil {
		internalError(w)
		return
	}
	if p == nil {
		notFound(w, "Product")
		return
	}
	httpx.JSON(w, http.StatusOK, p)
}

type ProductInput struct {
	Title        string   `json:"title"`
	Description  *string  `json:"description"`
	PriceKobo    int64    `json:"priceKobo"`
	Category     string   `json:"category"`
	Sizes        []string `json:"sizes"`
	MadeToOrder  bool     `json:"madeToOrder"`
	Stock        *int     `json:"stock"`
	DeliveryDays int      `json:"deliveryDays"`
	Images       []string `json:"images"`
	Visible      bool     `json:"visible"`
}

func validCategory(c string) bool {
	for _, x := range Categories {
		if x == c {
			return true
		}
	}
	return false
}

// cleanProduct checks a listing. It returns a message for the seller when something is wrong.
func cleanProduct(in *ProductInput, prefixes []string) string {
	in.Title = strings.Join(strings.Fields(in.Title), " ")
	if n := len([]rune(in.Title)); n < 2 || n > 100 {
		return "Product names are 2 to 100 characters."
	}
	var ok bool
	if in.Description, ok = optText(in.Description, 3000); !ok {
		return "The description is up to 3,000 characters."
	}
	if in.PriceKobo < 10_000 || in.PriceKobo > 100_000_000_000 {
		return "Prices are from ₦100."
	}
	if in.PriceKobo%100 != 0 {
		return "Prices are in whole naira."
	}
	if !validCategory(in.Category) {
		return "Pick a category."
	}
	seen := map[string]bool{}
	sizes := []string{}
	for _, s := range in.Sizes {
		s = strings.Join(strings.Fields(s), " ")
		if s == "" || seen[strings.ToLower(s)] {
			continue
		}
		if len([]rune(s)) > 20 {
			return "Each size is up to 20 characters."
		}
		seen[strings.ToLower(s)] = true
		sizes = append(sizes, s)
	}
	if len(sizes) > 20 {
		return "Up to 20 sizes."
	}
	in.Sizes = sizes
	if in.MadeToOrder {
		in.Stock = nil
	} else if in.Stock == nil || *in.Stock < 0 || *in.Stock > 100_000 {
		return "Say how many you have in stock, or mark it made to order."
	}
	if in.DeliveryDays == 0 {
		in.DeliveryDays = 3
	}
	if in.DeliveryDays < 1 || in.DeliveryDays > 60 {
		return "Delivery time is 1 to 60 days."
	}
	imgs := []string{}
	seenImg := map[string]bool{}
	for _, u := range in.Images {
		if seenImg[u] {
			continue
		}
		if !media.Allowed(prefixes, u) {
			return "Upload the photos again."
		}
		seenImg[u] = true
		imgs = append(imgs, u)
	}
	if len(imgs) < 1 || len(imgs) > 8 {
		return "Add 1 to 8 photos."
	}
	in.Images = imgs
	return ""
}

func (h *Handler) createProduct(w http.ResponseWriter, r *http.Request) {
	var in ProductInput
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	var storeID, status string
	var count int
	err := h.DB.QueryRow(ctx, `
		SELECT s.id::text, s.status,
		       (SELECT count(*) FROM products p WHERE p.store_id = s.id AND p.deleted_at IS NULL)::int
		FROM stores s WHERE s.owner_id = $1::uuid`, v.ID).Scan(&storeID, &status, &count)
	if database.IsNoRows(err) {
		httpx.Error(w, http.StatusForbidden, "no_store", "Open a store first.")
		return
	}
	if err != nil {
		internalError(w)
		return
	}
	switch {
	case status == "suspended":
		httpx.Error(w, http.StatusForbidden, "store_suspended", "Your store is suspended, so you can't add products.")
		return
	case count >= maxProductsPerStore:
		httpx.Error(w, http.StatusForbidden, "too_many", fmt.Sprintf("A store can list up to %d products.", maxProductsPerStore))
		return
	}
	if msg := cleanProduct(&in, h.Cfg.MediaPrefixes()); msg != "" {
		httpx.Error(w, http.StatusBadRequest, "invalid_product", msg)
		return
	}
	var id string
	err = h.DB.QueryRow(ctx, `
		INSERT INTO products (store_id, title, description, price_kobo, category, sizes, made_to_order, stock,
		                      delivery_days, images, visible)
		VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id::text`,
		storeID, in.Title, in.Description, in.PriceKobo, in.Category, in.Sizes, in.MadeToOrder, in.Stock,
		in.DeliveryDays, in.Images, in.Visible).Scan(&id)
	if err != nil {
		slog.Error("create product", "err", err)
		internalError(w)
		return
	}
	p, err := h.findProduct(ctx, v, id)
	if err != nil || p == nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, p)
}

func (h *Handler) updateProduct(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in ProductInput
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	p, err := h.findProduct(ctx, v, id)
	if err != nil {
		internalError(w)
		return
	}
	if p == nil || !p.IsMine {
		notFound(w, "Product")
		return
	}
	if msg := cleanProduct(&in, h.Cfg.MediaPrefixes()); msg != "" {
		httpx.Error(w, http.StatusBadRequest, "invalid_product", msg)
		return
	}
	_, err = h.DB.Exec(ctx, `
		UPDATE products SET title = $2, description = $3, price_kobo = $4, category = $5, sizes = $6,
		       made_to_order = $7, stock = $8, delivery_days = $9, images = $10, visible = $11, updated_at = now()
		WHERE id = $1::uuid AND deleted_at IS NULL`,
		id, in.Title, in.Description, in.PriceKobo, in.Category, in.Sizes, in.MadeToOrder, in.Stock,
		in.DeliveryDays, in.Images, in.Visible)
	if err != nil {
		internalError(w)
		return
	}
	if p, err = h.findProduct(ctx, v, id); err != nil || p == nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusOK, p)
}

// deleteProduct: the seller deletes their listing, or an admin removes it.
func (h *Handler) deleteProduct(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	p, err := h.findProduct(ctx, v, id)
	if err != nil {
		internalError(w)
		return
	}
	if p == nil || (!p.IsMine && !p.CanModerate) {
		notFound(w, "Product")
		return
	}
	var owner string
	err = h.DB.QueryRow(ctx, `
		UPDATE products p SET deleted_at = now(), removed_by = CASE WHEN $2 THEN $3::uuid END
		FROM stores s WHERE p.id = $1::uuid AND s.id = p.store_id AND p.deleted_at IS NULL
		RETURNING s.owner_id::text`, id, !p.IsMine, v.ID).Scan(&owner)
	if err != nil && !database.IsNoRows(err) {
		internalError(w)
		return
	}
	if !p.IsMine && owner != "" {
		notify.Send(ctx, h.DB, owner, "", "", "system",
			fmt.Sprintf("Your listing “%s” was removed by Mirror moderators for breaking the rules.", p.Title))
	}
	w.WriteHeader(http.StatusNoContent)
}

// saveProduct saves an item (private). {"notify": true} also asks to hear when it can be bought.
func (h *Handler) saveProduct(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		Notify bool `json:"notify"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	p, err := h.findProduct(ctx, v, id)
	if err != nil {
		internalError(w)
		return
	}
	if p == nil {
		notFound(w, "Product")
		return
	}
	if _, err := h.DB.Exec(ctx, `
		INSERT INTO product_saves (user_id, product_id, notify) VALUES ($1::uuid, $2::uuid, $3)
		ON CONFLICT (user_id, product_id) DO UPDATE SET notify = EXCLUDED.notify`, v.ID, id, in.Notify); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) unsaveProduct(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if _, err := h.DB.Exec(r.Context(), `DELETE FROM product_saves WHERE user_id = $1::uuid AND product_id = $2::uuid`,
		auth.ViewerFrom(r.Context()).ID, id); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
