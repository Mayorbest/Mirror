package social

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

type CommunityRef struct {
	Slug string `json:"slug"`
	Name string `json:"name"`
}

type Post struct {
	ID           string         `json:"id"`
	Author       ProfileSummary `json:"author"`
	Community    *CommunityRef  `json:"community"`
	Body         string         `json:"body"`
	Media        []string       `json:"media"`
	LikeCount    int            `json:"likeCount"`
	CommentCount int            `json:"commentCount"`
	LikedByMe    bool           `json:"likedByMe"`
	CreatedAt    time.Time      `json:"createdAt"`
}

type PostPage struct {
	Items      []Post  `json:"items"`
	NextCursor *string `json:"nextCursor"`
}

const pageSize = 20

// postQuery is shared by every list of posts. Fixed parameters:
//
//	$1 viewer id (NULL when signed out)   $2 viewer's age cap (13 or 18)
//	$3, $4 cursor time and id (NULL for the first page)
//
// It hides deleted posts, banned authors, 18+ communities from teens and
// signed-out visitors, and anyone blocked in either direction.
const postQuery = `
SELECT p.id::text, p.body, p.media, p.like_count, p.comment_count, p.created_at,
       pr.username::text, pr.display_name, pr.avatar_url,
       c.slug::text, c.name,
       EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = $1::uuid)
FROM posts p
JOIN users u     ON u.id = p.author_id AND u.status = 'active'
JOIN profiles pr ON pr.user_id = p.author_id
LEFT JOIN communities c ON c.id = p.community_id
WHERE p.deleted_at IS NULL
  AND (c.id IS NULL OR c.min_age <= $2)
  AND NOT EXISTS (SELECT 1 FROM blocks b
                  WHERE (b.blocker_id = $1::uuid AND b.blocked_id = p.author_id)
                     OR (b.blocker_id = p.author_id AND b.blocked_id = $1::uuid))
  AND ($3::timestamptz IS NULL OR (p.created_at, p.id) < ($3::timestamptz, $4::uuid))
`

// listPosts runs postQuery plus `extra` (which may use $5 and up) and returns one page.
func (h *Handler) listPosts(ctx context.Context, v *auth.Viewer, extra string, extraArgs []any, cursor *httpx.Cursor, limit int) ([]Post, *string, error) {
	ct, cid := cursorArgs(cursor)
	args := append([]any{auth.ID(v), auth.AgeCap(v), ct, cid}, extraArgs...)
	sql := postQuery + extra + fmt.Sprintf("\nORDER BY p.created_at DESC, p.id DESC LIMIT $%d", len(args)+1)
	args = append(args, limit+1)

	rows, err := h.DB.Query(ctx, sql, args...)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	posts := []Post{}
	for rows.Next() {
		var p Post
		var slug, name *string
		if err := rows.Scan(&p.ID, &p.Body, &p.Media, &p.LikeCount, &p.CommentCount, &p.CreatedAt,
			&p.Author.Username, &p.Author.DisplayName, &p.Author.AvatarURL, &slug, &name, &p.LikedByMe); err != nil {
			return nil, nil, err
		}
		if slug != nil && name != nil {
			p.Community = &CommunityRef{Slug: *slug, Name: *name}
		}
		if p.Media == nil {
			p.Media = []string{}
		}
		posts = append(posts, p)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}
	var next *string
	if len(posts) > limit {
		posts = posts[:limit]
		last := posts[len(posts)-1]
		c := httpx.EncodeCursor(last.CreatedAt, last.ID)
		next = &c
	}
	return posts, next, nil
}

func (h *Handler) findPost(ctx context.Context, v *auth.Viewer, id string) (*Post, error) {
	posts, _, err := h.listPosts(ctx, v, "AND p.id = $5::uuid", []any{id}, nil, 1)
	if err != nil || len(posts) == 0 {
		return nil, err
	}
	return &posts[0], nil
}

// writePage answers a list endpoint, reading ?cursor=.
func (h *Handler) writePage(w http.ResponseWriter, r *http.Request, extra string, extraArgs ...any) {
	cursor, err := httpx.DecodeCursor(r.URL.Query().Get("cursor"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_cursor", "That page link is not valid.")
		return
	}
	posts, next, err := h.listPosts(r.Context(), auth.ViewerFrom(r.Context()), extra, extraArgs, cursor, pageSize)
	if err != nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusOK, PostPage{Items: posts, NextCursor: next})
}

