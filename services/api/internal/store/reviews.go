package store

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
)

// Product reviews: 1 to 5 stars and a few words, one per person per product (they can
// change it later). Anyone signed in can review, and says how they got it: on Mirror,
// in person, online elsewhere, as a gift, or other. "On Mirror" is only allowed when there
// really is a delivered Mirror order, and those reviews show "Verified buyer".
// Sellers can't review their own products, but they can share a review link with
// customers who bought in person, and reply once to each review.

// Rating is the average shown on products and stores.
type Rating struct {
	Average float64 `json:"average"` // 0 when there are no reviews; one decimal place
	Count   int     `json:"count"`
	sum     int
}

func (r *Rating) fill() {
	if r.Count > 0 {
		r.Average = float64(int(float64(r.sum)/float64(r.Count)*10+0.5)) / 10
	}
}

type Review struct {
	ID            string     `json:"id"`
	Author        Owner      `json:"author"`
	Rating        int        `json:"rating"`
	Body          string     `json:"body"`
	VerifiedBuyer bool       `json:"verifiedBuyer"`
	Source        string     `json:"source"` // mirror | in_person | online | gift | other
	SellerReply   *string    `json:"sellerReply"`
	RepliedAt     *time.Time `json:"repliedAt"`
	IsMine        bool       `json:"isMine"`
	CreatedAt     time.Time  `json:"createdAt"`
	UpdatedAt     time.Time  `json:"updatedAt"`
}

type ReviewList struct {
	Rating      Rating   `json:"rating"`
	Breakdown   [5]int   `json:"breakdown"` // how many 1★ … 5★
	Reviews     []Review `json:"reviews"`
	Mine        *Review  `json:"mine"`
	CanReview   bool     `json:"canReview"`   // signed in and not the seller
	BoughtHere  bool     `json:"boughtHere"`  // has a delivered Mirror order for this product
	Verified    int      `json:"verified"`    // how many reviews are from verified Mirror buyers
	CanReply    bool     `json:"canReply"`    // the seller
	CanModerate bool     `json:"canModerate"` // an admin
}

const reviewSelect = `
SELECT r.id::text, pr.username::text, pr.display_name, pr.avatar_url, pr.verified,
       r.rating, r.body,
       EXISTS (SELECT 1 FROM orders o WHERE o.buyer_id = r.author_id AND o.product_id = r.product_id
               AND o.status IN ('delivered', 'completed')),
       r.seller_reply, r.replied_at, r.author_id = $2::uuid, r.created_at, r.updated_at, r.source
FROM product_reviews r
JOIN users u     ON u.id = r.author_id AND u.status = 'active'
JOIN profiles pr ON pr.user_id = r.author_id`

func scanReview(row interface{ Scan(...any) error }) (Review, error) {
	var r Review
	var mine *bool
	err := row.Scan(&r.ID, &r.Author.Username, &r.Author.DisplayName, &r.Author.AvatarURL, &r.Author.Verified,
		&r.Rating, &r.Body, &r.VerifiedBuyer, &r.SellerReply, &r.RepliedAt, &mine, &r.CreatedAt, &r.UpdatedAt, &r.Source)
	r.IsMine = mine != nil && *mine
	return r, err
}

