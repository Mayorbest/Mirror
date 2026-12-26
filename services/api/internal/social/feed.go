package social

import (
	"net/http"

	"mirror/api/internal/auth"
	"mirror/api/internal/httpx"
)

// FeedItem is a post or a sponsored ad.
type FeedItem struct {
	Kind string `json:"kind"` // post | ad
	Post *Post  `json:"post,omitempty"`
	Ad   any    `json:"ad,omitempty"`
}

type FeedPage struct {
	Items      []FeedItem `json:"items"`
	NextCursor *string    `json:"nextCursor"`
}

// adEvery: one sponsored item after every 6 posts.
const adEvery = 6

// Home "Following": people you follow, communities you joined, and your own posts.
const followingFilter = `
  AND (p.author_id = $1::uuid
       OR p.author_id IN (SELECT followee_id FROM follows WHERE follower_id = $1::uuid)
       OR p.community_id IN (SELECT community_id FROM memberships WHERE user_id = $1::uuid AND status = 'active'))`

// Home "All" for teens: every community post they're allowed to see, plus people
// they follow and their own posts. Profile posts from strangers stay out of teens' feeds.
const teenAllFilter = `
  AND (p.community_id IS NOT NULL
       OR p.author_id = $1::uuid
       OR p.author_id IN (SELECT followee_id FROM follows WHERE follower_id = $1::uuid))`

// Explore for teens and signed-out visitors: community posts only (the age cap in
// postQuery already hides 18+ communities). Adults see everything public.
const teenExploreFilter = `
  AND p.community_id IS NOT NULL`

// homeFeed: ?scope=all (default) shows every post the viewer may see;
// ?scope=following narrows it to people and communities they follow.
func (h *Handler) homeFeed(w http.ResponseWriter, r *http.Request) {
	v := auth.ViewerFrom(r.Context())
	switch {
	case r.URL.Query().Get("scope") == "following":
		h.writeFeed(w, r, followingFilter, feedNewest) // Following stays newest first
	case v.IsAdult():
		h.writeFeed(w, r, "", feedMixedHome)
	default:
		h.writeFeed(w, r, teenAllFilter, feedMixedHome)
	}
}

func (h *Handler) exploreFeed(w http.ResponseWriter, r *http.Request) {
	v := auth.ViewerFrom(r.Context())
	if v != nil && v.IsAdult() {
		h.writeFeed(w, r, "", feedMixed)
		return
	}
	h.writeFeed(w, r, teenExploreFilter, feedMixed)
}

type feedOrder int

const (
	feedNewest    feedOrder = iota
	feedMixed               // freshness + engagement + a little randomness (see ranked.go)
	feedMixedHome           // the same, with a boost for people and communities you follow
)

func (h *Handler) writeFeed(w http.ResponseWriter, r *http.Request, extra string, order feedOrder) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	var posts []Post
	var next *string
	var err error
	if order == feedNewest {
		var cursor *httpx.Cursor
		if cursor, err = httpx.DecodeCursor(r.URL.Query().Get("cursor")); err == nil {
			posts, next, err = h.listPosts(ctx, v, extra, nil, cursor, pageSize)
		}
	} else {
		posts, next, err = h.rankedPosts(ctx, v, extra, order == feedMixedHome, r.URL.Query().Get("cursor"), pageSize)
	}
	if err != nil && err.Error() == "bad cursor" {
		httpx.Error(w, http.StatusBadRequest, "bad_cursor", "That page link is not valid.")
		return
	}
	if err != nil {
		internalError(w)
		return
	}

	var ads []any
	if h.PickAds != nil && len(posts) >= adEvery {
		ads = h.PickAds(ctx, v != nil && v.IsAdult(), len(posts)/adEvery)
	}
	items := make([]FeedItem, 0, len(posts)+len(ads))
	for i := range posts {
		items = append(items, FeedItem{Kind: "post", Post: &posts[i]})
		if (i+1)%adEvery == 0 && len(ads) > 0 {
			items = append(items, FeedItem{Kind: "ad", Ad: ads[0]})
			ads = ads[1:]
		}
	}
	httpx.JSON(w, http.StatusOK, FeedPage{Items: items, NextCursor: next})
}