// ---------------------------------------------------------------- handlers

func (h *Handler) getPost(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	p, err := h.findPost(r.Context(), auth.ViewerFrom(r.Context()), id)
	if err != nil {
		internalError(w)
		return
	}
	if p == nil {
		notFound(w, "Post")
		return
	}
	httpx.JSON(w, http.StatusOK, p)
}

func (h *Handler) createPost(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Body      string   `json:"body"`
		Media     []string `json:"media"`
		Community string   `json:"community"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	req.Body = strings.TrimSpace(req.Body)
	switch {
	case len([]rune(req.Body)) > 3000:
		httpx.Error(w, http.StatusBadRequest, "too_long", "Posts are up to 3,000 characters.")
		return
	case len(req.Media) > 4:
		httpx.Error(w, http.StatusBadRequest, "too_many_images", "Add up to 4 images.")
		return
	case req.Body == "" && len(req.Media) == 0:
		httpx.Error(w, http.StatusBadRequest, "empty", "Write something or add a photo.")
		return
	}
	for _, m := range req.Media {
		if !media.Allowed(h.Cfg.MediaPrefixes(), m) {
			slog.Warn("image link not from our storage", "url", m, "allowed", h.Cfg.MediaPrefixes())
			httpx.Error(w, http.StatusBadRequest, "bad_media", "Upload images first, then attach the links you get back.")
			return
		}
	}
	if req.Media == nil {
		req.Media = []string{}
	}

	var communityID any
	if req.Community != "" {
		var id string
		err := h.DB.QueryRow(ctx, `SELECT id::text FROM communities WHERE slug = $1 AND min_age <= $2`,
			req.Community, auth.AgeCap(v)).Scan(&id)
		if err != nil {
			notFound(w, "Community")
			return
		}
		communityID = id
		// Posting in a community joins it.
		_, _ = h.DB.Exec(ctx, `INSERT INTO memberships (community_id, user_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, id, v.ID)
	}

	var id string
	if err := h.DB.QueryRow(ctx, `
		INSERT INTO posts (author_id, community_id, body, media) VALUES ($1::uuid, $2::uuid, $3, $4)
		RETURNING id::text`, v.ID, communityID, req.Body, req.Media).Scan(&id); err != nil {
		internalError(w)
		return
	}
	p, err := h.findPost(ctx, v, id)
	if err != nil || p == nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, p)
}

func (h *Handler) deletePost(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	var author string
	if err := h.DB.QueryRow(ctx, `SELECT author_id::text FROM posts WHERE id = $1::uuid AND deleted_at IS NULL`, id).Scan(&author); err != nil {
		notFound(w, "Post")
		return
	}
	if author != v.ID && !v.IsAdmin() {
		httpx.Error(w, http.StatusForbidden, "not_yours", "You can only delete your own posts.")
		return
	}
	if _, err := h.DB.Exec(ctx, `UPDATE posts SET deleted_at = now() WHERE id = $1::uuid`, id); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) like(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	var author string
	if err := h.DB.QueryRow(ctx, `SELECT author_id::text FROM posts WHERE id = $1::uuid AND deleted_at IS NULL`, id).Scan(&author); err != nil {
		notFound(w, "Post")
		return
	}
	if p, _ := h.findPost(ctx, v, id); p == nil { // hidden from this viewer
		notFound(w, "Post")
		return
	}
	tag, err := h.DB.Exec(ctx, `INSERT INTO post_likes (post_id, user_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, id, v.ID)
	if err != nil {
		internalError(w)
		return
	}
	if tag.RowsAffected() == 1 {
		notify.Send(ctx, h.DB, author, v.ID, id, "like", "liked your post")
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) unlike(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if _, err := h.DB.Exec(r.Context(), `DELETE FROM post_likes WHERE post_id = $1::uuid AND user_id = $2::uuid`, id, auth.ViewerFrom(r.Context()).ID); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

var _ = database.IsNoRows