// listReviews: GET /v1/products/{id}/reviews → the average, the star breakdown, your own review and the newest 100.
func (h *Handler) listReviews(w http.ResponseWriter, r *http.Request) {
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
	if p == nil {
		notFound(w, "Product")
		return
	}
	out := ReviewList{Rating: p.Rating, Reviews: []Review{}, CanReply: p.IsMine, CanModerate: isAdmin(v)}
	if v != nil && !p.IsMine {
		out.CanReview = true
		if out.BoughtHere, err = h.boughtIt(ctx, v.ID, id); err != nil {
			internalError(w)
			return
		}
	}
	rows, err := h.DB.Query(ctx, `SELECT rating, count(*)::int FROM product_reviews WHERE product_id = $1::uuid GROUP BY rating`, id)
	if err != nil {
		internalError(w)
		return
	}
	for rows.Next() {
		var stars, n int
		if rows.Scan(&stars, &n) == nil && stars >= 1 && stars <= 5 {
			out.Breakdown[stars-1] = n
		}
	}
	rows.Close()

	rows, err = h.DB.Query(ctx, reviewSelect+`
		WHERE r.product_id = $1::uuid
		  AND NOT EXISTS (SELECT 1 FROM blocks b
		                  WHERE (b.blocker_id = $2::uuid AND b.blocked_id = r.author_id)
		                     OR (b.blocker_id = r.author_id AND b.blocked_id = $2::uuid))
		ORDER BY (r.author_id = $2::uuid) DESC NULLS LAST, r.created_at DESC LIMIT 100`, id, auth.ID(v))
	if err != nil {
		internalError(w)
		return
	}
	defer rows.Close()
	for rows.Next() {
		rv, err := scanReview(rows)
		if err != nil {
			internalError(w)
			return
		}
		if rv.VerifiedBuyer {
			out.Verified++
		}
		if rv.IsMine {
			mine := rv
			out.Mine = &mine
		}
		out.Reviews = append(out.Reviews, rv)
	}
	httpx.JSON(w, http.StatusOK, out)
}

