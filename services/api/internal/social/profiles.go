package social

import (
	"net/http"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/httpx"
	"mirror/api/internal/notify"
)

type Profile struct {
	ProfileSummary
	Bio                *string   `json:"bio"`
	Instagram          *string   `json:"instagram"`
	XHandle            *string   `json:"xHandle"`
	TikTok             *string   `json:"tiktok"`
	BannerURL          *string   `json:"bannerUrl"`
	Pronouns           *string   `json:"pronouns"`
	Location           *string   `json:"location"`
	Website            *string   `json:"website"`
	Currently          *string   `json:"currently"`
	OpenForCommissions bool      `json:"openForCommissions"`
	Badges             []string  `json:"badges"`
	Communities        int       `json:"communities"`
	Followers          int       `json:"followers"`
	Following          int       `json:"following"`
	Posts              int       `json:"posts"`
	IsFollowing        bool      `json:"isFollowing"`
	IsBlocked          bool      `json:"isBlocked"`
	IsMe               bool      `json:"isMe"`
	StoreSlug          *string   `json:"storeSlug"` // shown as the Store tab when the store is open
	Indexable          bool      `json:"indexable"` // may appear on Google: adult, active account
	CreatedAt          time.Time `json:"createdAt"`
}

func username(r *http.Request) string { return strings.ToLower(r.PathValue("username")) }

func (h *Handler) getProfile(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	var p Profile
	var id string
	var blockedMe bool
	err := h.DB.QueryRow(ctx, `
		SELECT u.id::text, pr.username::text, pr.display_name, pr.avatar_url, pr.verified, pr.bio, pr.instagram, u.created_at,
		       pr.x_handle, pr.tiktok, pr.banner_url, pr.pronouns, pr.location, pr.website, pr.currently,
		       pr.open_for_commissions, pr.badges,
		       (SELECT count(*) FROM memberships m JOIN communities c ON c.id = m.community_id
		         WHERE m.user_id = u.id AND m.status = 'active' AND c.visibility = 'public' AND c.min_age <= $3)::int,
		       (SELECT count(*) FROM follows WHERE followee_id = u.id)::int,
		       (SELECT count(*) FROM follows WHERE follower_id = u.id)::int,
		       (SELECT count(*) FROM posts p LEFT JOIN communities c ON c.id = p.community_id
		         WHERE p.author_id = u.id AND p.deleted_at IS NULL AND (c.id IS NULL OR c.visibility = 'public'))::int,
		       EXISTS (SELECT 1 FROM follows WHERE follower_id = $2::uuid AND followee_id = u.id),
		       EXISTS (SELECT 1 FROM blocks  WHERE blocker_id  = $2::uuid AND blocked_id  = u.id),
		       EXISTS (SELECT 1 FROM blocks  WHERE blocker_id  = u.id     AND blocked_id  = $2::uuid),
		       (SELECT st.slug::text FROM stores st WHERE st.owner_id = u.id
		         AND (st.status = 'active' OR st.owner_id = $2::uuid)),
		       u.date_of_birth <= current_date - interval '18 years'
		FROM users u JOIN profiles pr ON pr.user_id = u.id
		WHERE pr.username = $1 AND u.status = 'active'`, username(r), auth.ID(v), auth.AgeCap(v),
	).Scan(&id, &p.Username, &p.DisplayName, &p.AvatarURL, &p.Verified, &p.Bio, &p.Instagram, &p.CreatedAt,
		&p.XHandle, &p.TikTok, &p.BannerURL, &p.Pronouns, &p.Location, &p.Website, &p.Currently,
		&p.OpenForCommissions, &p.Badges, &p.Communities,
		&p.Followers, &p.Following, &p.Posts, &p.IsFollowing, &p.IsBlocked, &blockedMe, &p.StoreSlug, &p.Indexable)
	if err != nil || blockedMe {
		notFound(w, "Profile")
		return
	}
	p.IsMe = v != nil && v.ID == id
	if p.Badges == nil {
		p.Badges = []string{}
	}
	httpx.JSON(w, http.StatusOK, p)
}

// userPosts: ?media=1 keeps only posts with photos (the profile's Media tab).
func (h *Handler) userPosts(w http.ResponseWriter, r *http.Request) {
	id, err := h.userID(r.Context(), username(r))
	if err != nil {
		notFound(w, "Profile")
		return
	}
	extra := "AND p.author_id = $5::uuid"
	if r.URL.Query().Get("media") == "1" {
		extra += " AND (cardinality(p.media) > 0 OR p.video_url IS NOT NULL)"
	}
	h.writePage(w, r, extra, id)
}

// userCommunities lists the public communities someone belongs to.
func (h *Handler) userCommunities(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	id, err := h.userID(ctx, username(r))
	if err != nil || (v != nil && h.blockedEitherWay(ctx, v.ID, id)) {
		notFound(w, "Profile")
		return
	}
	list, err := h.queryCommunities(ctx, v, `
		  AND c.visibility = 'public'
		  AND EXISTS (SELECT 1 FROM memberships um WHERE um.community_id = c.id AND um.user_id = $3::uuid AND um.status = 'active')
		ORDER BY c.member_count DESC, c.name LIMIT 100`, id)
	if err != nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusOK, list)
}

// target resolves {username} for follow/block, refusing yourself.
func (h *Handler) target(w http.ResponseWriter, r *http.Request) (string, bool) {
	v := auth.ViewerFrom(r.Context())
	id, err := h.userID(r.Context(), username(r))
	if err != nil {
		notFound(w, "Profile")
		return "", false
	}
	if id == v.ID {
		httpx.Error(w, http.StatusBadRequest, "self", "You can't do that to your own account.")
		return "", false
	}
	return id, true
}

func (h *Handler) follow(w http.ResponseWriter, r *http.Request) {
	id, ok := h.target(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	if h.blockedEitherWay(ctx, v.ID, id) {
		httpx.Error(w, http.StatusForbidden, "blocked", "You can't follow this account.")
		return
	}
	tag, err := h.DB.Exec(ctx, `INSERT INTO follows (follower_id, followee_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, v.ID, id)
	if err != nil {
		internalError(w)
		return
	}
	if tag.RowsAffected() == 1 {
		notify.Send(ctx, h.DB, id, v.ID, "", "follow", "started following you")
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) unfollow(w http.ResponseWriter, r *http.Request) {
	id, ok := h.target(w, r)
	if !ok {
		return
	}
	if _, err := h.DB.Exec(r.Context(), `DELETE FROM follows WHERE follower_id = $1::uuid AND followee_id = $2::uuid`, auth.ViewerFrom(r.Context()).ID, id); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) block(w http.ResponseWriter, r *http.Request) {
	id, ok := h.target(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	me := auth.ViewerFrom(ctx).ID
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		internalError(w)
		return
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	_, err1 := tx.Exec(ctx, `INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, me, id)
	_, err2 := tx.Exec(ctx, `DELETE FROM follows WHERE (follower_id = $1::uuid AND followee_id = $2::uuid) OR (follower_id = $2::uuid AND followee_id = $1::uuid)`, me, id)
	if err1 != nil || err2 != nil || tx.Commit(ctx) != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) unblock(w http.ResponseWriter, r *http.Request) {
	id, ok := h.target(w, r)
	if !ok {
		return
	}
	if _, err := h.DB.Exec(r.Context(), `DELETE FROM blocks WHERE blocker_id = $1::uuid AND blocked_id = $2::uuid`, auth.ViewerFrom(r.Context()).ID, id); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
