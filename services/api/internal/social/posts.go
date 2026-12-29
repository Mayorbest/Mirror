package social

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/httpx"
	"mirror/api/internal/media"
	"mirror/api/internal/notify"
)

type CommunityRef struct {
	Slug       string `json:"slug"`
	Name       string `json:"name"`
	Visibility string `json:"visibility"`
}

type Post struct {
	ID               string         `json:"id"`
	Author           ProfileSummary `json:"author"`
	Community        *CommunityRef  `json:"community"`
	Body             string         `json:"body"`
	Media            []string       `json:"media"`
	Tags             []string       `json:"tags"`
	Quote            *Post          `json:"quote,omitempty"`
	IsQuote          bool           `json:"isQuote"`
	QuoteUnavailable bool           `json:"quoteUnavailable"`
	LikeCount        int            `json:"likeCount"`
	CommentCount     int            `json:"commentCount"`
	QuoteCount       int            `json:"quoteCount"`
	LikedByMe        bool           `json:"likedByMe"`
	BookmarkedByMe   bool           `json:"bookmarkedByMe"`
	CommentsLocked   bool           `json:"commentsLocked"`
	Sensitive        bool           `json:"sensitive"` // "revealing content": hidden from younger viewers, never blurred
	ViewCount        *int           `json:"viewCount"` // only filled in for the author
	Indexable        bool           `json:"indexable"` // may appear on Google: adult author, public, not revealing
	Video            *PostVideo     `json:"video"`     // a post has photos or one video, never both
	CanQuote         bool           `json:"canQuote"`
	CanModerate      bool           `json:"canModerate"` // community moderator/owner or site admin
	IsMine           bool           `json:"isMine"`
	CreatedAt        time.Time      `json:"createdAt"`

	quoteOf *string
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
// signed-out visitors, private communities from non-members, anyone
// blocked in either direction, and revealing posts from people who
// shouldn't see them (see revealingFilter).
const postQuery = `
SELECT p.id::text, p.body, p.media, p.tags, p.quote_of::text, p.is_quote, p.comments_locked,
       p.like_count, p.comment_count, p.quote_count, p.created_at,
       pr.username::text, pr.display_name, pr.avatar_url, pr.verified,
       c.slug::text, c.name, c.visibility, c.allow_quotes,
       EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = $1::uuid),
       EXISTS (SELECT 1 FROM bookmarks bm WHERE bm.post_id = p.id AND bm.user_id = $1::uuid),
       (SELECT m.role FROM memberships m WHERE m.community_id = c.id AND m.user_id = $1::uuid AND m.status = 'active'),
       COALESCE(p.author_id = $1::uuid, false), p.sensitive, p.view_count,
       COALESCE(u.date_of_birth <= current_date - interval '18 years' AND NOT p.sensitive
        AND (c.id IS NULL OR (c.visibility = 'public' AND c.min_age = 13)), false),
       p.video_url, p.video_poster, p.video_seconds
FROM posts p
JOIN users u     ON u.id = p.author_id AND u.status = 'active'
JOIN profiles pr ON pr.user_id = p.author_id
LEFT JOIN communities c ON c.id = p.community_id
WHERE p.deleted_at IS NULL
  AND (c.id IS NULL OR c.min_age <= $2)
  AND (c.id IS NULL OR c.visibility = 'public'
       OR EXISTS (SELECT 1 FROM memberships m WHERE m.community_id = c.id AND m.user_id = $1::uuid AND m.status = 'active'))
  AND NOT EXISTS (SELECT 1 FROM blocks b
                  WHERE (b.blocker_id = $1::uuid AND b.blocked_id = p.author_id)
                     OR (b.blocker_id = p.author_id AND b.blocked_id = $1::uuid))
  AND ($3::timestamptz IS NULL OR (p.created_at, p.id) < ($3::timestamptz, $4::uuid))
` + revealingFilter

// revealingFilter: posts tagged "revealing content" are never blurred, only left out.
// Shown to their author always; to adults unless they switched them off; to
// 16-17s only if they switched them on; never to under-16s or signed-out visitors.
const revealingFilter = `
  AND (NOT p.sensitive OR p.author_id = $1::uuid OR EXISTS (
        SELECT 1 FROM users vu WHERE vu.id = $1::uuid AND (
             (vu.date_of_birth <= current_date - interval '18 years' AND COALESCE(vu.show_revealing, true))
          OR (vu.date_of_birth <= current_date - interval '16 years' AND vu.show_revealing))))
`

// listPosts runs postQuery plus `extra` (which may use $5 and up) and returns one
// page, with quoted posts filled in.
func (h *Handler) listPosts(ctx context.Context, v *auth.Viewer, extra string, extraArgs []any, cursor *httpx.Cursor, limit int) ([]Post, *string, error) {
	posts, next, err := h.queryPosts(ctx, v, extra, extraArgs, cursor, limit)
	if err != nil {
		return nil, nil, err
	}
	return posts, next, h.attachQuotes(ctx, v, posts)
}

func (h *Handler) queryPosts(ctx context.Context, v *auth.Viewer, extra string, extraArgs []any, cursor *httpx.Cursor, limit int) ([]Post, *string, error) {
	ct, cid := cursorArgs(cursor)
	args := append([]any{auth.ID(v), auth.AgeCap(v), ct, cid}, extraArgs...)
	sql := postQuery + extra + fmt.Sprintf("\nORDER BY p.created_at DESC, p.id DESC LIMIT $%d", len(args)+1)
	args = append(args, limit+1)
	return h.runPosts(ctx, v, sql, args, limit)
}

// runPosts runs a query built on postQuery that asks for limit+1 rows, and returns
// up to limit posts plus a newest-first cursor for the next page.
func (h *Handler) runPosts(ctx context.Context, v *auth.Viewer, sql string, args []any, limit int) ([]Post, *string, error) {
	rows, err := h.DB.Query(ctx, sql, args...)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	posts := []Post{}
	for rows.Next() {
		var p Post
		var slug, name, visibility, myRole *string
		var allowQuotes *bool
		var views int
		var vURL, vPoster *string
		var vSeconds *int
		if err := rows.Scan(&p.ID, &p.Body, &p.Media, &p.Tags, &p.quoteOf, &p.IsQuote, &p.CommentsLocked,
			&p.LikeCount, &p.CommentCount, &p.QuoteCount, &p.CreatedAt,
			&p.Author.Username, &p.Author.DisplayName, &p.Author.AvatarURL, &p.Author.Verified,
			&slug, &name, &visibility, &allowQuotes,
			&p.LikedByMe, &p.BookmarkedByMe, &myRole, &p.IsMine, &p.Sensitive, &views, &p.Indexable, &vURL, &vPoster, &vSeconds); err != nil {
			return nil, nil, err
		}
		if slug != nil && name != nil && visibility != nil {
			p.Community = &CommunityRef{Slug: *slug, Name: *name, Visibility: *visibility}
		}
		if p.IsMine {
			p.ViewCount = &views
		}
		if vURL != nil {
			p.Video = &PostVideo{URL: h.Videos.PlayURL(*vURL), Poster: vPoster}
			if vSeconds != nil {
				p.Video.Seconds = *vSeconds
			}
		}
		if p.Media == nil {
			p.Media = []string{}
		}
		if p.Tags == nil {
			p.Tags = []string{}
		}
		// Private community posts can't be quoted: the quote would show them outside.
		p.CanQuote = v != nil && (p.Community == nil || (*visibility == "public" && allowQuotes != nil && *allowQuotes))
		p.CanModerate = v != nil && (v.IsAdmin() || (myRole != nil && (*myRole == "owner" || *myRole == "moderator")))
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

// attachQuotes fills in the quoted post of each quote, one level deep. A quoted
// post the viewer can't see (removed, blocked, private) shows as unavailable.
func (h *Handler) attachQuotes(ctx context.Context, v *auth.Viewer, posts []Post) error {
	ids := []string{}
	for _, p := range posts {
		if p.quoteOf != nil {
			ids = append(ids, *p.quoteOf)
		}
	}
	if len(ids) == 0 {
		for i := range posts {
			posts[i].QuoteUnavailable = posts[i].IsQuote
		}
		return nil
	}
	quoted, _, err := h.queryPosts(ctx, v, "AND p.id = ANY($5::uuid[])", []any{ids}, nil, len(ids))
	if err != nil {
		return err
	}
	byID := make(map[string]*Post, len(quoted))
	for i := range quoted {
		quoted[i].QuoteUnavailable = quoted[i].IsQuote && quoted[i].quoteOf == nil
		byID[quoted[i].ID] = &quoted[i]
	}
	for i := range posts {
		if posts[i].quoteOf != nil {
			posts[i].Quote = byID[*posts[i].quoteOf]
		}
		posts[i].QuoteUnavailable = posts[i].IsQuote && posts[i].Quote == nil
	}
	return nil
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
		slog.Error("list posts", "err", err)
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusOK, PostPage{Items: posts, NextCursor: next})
}

// ---------------------------------------------------------------- tags and mentions

var (
	tagRe      = regexp.MustCompile(`^[a-z0-9_]{1,30}$`)
	hashtagRe  = regexp.MustCompile(`(?:^|[^\p{L}\p{N}_&/])#([\p{L}\p{N}_]{1,30})`)
	mentionRe  = regexp.MustCompile(`(?:^|[^\p{L}\p{N}_@./])@([a-zA-Z0-9_.-]{3,40})`) // people (@ada_k) and stores (@mayor-wears)
	maxTags    = 5
	maxMention = 10
)

// cleanTag turns "#FYB" into "fyb". It returns "" when the tag isn't usable.
func cleanTag(t string) string {
	t = strings.ToLower(strings.TrimPrefix(strings.TrimSpace(t), "#"))
	if !tagRe.MatchString(t) {
		return ""
	}
	return t
}

// collectTags merges the tags someone picked with #hashtags written in the post,
// keeping the first five distinct ones.
func collectTags(picked []string, body string) []string {
	out := []string{}
	seen := map[string]bool{}
	add := func(t string) {
		if t = cleanTag(t); t != "" && !seen[t] && len(out) < maxTags {
			seen[t] = true
			out = append(out, t)
		}
	}
	for _, t := range picked {
		add(t)
	}
	for _, m := range hashtagRe.FindAllStringSubmatch(body, -1) {
		add(m[1])
	}
	return out
}

// mentionedUsernames returns the distinct @names in text, up to ten: usernames, or store
// link names (which may have hyphens). A person's username wins when both match.
func mentionedUsernames(text string) []string {
	out := []string{}
	seen := map[string]bool{}
	for _, m := range mentionRe.FindAllStringSubmatch(text, -1) {
		u := strings.ToLower(strings.TrimRight(m[1], ".-"))
		if len(u) >= 3 && !seen[u] && len(out) < maxMention {
			seen[u] = true
			out = append(out, u)
		}
	}
	return out
}

// notifyMentions tells each person @mentioned in text, skipping anyone blocked
// either way and, for private communities, anyone who isn't a member (they
// couldn't open the post).
func (h *Handler) notifyMentions(ctx context.Context, text, actorID, postID, where string) {
	names := mentionedUsernames(text)
	if len(names) == 0 {
		return
	}
	rows, err := h.DB.Query(ctx, `
		SELECT u.id::text FROM profiles pr JOIN users u ON u.id = pr.user_id AND u.status = 'active'
		JOIN posts p ON p.id = $3::uuid
		LEFT JOIN communities c ON c.id = p.community_id
		WHERE pr.username = ANY($1::citext[]) AND u.id <> $2::uuid
		  AND (c.id IS NULL OR c.min_age <= CASE WHEN u.date_of_birth <= current_date - interval '18 years' THEN 18 ELSE 13 END)
		  AND (c.id IS NULL OR c.visibility = 'public'
		       OR EXISTS (SELECT 1 FROM memberships m WHERE m.community_id = c.id AND m.user_id = u.id AND m.status = 'active'))
		  AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = u.id AND b.blocked_id = $2::uuid)
		                                           OR (b.blocker_id = $2::uuid AND b.blocked_id = u.id))`,
		names, actorID, postID)
	if err != nil {
		slog.Error("mentions", "err", err)
		return
	}
	ids := []string{}
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			ids = append(ids, id)
		}
	}
	rows.Close()
	for _, id := range ids {
		notify.Send(ctx, h.DB, id, actorID, postID, "mention", "mentioned you in "+where)
	}

	// @store-name: tell the store's owner (unless a person has that username, or the owner wrote it).
	rows, err = h.DB.Query(ctx, `
		SELECT s.owner_id::text, s.name FROM stores s JOIN users u ON u.id = s.owner_id AND u.status = 'active'
		WHERE s.slug = ANY($1::citext[]) AND s.status = 'active' AND s.owner_id <> $2::uuid
		  AND NOT EXISTS (SELECT 1 FROM profiles pr WHERE pr.username = s.slug)
		  AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = s.owner_id AND b.blocked_id = $2::uuid)
		                                           OR (b.blocker_id = $2::uuid AND b.blocked_id = s.owner_id))`,
		names, actorID)
	if err != nil {
		slog.Error("store mentions", "err", err)
		return
	}
	type ownerStore struct{ owner, name string }
	stores := []ownerStore{}
	for rows.Next() {
		var o ownerStore
		if rows.Scan(&o.owner, &o.name) == nil {
			stores = append(stores, o)
		}
	}
	rows.Close()
	for _, o := range stores {
		notify.Send(ctx, h.DB, o.owner, actorID, postID, "mention", "mentioned your store "+o.name+" in "+where)
	}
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

// PostVideo is a post's video, stored in Cloudflare R2.
type PostVideo struct {
	URL     string  `json:"url"`
	Poster  *string `json:"poster"` // a still from the video, shown before it plays
	Seconds int     `json:"seconds"`
}

func (h *Handler) createPost(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Body      string   `json:"body"`
		Media     []string `json:"media"`
		Community string   `json:"community"`
		Tags      []string `json:"tags"`
		QuoteOf   string   `json:"quoteOf"`
		Sensitive bool     `json:"sensitive"`
		Video     *struct {
			URL     string `json:"url"`
			Poster  string `json:"poster"`
			Seconds int    `json:"seconds"`
		} `json:"video"`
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
	case len(req.Tags) > 20:
		httpx.Error(w, http.StatusBadRequest, "too_many_tags", "Add up to 5 tags.")
		return
	case req.Body == "" && len(req.Media) == 0 && req.Video == nil && req.QuoteOf == "":
		httpx.Error(w, http.StatusBadRequest, "empty", "Write something or add a photo.")
		return
	case req.Video != nil && len(req.Media) > 0:
		httpx.Error(w, http.StatusBadRequest, "video_and_photos", "A post can have photos or one video, not both.")
		return
	}
	var videoURL, videoPoster *string
	var videoSeconds *int
	if req.Video != nil {
		if req.Video.Seconds < 1 || req.Video.Seconds > media.MaxVideoSeconds {
			httpx.Error(w, http.StatusBadRequest, "video_too_long", "Videos can be up to 60 seconds.")
			return
		}
		if req.Video.Poster != "" && !media.Allowed(h.Cfg.MediaPrefixes(), req.Video.Poster) {
			httpx.Error(w, http.StatusBadRequest, "bad_media", "Upload the video's cover image first.")
			return
		}
		if msg := h.Videos.CheckVideo(ctx, v.ID, req.Video.URL); msg != "" {
			httpx.Error(w, http.StatusBadRequest, "bad_video", msg)
			return
		}
		videoURL, videoSeconds = &req.Video.URL, &req.Video.Seconds
		if req.Video.Poster != "" {
			videoPoster = &req.Video.Poster
		}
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
	tags := collectTags(req.Tags, req.Body)

	var quoteOf any
	if req.QuoteOf != "" {
		if !uuidRe.MatchString(req.QuoteOf) {
			notFound(w, "Post")
			return
		}
		q, err := h.findPost(ctx, v, req.QuoteOf)
		if err != nil {
			internalError(w)
			return
		}
		if q == nil {
			notFound(w, "Post")
			return
		}
		if !q.CanQuote {
			httpx.Error(w, http.StatusForbidden, "no_quotes", "This post can't be quoted.")
			return
		}
		quoteOf = q.ID
	}

	var communityID any
	if req.Community != "" {
		c, err := h.communityBySlug(ctx, v, req.Community)
		if err != nil {
			notFound(w, "Community")
			return
		}
		st := h.memberState(ctx, c.ID, v.ID)
		switch {
		case st.Restriction == "ban":
			httpx.Error(w, http.StatusForbidden, "banned", "You can't post in this community.")
			return
		case st.Restriction == "mute":
			httpx.Error(w, http.StatusForbidden, "muted", "The moderators have paused your posting in this community.")
			return
		case c.Visibility == "private" && st.Status != "active":
			httpx.Error(w, http.StatusForbidden, "members_only", "Join this community before posting.")
			return
		case c.Posting == "moderators" && !st.isModerator() && !v.IsAdmin():
			httpx.Error(w, http.StatusForbidden, "announcements_only", "Only the community's admins can post here.")
			return
		}
		communityID = c.ID
		if c.Visibility == "public" && st.Status == "" {
			// Posting in a public community joins it.
			_, _ = h.DB.Exec(ctx, `INSERT INTO memberships (community_id, user_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, c.ID, v.ID)
		}
	}

	var id string
	if err := h.DB.QueryRow(ctx, `
		INSERT INTO posts (author_id, community_id, body, media, tags, quote_of, is_quote, sensitive, video_url, video_poster, video_seconds)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid, $6::uuid IS NOT NULL, $7, $8, $9, $10)
		RETURNING id::text`, v.ID, communityID, req.Body, req.Media, tags, quoteOf, req.Sensitive, videoURL, videoPoster, videoSeconds).Scan(&id); err != nil {
		slog.Error("create post", "err", err)
		internalError(w)
		return
	}
	if quoteOf != nil {
		var quotedAuthor string
		_ = h.DB.QueryRow(ctx, `SELECT author_id::text FROM posts WHERE id = $1::uuid`, quoteOf).Scan(&quotedAuthor)
		notify.Send(ctx, h.DB, quotedAuthor, v.ID, id, "quote", "quoted your post")
	}
	h.notifyMentions(ctx, req.Body, v.ID, id, "a post")

	p, err := h.findPost(ctx, v, id)
	if err != nil || p == nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, p)
}

// postForModeration loads what's needed to decide who may change a post.
func (h *Handler) postForModeration(ctx context.Context, id string) (author string, communityID *string, err error) {
	err = h.DB.QueryRow(ctx, `SELECT author_id::text, community_id::text FROM posts WHERE id = $1::uuid AND deleted_at IS NULL`, id).
		Scan(&author, &communityID)
	return
}

func (h *Handler) canModeratePost(ctx context.Context, v *auth.Viewer, communityID *string) bool {
	if v.IsAdmin() {
		return true
	}
	return communityID != nil && h.memberState(ctx, *communityID, v.ID).isModerator()
}

// updatePost lets the author, a community moderator or a site admin turn comments off or on.
func (h *Handler) updatePost(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var req struct {
		CommentsLocked *bool `json:"commentsLocked"`
		Sensitive      *bool `json:"sensitive"` // the author or a moderator can add or remove the tag
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	author, communityID, err := h.postForModeration(ctx, id)
	if err != nil {
		notFound(w, "Post")
		return
	}
	if author != v.ID && !h.canModeratePost(ctx, v, communityID) {
		httpx.Error(w, http.StatusForbidden, "not_allowed", "Only the author or the community's admins can change this post.")
		return
	}
	if req.CommentsLocked != nil {
		if _, err := h.DB.Exec(ctx, `UPDATE posts SET comments_locked = $2 WHERE id = $1::uuid`, id, *req.CommentsLocked); err != nil {
			internalError(w)
			return
		}
	}
	if req.Sensitive != nil {
		if _, err := h.DB.Exec(ctx, `UPDATE posts SET sensitive = $2 WHERE id = $1::uuid`, id, *req.Sensitive); err != nil {
			internalError(w)
			return
		}
		if author != v.ID && *req.Sensitive {
			notify.Send(ctx, h.DB, author, "", id, "system", "A moderator marked your post as revealing content, so younger members won't see it. Please add the tag yourself next time.")
		}
	}
	p, err := h.findPost(ctx, v, id)
	if err != nil || p == nil {
		notFound(w, "Post")
		return
	}
	httpx.JSON(w, http.StatusOK, p)
}

func (h *Handler) deletePost(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	author, communityID, err := h.postForModeration(ctx, id)
	if err != nil {
		notFound(w, "Post")
		return
	}
	if author != v.ID && !h.canModeratePost(ctx, v, communityID) {
		httpx.Error(w, http.StatusForbidden, "not_yours", "You can only delete your own posts.")
		return
	}
	var removedBy any
	if author != v.ID {
		removedBy = v.ID
	}
	if _, err := h.DB.Exec(ctx, `UPDATE posts SET deleted_at = now(), removed_by = $2::uuid WHERE id = $1::uuid`, id, removedBy); err != nil {
		internalError(w)
		return
	}
	if author != v.ID && communityID != nil && !v.IsAdmin() {
		var name string
		_ = h.DB.QueryRow(ctx, `SELECT name FROM communities WHERE id = $1::uuid`, *communityID).Scan(&name)
		notify.SendCommunity(ctx, h.DB, author, "", *communityID, "community", "The moderators of "+name+" removed one of your posts.")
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
	p, err := h.findPost(ctx, v, id)
	if err != nil {
		internalError(w)
		return
	}
	if p == nil { // missing or hidden from this viewer
		notFound(w, "Post")
		return
	}
	tag, err := h.DB.Exec(ctx, `INSERT INTO post_likes (post_id, user_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, id, v.ID)
	if err != nil {
		internalError(w)
		return
	}
	if tag.RowsAffected() == 1 {
		var author string
		_ = h.DB.QueryRow(ctx, `SELECT author_id::text FROM posts WHERE id = $1::uuid`, id).Scan(&author)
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

func (h *Handler) bookmark(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	if p, err := h.findPost(ctx, v, id); err != nil || p == nil {
		notFound(w, "Post")
		return
	}
	if _, err := h.DB.Exec(ctx, `INSERT INTO bookmarks (user_id, post_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, v.ID, id); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) unbookmark(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if _, err := h.DB.Exec(r.Context(), `DELETE FROM bookmarks WHERE user_id = $1::uuid AND post_id = $2::uuid`, auth.ViewerFrom(r.Context()).ID, id); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// myBookmarks lists saved posts, newest post first. Only the owner can see them.
func (h *Handler) myBookmarks(w http.ResponseWriter, r *http.Request) {
	h.writePage(w, r, `AND EXISTS (SELECT 1 FROM bookmarks s WHERE s.post_id = p.id AND s.user_id = $1::uuid)`)
}

func (h *Handler) tagPosts(w http.ResponseWriter, r *http.Request) {
	tag := cleanTag(r.PathValue("tag"))
	if tag == "" {
		notFound(w, "Tag")
		return
	}
	h.writePage(w, r, `AND $5 = ANY(p.tags)`, tag)
}

type TagCount struct {
	Tag   string `json:"tag"`
	Count int    `json:"count"`
}

// popularTags suggests tags for the composer: the most used in public posts in the
// last 30 days, optionally starting with ?q=.
func (h *Handler) popularTags(w http.ResponseWriter, r *http.Request) {
	q := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(r.URL.Query().Get("q")), "#"))
	if q != "" && cleanTag(q) == "" {
		httpx.JSON(w, http.StatusOK, []TagCount{})
		return
	}
	rows, err := h.DB.Query(r.Context(), `
		SELECT t, count(*)::int FROM posts p
		LEFT JOIN communities c ON c.id = p.community_id
		CROSS JOIN LATERAL unnest(p.tags) AS t
		WHERE p.deleted_at IS NULL AND p.created_at > now() - interval '30 days'
		  AND (c.id IS NULL OR (c.visibility = 'public' AND c.min_age <= $2))
		  AND ($1 = '' OR t LIKE $1 || '%')
		GROUP BY t ORDER BY count(*) DESC, t LIMIT 20`, q, auth.AgeCap(auth.ViewerFrom(r.Context())))
	if err != nil {
		internalError(w)
		return
	}
	defer rows.Close()
	out := []TagCount{}
	for rows.Next() {
		var t TagCount
		if rows.Scan(&t.Tag, &t.Count) == nil {
			out = append(out, t)
		}
	}
	httpx.JSON(w, http.StatusOK, out)
}
