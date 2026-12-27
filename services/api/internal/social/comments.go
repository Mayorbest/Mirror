package social

import (
	"net/http"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/httpx"
	"mirror/api/internal/notify"
)

type Comment struct {
	ID        string         `json:"id"`
	PostID    string         `json:"postId"`
	ParentID  *string        `json:"parentId"`
	Author    ProfileSummary `json:"author"`
	Body      string         `json:"body"`
	Deleted   bool           `json:"deleted"`
	CanDelete bool           `json:"canDelete"`
	CreatedAt time.Time      `json:"createdAt"`
}

// $1 post id, $2 viewer id
const commentSelect = `
SELECT c.id::text, c.post_id::text, c.parent_id::text, pr.username::text, pr.display_name, pr.avatar_url, pr.verified,
       c.body, (c.deleted_at IS NOT NULL OR u.status <> 'active'), c.created_at
FROM comments c
JOIN users u     ON u.id = c.author_id
JOIN profiles pr ON pr.user_id = c.author_id
WHERE c.post_id = $1::uuid
  AND NOT EXISTS (SELECT 1 FROM blocks b
                  WHERE (b.blocker_id = $2::uuid AND b.blocked_id = c.author_id)
                     OR (b.blocker_id = c.author_id AND b.blocked_id = $2::uuid))`

func scanComment(row interface{ Scan(...any) error }) (Comment, error) {
	var c Comment
	err := row.Scan(&c.ID, &c.PostID, &c.ParentID, &c.Author.Username, &c.Author.DisplayName, &c.Author.AvatarURL, &c.Author.Verified,
		&c.Body, &c.Deleted, &c.CreatedAt)
	if c.Deleted {
		c.Body = "" // removed comments keep their place in the thread, without the words
	}
	return c, err
}

func (h *Handler) listComments(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	p, err := h.findPost(ctx, v, id)
	if err != nil || p == nil {
		notFound(w, "Post")
		return
	}
	rows, err := h.DB.Query(ctx, commentSelect+` ORDER BY c.created_at LIMIT 1000`, id, auth.ID(v))
	if err != nil {
		internalError(w)
		return
	}
	defer rows.Close()
	list := []Comment{}
	for rows.Next() {
		c, err := scanComment(rows)
		if err != nil {
			internalError(w)
			return
		}
		c.CanDelete = v != nil && !c.Deleted && (p.CanModerate || (v.Username != "" && c.Author.Username == v.Username))
		list = append(list, c)
	}
	if rows.Err() != nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusOK, list)
}

func (h *Handler) createComment(w http.ResponseWriter, r *http.Request) {
	postID, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		Body     string  `json:"body"`
		ParentID *string `json:"parentId"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	req.Body = strings.TrimSpace(req.Body)
	if req.Body == "" || len([]rune(req.Body)) > 2000 {
		httpx.Error(w, http.StatusBadRequest, "bad_body", "Comments are 1 to 2,000 characters.")
		return
	}
	p, err := h.findPost(ctx, v, postID)
	if err != nil || p == nil {
		notFound(w, "Post")
		return
	}
	var postAuthor string
	var communityID *string
	_ = h.DB.QueryRow(ctx, `SELECT author_id::text, community_id::text FROM posts WHERE id = $1::uuid`, postID).Scan(&postAuthor, &communityID)
	if p.CommentsLocked && !p.CanModerate {
		httpx.Error(w, http.StatusForbidden, "comments_locked", "Comments are turned off for this post.")
		return
	}
	if communityID != nil {
		if st := h.memberState(ctx, *communityID, v.ID); st.Restriction != "" {
			httpx.Error(w, http.StatusForbidden, "muted", "The moderators have paused your commenting in this community.")
			return
		}
	}

	var parentAuthor string
	var parent any
	if req.ParentID != nil && *req.ParentID != "" {
		if !uuidRe.MatchString(*req.ParentID) ||
			h.DB.QueryRow(ctx, `SELECT author_id::text FROM comments WHERE id = $1::uuid AND post_id = $2::uuid AND deleted_at IS NULL`,
				*req.ParentID, postID).Scan(&parentAuthor) != nil {
			httpx.Error(w, http.StatusBadRequest, "bad_parent", "The comment you're replying to is gone.")
			return
		}
		parent = *req.ParentID
	}

	var id string
	if err := h.DB.QueryRow(ctx, `
		INSERT INTO comments (post_id, author_id, parent_id, body) VALUES ($1::uuid, $2::uuid, $3::uuid, $4)
		RETURNING id::text`, postID, v.ID, parent, req.Body).Scan(&id); err != nil {
		internalError(w)
		return
	}
	notify.Send(ctx, h.DB, postAuthor, v.ID, postID, "comment", "commented on your post")
	if parentAuthor != "" && parentAuthor != postAuthor {
		notify.Send(ctx, h.DB, parentAuthor, v.ID, postID, "reply", "replied to your comment")
	}
	h.notifyMentions(ctx, req.Body, v.ID, postID, "a comment")
	c, err := scanComment(h.DB.QueryRow(ctx, commentSelect+` AND c.id = $3::uuid`, postID, v.ID, id))
	if err != nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, c)
}

func (h *Handler) deleteComment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	var author string
	var communityID *string
	if err := h.DB.QueryRow(ctx, `SELECT c.author_id::text, p.community_id::text FROM comments c JOIN posts p ON p.id = c.post_id
		WHERE c.id = $1::uuid AND c.deleted_at IS NULL`, id).Scan(&author, &communityID); err != nil {
		notFound(w, "Comment")
		return
	}
	if author != v.ID && !h.canModeratePost(ctx, v, communityID) {
		httpx.Error(w, http.StatusForbidden, "not_yours", "You can only delete your own comments.")
		return
	}
	if _, err := h.DB.Exec(ctx, `UPDATE comments SET deleted_at = now() WHERE id = $1::uuid`, id); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