// saveReview: PUT /v1/products/{id}/reviews/me {"rating": 5, "body": "…"} — writes or changes your review.
func (h *Handler) saveReview(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		Rating int    `json:"rating"`
		Body   string `json:"body"`
		Source string `json:"source"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	in.Body = strings.TrimSpace(in.Body)
	if in.Rating < 1 || in.Rating > 5 {
		httpx.Error(w, http.StatusBadRequest, "invalid_rating", "Pick 1 to 5 stars.")
		return
	}
	if len([]rune(in.Body)) > 1000 {
		httpx.Error(w, http.StatusBadRequest, "invalid_review", "Reviews are up to 1,000 characters.")
		return
	}
	if _, ok := reviewSources[in.Source]; !ok {
		httpx.Error(w, http.StatusBadRequest, "invalid_source", "Tell us how you got the product.")
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	p, err := h.findProduct(ctx, v, id)
	if err != nil {
		internalError(w)
		return
	}
	if p == nil || !p.Visible {
		notFound(w, "Product")
		return
	}
	if p.IsMine {
		httpx.Error(w, http.StatusForbidden, "own_product", "You can't review your own product.")
		return
	}
	bought, err := h.boughtIt(ctx, v.ID, id)
	if err != nil {
		internalError(w)
		return
	}
	if in.Source == "mirror" && !bought {
		httpx.Error(w, http.StatusBadRequest, "not_a_mirror_order", "We can't find a delivered Mirror order for this product on your account. Pick how you got it instead.")
		return
	}
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		internalError(w)
		return
	}
	defer tx.Rollback(ctx)
	var isNew bool
	err = tx.QueryRow(ctx, `
		INSERT INTO product_reviews (product_id, author_id, rating, body, source) VALUES ($1::uuid, $2::uuid, $3, $4, $5)
		ON CONFLICT (product_id, author_id) DO UPDATE SET rating = EXCLUDED.rating, body = EXCLUDED.body, source = EXCLUDED.source, updated_at = now()
		RETURNING (xmax = 0)`, id, v.ID, in.Rating, in.Body, in.Source).Scan(&isNew)
	if err == nil {
		err = recountRatings(ctx, tx, id)
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		internalError(w)
		return
	}
	if isNew {
		var sellerID string
		if h.DB.QueryRow(ctx, `SELECT s.owner_id::text FROM products p JOIN stores s ON s.id = p.store_id WHERE p.id = $1::uuid`, id).Scan(&sellerID) == nil {
			sendProduct(r, h, sellerID, v.ID, id, "product", fmt.Sprintf("left a %d★ review on “%s” (%s)", in.Rating, shortTitle(p.Title), reviewSources[in.Source]))
		}
	}
	h.listReviews(w, r)
}

func (h *Handler) deleteMyReview(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	if err := h.removeReview(ctx, `product_id = $1::uuid AND author_id = $2::uuid`, id, v.ID); err != nil {
		internalError(w)
		return
	}
	h.listReviews(w, r)
}

// adminDeleteReview: DELETE /v1/product-reviews/{id} (admins), for reviews that break the rules.
func (h *Handler) adminDeleteReview(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := h.removeReview(r.Context(), `id = $1::uuid`, id); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) removeReview(ctx context.Context, where string, args ...any) error {
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var productID string
	err = tx.QueryRow(ctx, `DELETE FROM product_reviews WHERE `+where+` RETURNING product_id::text`, args...).Scan(&productID)
	if database.IsNoRows(err) {
		return nil
	}
	if err == nil {
		err = recountRatings(ctx, tx, productID)
	}
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// replyToReview: PUT /v1/product-reviews/{id}/reply {"reply": "…"} — the seller, once per review (editable; empty removes it).
func (h *Handler) replyToReview(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		Reply string `json:"reply"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	in.Reply = strings.TrimSpace(in.Reply)
	if len([]rune(in.Reply)) > 1000 {
		httpx.Error(w, http.StatusBadRequest, "invalid_reply", "Replies are up to 1,000 characters.")
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	var productID, author, title string
	err := h.DB.QueryRow(ctx, `
		UPDATE product_reviews r SET seller_reply = NULLIF($3, ''), replied_at = CASE WHEN $3 = '' THEN NULL ELSE now() END
		FROM products p JOIN stores s ON s.id = p.store_id
		WHERE r.id = $1::uuid AND p.id = r.product_id AND s.owner_id = $2::uuid
		RETURNING r.product_id::text, r.author_id::text, p.title`, id, v.ID, in.Reply).Scan(&productID, &author, &title)
	if database.IsNoRows(err) {
		httpx.Error(w, http.StatusForbidden, "not_seller", "Only the store owner can reply to reviews.")
		return
	}
	if err != nil {
		internalError(w)
		return
	}
	if in.Reply != "" {
		sendProduct(r, h, author, v.ID, productID, "product_reply", fmt.Sprintf("replied to your review of “%s”", shortTitle(title)))
	}
	r.SetPathValue("id", productID)
	h.listReviews(w, r)
}

// reviewSources: how the reviewer got the product, as said in the seller's notification.
var reviewSources = map[string]string{
	"mirror": "bought on Mirror", "in_person": "bought in person", "online": "bought online elsewhere",
	"gift": "got it as a gift", "other": "other",
}

// boughtIt is true when this person received the product through a Mirror order.
func (h *Handler) boughtIt(ctx context.Context, userID, productID string) (bool, error) {
	var ok bool
	err := h.DB.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM orders WHERE buyer_id = $1::uuid AND product_id = $2::uuid
		AND status IN ('delivered', 'completed'))`, userID, productID).Scan(&ok)
	return ok, err
}

// recountRatings refreshes the product's and its store's totals from the reviews themselves.
func recountRatings(ctx context.Context, tx database.Tx, productID string) error {
	_, err := tx.Exec(ctx, `
		WITH p AS (
		  UPDATE products SET
		    rating_sum   = (SELECT COALESCE(sum(rating), 0) FROM product_reviews WHERE product_id = $1::uuid),
		    rating_count = (SELECT count(*) FROM product_reviews WHERE product_id = $1::uuid)
		  WHERE id = $1::uuid RETURNING store_id)
		UPDATE stores s SET
		  rating_sum   = (SELECT COALESCE(sum(r.rating), 0) FROM product_reviews r JOIN products x ON x.id = r.product_id WHERE x.store_id = s.id),
		  rating_count = (SELECT count(*) FROM product_reviews r JOIN products x ON x.id = r.product_id WHERE x.store_id = s.id)
		WHERE s.id = (SELECT store_id FROM p)`, productID)
	return err
}

func shortTitle(t string) string {
	if len([]rune(t)) > 40 {
		return string([]rune(t)[:40]) + "…"
	}
	return t
}
