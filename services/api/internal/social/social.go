// Package social is the community side of Mirror: profiles, follows, blocks,
// communities, posts, comments, likes, feeds and notifications.
package social

import (
	"context"
	"net/http"
	"regexp"

	"github.com/jackc/pgx/v5/pgxpool"

	"mirror/api/internal/auth"
	"mirror/api/internal/config"
	"mirror/api/internal/httpx"
	"mirror/api/internal/media"
)

type Handler struct {
	DB  *pgxpool.Pool
	Cfg config.Config
	// PickAds returns up to n running ads for this viewer (wired to the ads package in main).
	PickAds func(ctx context.Context, adult bool, n int) []any
	// FindStores searches open stores for the search page (wired to the store package in main).
	FindStores func(ctx context.Context, v *auth.Viewer, q string, n int) ([]any, error)
	// Videos checks video links before a post is saved (Cloudflare R2; off when not set up).
	Videos *media.Video
}

func (h *Handler) Routes(mux *http.ServeMux) {
	req := auth.Require

	mux.HandleFunc("GET /v1/users/{username}", h.getProfile)
	mux.HandleFunc("GET /v1/users/{username}/posts", h.userPosts)
	mux.HandleFunc("GET /v1/users/{username}/communities", h.userCommunities)
	mux.HandleFunc("POST /v1/users/{username}/follow", req(h.follow))
	mux.HandleFunc("DELETE /v1/users/{username}/follow", req(h.unfollow))
	mux.HandleFunc("POST /v1/users/{username}/block", req(h.block))
	mux.HandleFunc("DELETE /v1/users/{username}/block", req(h.unblock))

	mux.HandleFunc("GET /v1/communities", h.listCommunities)
	mux.HandleFunc("POST /v1/communities", req(h.createCommunity))
	mux.HandleFunc("GET /v1/communities/recommended", h.recommendedCommunities)
	mux.HandleFunc("GET /v1/communities/{slug}", h.getCommunity)
	mux.HandleFunc("PATCH /v1/communities/{slug}", req(h.updateCommunity))
	mux.HandleFunc("GET /v1/communities/{slug}/members", req(h.listMembers))
	mux.HandleFunc("POST /v1/communities/{slug}/members/{username}", req(h.memberAction))
	mux.HandleFunc("POST /v1/communities/{slug}/membership", req(h.join))
	mux.HandleFunc("DELETE /v1/communities/{slug}/membership", req(h.leave))
	mux.HandleFunc("GET /v1/communities/{slug}/posts", h.communityPosts)

	mux.HandleFunc("POST /v1/posts", req(h.createPost))
	mux.HandleFunc("GET /v1/posts/{id}", h.getPost)
	mux.HandleFunc("PATCH /v1/posts/{id}", req(h.updatePost))
	mux.HandleFunc("DELETE /v1/posts/{id}", req(h.deletePost))
	mux.HandleFunc("POST /v1/posts/{id}/bookmark", req(h.bookmark))
	mux.HandleFunc("DELETE /v1/posts/{id}/bookmark", req(h.unbookmark))
	mux.HandleFunc("GET /v1/me/bookmarks", req(h.myBookmarks))
	mux.HandleFunc("POST /v1/posts/views", req(h.recordViews))
	mux.HandleFunc("GET /v1/search", h.search)
	mux.HandleFunc("GET /v1/sitemap", h.sitemap)
	mux.HandleFunc("GET /v1/me/content", req(h.getContentSettings))
	mux.HandleFunc("PUT /v1/me/content", req(h.putContentSettings))
	mux.HandleFunc("GET /v1/tags", h.popularTags)
	mux.HandleFunc("GET /v1/tags/{tag}/posts", h.tagPosts)
	mux.HandleFunc("POST /v1/posts/{id}/like", req(h.like))
	mux.HandleFunc("DELETE /v1/posts/{id}/like", req(h.unlike))
	mux.HandleFunc("GET /v1/posts/{id}/comments", h.listComments)
	mux.HandleFunc("POST /v1/posts/{id}/comments", req(h.createComment))
	mux.HandleFunc("DELETE /v1/comments/{id}", req(h.deleteComment))

	mux.HandleFunc("GET /v1/feed/home", req(h.homeFeed))
	mux.HandleFunc("GET /v1/feed/explore", h.exploreFeed)

	mux.HandleFunc("GET /v1/notifications", req(h.listNotifications))
	mux.HandleFunc("POST /v1/notifications/read", req(h.markRead))

	mux.HandleFunc("GET /v1/admin/communities", auth.RequireAdmin(h.adminCommunities))
	mux.HandleFunc("GET /v1/admin/verified", auth.RequireAdmin(h.adminVerified))
	mux.HandleFunc("PUT /v1/admin/users/{username}/verified", auth.RequireAdmin(h.setVerified))
}

// ProfileSummary is how a person appears next to their posts and comments.
type ProfileSummary struct {
	Username    string  `json:"username"`
	DisplayName *string `json:"displayName"`
	AvatarURL   *string `json:"avatarUrl"`
	Verified    *string `json:"verified"` // official | ceo | team | person, or null
}

var uuidRe = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

// pathID returns the {id} path value, or writes 404 when it is not a UUID.
func pathID(w http.ResponseWriter, r *http.Request) (string, bool) {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		httpx.Error(w, http.StatusNotFound, "not_found", "Not found.")
		return "", false
	}
	return id, true
}

// userID looks up an active user by username.
func (h *Handler) userID(ctx context.Context, username string) (string, error) {
	var id string
	err := h.DB.QueryRow(ctx, `
		SELECT u.id::text FROM profiles p JOIN users u ON u.id = p.user_id
		WHERE p.username = $1 AND u.status = 'active'`, username).Scan(&id)
	return id, err
}

// blockedEitherWay reports whether a and b have blocked each other in either direction.
func (h *Handler) blockedEitherWay(ctx context.Context, a, b string) bool {
	var blocked bool
	_ = h.DB.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM blocks WHERE (blocker_id = $1::uuid AND blocked_id = $2::uuid)
		                                       OR (blocker_id = $2::uuid AND blocked_id = $1::uuid))`, a, b).Scan(&blocked)
	return blocked
}

func internalError(w http.ResponseWriter) {
	httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
}

func notFound(w http.ResponseWriter, what string) {
	httpx.Error(w, http.StatusNotFound, "not_found", what+" not found.")
}

func cursorArgs(c *httpx.Cursor) (any, any) {
	if c == nil {
		return nil, nil
	}
	return c.Time, c.ID
}
