package store

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
	"mirror/api/internal/notify"
)

// ProductComment is a public question or answer under a product.
type ProductComment struct {
	ID        string    `json:"id"`
	ParentID  *string   `json:"parentId"`
	Author    Owner     `json:"author"`
	IsSeller  bool      `json:"isSeller"`
	Body      string    `json:"body"`
	Deleted   bool      `json:"deleted"`
	CanDelete bool      `json:"canDelete"`
	CreatedAt time.Time `json:"createdAt"`
}

func (h *Handler) listComments(w http.ResponseWriter, r *http.Request) {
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
	rows, err := h.DB.Query(ctx, `
		SELECT c.id::text, c.parent_id::text, pr.username::text, pr.display_name, pr.avatar_url, pr.verified,
		       c.author_id = s.owner_id, c.body, (c.deleted_at IS NOT NULL OR u.status <> 'active'), c.created_at
		FROM product_comments c
		JOIN products p  ON p.id = c.product_id
		JOIN stores s    ON s.id = p.store_id
		JOIN users u     ON u.id = c.author_id
		JOIN profiles pr ON pr.user_id = c.author_id
		WHERE c.product_id = $1::uuid
		  AND NOT EXISTS (SELECT 1 FROM blocks b
		                  WHERE (b.blocker_id = $2::uuid AND b.blocked_id = c.author_id)
		                     OR (b.blocker_id = c.author_id AND b.blocked_id = $2::uuid))
		ORDER BY c.created_at LIMIT 500`, id, auth.ID(v))
	if err != nil {
		internalError(w)
		return
	}
	defer rows.Close()
	list := []ProductComment{}
	for rows.Next() {
		var c ProductComment
		if err := rows.Scan(&c.ID, &c.ParentID, &c.Author.Username, &c.Author.DisplayName, &c.Author.AvatarURL, &c.Author.Verified,
			&c.IsSeller, &c.Body, &c.Deleted, &c.CreatedAt); err != nil {
			internalError(w)
			return
		}
		if c.Deleted {
			c.Body = ""
		}
		c.CanDelete = v != nil && !c.Deleted && (p.IsMine || p.CanModerate || c.Author.Username == v.Username)
		list = append(list, c)
	}
	if rows.Err() != nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusOK, list)
}

func (h *Handler) createComment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		Body     string  `json:"body"`
		ParentID *string `json:"parentId"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	in.Body = strings.TrimSpace(in.Body)
	if n := len([]rune(in.Body)); n < 1 || n > 1000 {
		httpx.Error(w, http.StatusBadRequest, "invalid_comment", "Questions are 1 to 1,000 characters.")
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
	var sellerID string
	if err := h.DB.QueryRow(ctx, `SELECT s.owner_id::text FROM products p JOIN stores s ON s.id = p.store_id
		WHERE p.id = $1::uuid`, id).Scan(&sellerID); err != nil {
		internalError(w)
		return
	}

	// Replies stay one level deep: answering a reply joins its thread.
	var parentID, parentAuthor string
	if in.ParentID != nil && *in.ParentID != "" {
		if !uuidRe.MatchString(*in.ParentID) {
			httpx.Error(w, http.StatusBadRequest, "bad_parent", "That question no longer exists.")
			return
		}
		err := h.DB.QueryRow(ctx, `
			SELECT COALESCE(c.parent_id, c.id)::text, top.author_id::text
			FROM product_comments c
			JOIN product_comments top ON top.id = COALESCE(c.parent_id, c.id)
			WHERE c.id = $1::uuid AND c.product_id = $2::uuid AND top.deleted_at IS NULL`, *in.ParentID, id).
			Scan(&parentID, &parentAuthor)
		if database.IsNoRows(err) {
			httpx.Error(w, http.StatusBadRequest, "bad_parent", "That question no longer exists.")
			return
		}
		if err != nil {
			internalError(w)
			return
		}
	}

	var cid string
	err = h.DB.QueryRow(ctx, `
		INSERT INTO product_comments (product_id, author_id, parent_id, body)
		VALUES ($1::uuid, $2::uuid, NULLIF($3, '')::uuid, $4) RETURNING id::text`,
		id, v.ID, parentID, in.Body).Scan(&cid)
	if err != nil {
		internalError(w)
		return
	}

	title := p.Title
	if len([]rune(title)) > 40 {
		title = string([]rune(title)[:40]) + "…"
	}
	if v.ID != sellerID {
		sendProduct(r, h, sellerID, v.ID, id, "product_question", fmt.Sprintf("asked about “%s”", title))
	}
	if parentAuthor != "" && parentAuthor != v.ID && parentAuthor != sellerID {
		msg := fmt.Sprintf("replied to your question about “%s”", title)
		if v.ID == sellerID {
			msg = fmt.Sprintf("answered your question about “%s”", title)
		}
		sendProduct(r, h, parentAuthor, v.ID, id, "product_reply", msg)
	}

	httpx.JSON(w, http.StatusCreated, ProductComment{
		ID: cid, ParentID: nilIfEmpty(parentID), Author: Owner{Username: v.Username}, IsSeller: v.ID == sellerID,
		Body: in.Body, CanDelete: true, CreatedAt: time.Now(),
	})
}

func sendProduct(r *http.Request, h *Handler, to, actor, productID, kind, msg string) {
	notify.SendProduct(r.Context(), h.DB, to, actor, productID, kind, msg)
}

func nilIfEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// deleteComment: the author, the seller or an admin can remove a question or answer.
func (h *Handler) deleteComment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	tag, err := h.DB.Exec(ctx, `
		UPDATE product_comments c SET deleted_at = now()
		FROM products p JOIN stores s ON s.id = p.store_id
		WHERE c.id = $1::uuid AND p.id = c.product_id AND c.deleted_at IS NULL
		  AND (c.author_id = $2::uuid OR s.owner_id = $2::uuid OR $3::boolean)`, id, v.ID, v.IsAdmin())
	if err != nil {
		internalError(w)
		return
	}
	if tag.RowsAffected() == 0 {
		notFound(w, "Question")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
