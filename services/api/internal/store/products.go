package store

import (
	"context"
	"encoding/json"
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
var Categories = []string{"clothing", "shoes", "bags", "accessories", "jewellery", "beauty", "fragrance", "hair", "fabrics", "home", "art", "other"}

// SizeTypes: how a product is sized. Some need options (the sizes buyers pick from).
var SizeTypes = map[string]bool{ // value: needs options
	"none": false, "one_size": false, "measure": false,
	"letter": true, "uk": true, "length": true, "shoe": true, "volume": true,
}

// Measurements a made-to-order seller can ask buyers for at checkout.
var Measurements = []string{"bust", "waist", "hips", "shoulder", "sleeve", "height", "length", "inseam", "neck", "head"}

const maxOptions = 30

// Option is one size buyers can pick, with its own price and stock.
type Option struct {
	ID        string `json:"id"`
	Label     string `json:"label"`
	PriceKobo int64  `json:"priceKobo"` // what this option costs (the product's price unless set)
	Stock     *int   `json:"stock"`     // NULL when made to order
}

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
	SizeType     string    `json:"sizeType"`
	Options      []Option  `json:"options"`
	Measurements []string  `json:"measurements"`
	MinPriceKobo int64     `json:"minPriceKobo"`
	MaxPriceKobo int64     `json:"maxPriceKobo"`
	MadeToOrder  bool      `json:"madeToOrder"`
	Stock        *int      `json:"stock"`
	DeliveryDays int       `json:"deliveryDays"`
	Images       []string  `json:"images"`
	Visible      bool      `json:"visible"`
	SaveCount    int       `json:"saveCount"`
	Rating       Rating    `json:"rating"`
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
SELECT p.id::text, p.title, p.description, p.price_kobo, p.category, p.size_type, p.measurements,
       p.min_price_kobo, p.max_price_kobo,
       COALESCE((SELECT json_agg(json_build_object('id', o.id, 'label', o.label,
                   'priceKobo', COALESCE(o.price_kobo, p.price_kobo), 'stock', o.stock) ORDER BY o.position)
                 FROM product_options o WHERE o.product_id = p.id), '[]'),
       p.made_to_order, p.stock,
       p.delivery_days, p.images, p.visible, p.save_count, p.comment_count, p.created_at, p.updated_at,
       p.rating_sum, p.rating_count,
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
	var opts []byte
	err := row.Scan(&p.ID, &p.Title, &p.Description, &p.PriceKobo, &p.Category, &p.SizeType, &p.Measurements,
		&p.MinPriceKobo, &p.MaxPriceKobo, &opts, &p.MadeToOrder, &p.Stock,
		&p.DeliveryDays, &p.Images, &p.Visible, &p.SaveCount, &p.CommentCount, &p.CreatedAt, &p.UpdatedAt,
		&p.Rating.sum, &p.Rating.Count,
		&p.Store.Slug, &p.Store.Name, &p.Store.LogoURL, &p.Store.Location, &p.Store.Owner,
		&p.IsMine, &p.SavedByMe, &p.NotifyMe)
	if err == nil {
		err = json.Unmarshal(opts, &p.Options)
	}
	if p.Options == nil {
		p.Options = []Option{}
	}
	if p.Measurements == nil {
		p.Measurements = []string{}
	}
	p.CanModerate = admin && !p.IsMine
	p.Rating.fill()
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
		"price_low":  ` ORDER BY p.min_price_kobo, p.id`,
		"price_high": ` ORDER BY p.max_price_kobo DESC, p.id`,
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

type OptionInput struct {
	Label     string `json:"label"`
	PriceKobo *int64 `json:"priceKobo"` // leave empty to use the product's price
	Stock     *int   `json:"stock"`
}

type ProductInput struct {
	Title        string        `json:"title"`
	Description  *string       `json:"description"`
	PriceKobo    int64         `json:"priceKobo"`
	Category     string        `json:"category"`
	SizeType     string        `json:"sizeType"`
	Options      []OptionInput `json:"options"`
	Measurements []string      `json:"measurements"`
	MadeToOrder  bool          `json:"madeToOrder"`
	Stock        *int          `json:"stock"`
	DeliveryDays int           `json:"deliveryDays"`
	Images       []string      `json:"images"`
	Visible      bool          `json:"visible"`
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
	if msg := cleanSizing(in); msg != "" {
		return msg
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
	lo, hi := priceRange(&in)
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		internalError(w)
		return
	}
	defer tx.Rollback(ctx)
	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO products (store_id, title, description, price_kobo, category, size_type, measurements,
		                      min_price_kobo, max_price_kobo, made_to_order, stock, delivery_days, images, visible)
		VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id::text`,
		storeID, in.Title, in.Description, in.PriceKobo, in.Category, in.SizeType, in.Measurements,
		lo, hi, in.MadeToOrder, in.Stock, in.DeliveryDays, in.Images, in.Visible).Scan(&id)
	if err == nil {
		err = saveOptions(ctx, tx, id, in.Options)
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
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
	lo, hi := priceRange(&in)
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		internalError(w)
		return
	}
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, `
		UPDATE products SET title = $2, description = $3, price_kobo = $4, category = $5, size_type = $6,
		       measurements = $7, min_price_kobo = $8, max_price_kobo = $9, made_to_order = $10, stock = $11,
		       delivery_days = $12, images = $13, visible = $14, updated_at = now()
		WHERE id = $1::uuid AND deleted_at IS NULL`,
		id, in.Title, in.Description, in.PriceKobo, in.Category, in.SizeType, in.Measurements,
		lo, hi, in.MadeToOrder, in.Stock, in.DeliveryDays, in.Images, in.Visible)
	if err == nil {
		err = saveOptions(ctx, tx, id, in.Options)
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		slog.Error("update product", "err", err)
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

func validMeasurement(m string) bool {
	for _, x := range Measurements {
		if x == m {
			return true
		}
	}
	return false
}

// cleanSizing checks the size type, options, stock and measurements. When there are options,
// the product's stock becomes their total.
func cleanSizing(in *ProductInput) string {
	if in.SizeType == "" {
		in.SizeType = "none"
	}
	needsOptions, ok := SizeTypes[in.SizeType]
	if !ok {
		return "Choose how this product is sized."
	}
	if in.SizeType == "measure" && !in.MadeToOrder {
		return "Made-to-measure pieces are made to order."
	}

	// Measurements: only for made-to-order pieces, and at least one when made to measure.
	ms := []string{}
	seenM := map[string]bool{}
	for _, m := range in.Measurements {
		m = strings.ToLower(strings.TrimSpace(m))
		if seenM[m] {
			continue
		}
		if !validMeasurement(m) {
			return "Unknown measurement: " + m + "."
		}
		seenM[m] = true
		ms = append(ms, m)
	}
	if !in.MadeToOrder {
		ms = []string{}
	}
	if in.SizeType == "measure" && len(ms) == 0 {
		return "Pick the measurements you need from buyers."
	}
	in.Measurements = ms

	if !needsOptions {
		in.Options = []OptionInput{}
		if in.MadeToOrder {
			in.Stock = nil
		} else if in.Stock == nil || *in.Stock < 0 || *in.Stock > 100_000 {
			return "Say how many you have in stock, or mark it made to order."
		}
		return ""
	}

	opts := []OptionInput{}
	seen := map[string]bool{}
	total := 0
	for _, o := range in.Options {
		o.Label = strings.Join(strings.Fields(o.Label), " ")
		key := strings.ToLower(o.Label)
		if o.Label == "" || seen[key] {
			continue
		}
		if len([]rune(o.Label)) > 20 {
			return "Each size is up to 20 characters."
		}
		if o.PriceKobo != nil {
			if *o.PriceKobo < 10_000 || *o.PriceKobo > 100_000_000_000 {
				return "Each price is from ₦100."
			}
			if *o.PriceKobo%100 != 0 {
				return "Prices are in whole naira."
			}
			if *o.PriceKobo == in.PriceKobo {
				o.PriceKobo = nil // same as the main price
			}
		}
		if in.MadeToOrder {
			o.Stock = nil
		} else {
			if o.Stock == nil || *o.Stock < 0 || *o.Stock > 100_000 {
				return "Say how many you have of " + o.Label + "."
			}
			total += *o.Stock
		}
		seen[key] = true
		opts = append(opts, o)
	}
	if len(opts) == 0 {
		return "Add at least one size."
	}
	if len(opts) > maxOptions {
		return fmt.Sprintf("Up to %d sizes.", maxOptions)
	}
	in.Options = opts
	if in.MadeToOrder {
		in.Stock = nil
	} else {
		in.Stock = &total
	}
	return ""
}

// priceRange is the cheapest and dearest option, or the product's price.
func priceRange(in *ProductInput) (int64, int64) {
	lo, hi := in.PriceKobo, in.PriceKobo
	for i, o := range in.Options {
		p := in.PriceKobo
		if o.PriceKobo != nil {
			p = *o.PriceKobo
		}
		if i == 0 || p < lo {
			lo = p
		}
		if i == 0 || p > hi {
			hi = p
		}
	}
	return lo, hi
}

// saveOptions replaces a product's options.
func saveOptions(ctx context.Context, tx database.Execer, productID string, opts []OptionInput) error {
	if _, err := tx.Exec(ctx, `DELETE FROM product_options WHERE product_id = $1::uuid`, productID); err != nil {
		return err
	}
	for i, o := range opts {
		if _, err := tx.Exec(ctx, `
			INSERT INTO product_options (product_id, label, price_kobo, stock, position)
			VALUES ($1::uuid, $2, $3, $4, $5)`, productID, o.Label, o.PriceKobo, o.Stock, i); err != nil {
			return err
		}
	}
	return nil
}
