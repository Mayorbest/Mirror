package social

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"strconv"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/httpx"
)

// Mixed feeds (Home "All" and Explore): instead of newest-first, posts from the last
// rankDays are ordered by a score that blends freshness and engagement, with a dash
// of randomness so every refresh looks a little different. When the mixed posts run
// out, the feed carries on with older posts, newest first.
//
//	engagement = likes + 2×comments + 3×quotes + views/20
//	score      = (engagement + 2) / (hours old + 2)^1.3 × random(0.6 to 1.4) × boost
//
// A brand-new post starts with a small head start; a post people engage with keeps
// rising; old posts slowly sink. On Home, posts from people you follow and
// communities you joined get a 1.5× boost.
const rankDays = 30

func rankScore(boostFollowing bool) string {
	boost := "1"
	if boostFollowing {
		boost = `CASE WHEN p.author_id IN (SELECT followee_id FROM follows WHERE follower_id = $1::uuid)
		           OR p.community_id IN (SELECT community_id FROM memberships WHERE user_id = $1::uuid AND status = 'active')
		          THEN 1.5 ELSE 1 END`
	}
	return `((p.like_count + 2 * p.comment_count + 3 * p.quote_count + p.view_count / 20.0 + 2)
	   / power(extract(epoch FROM now() - p.created_at) / 3600 + 2, 1.3)
	   * (0.6 + 0.8 * ((hashtext(%s || p.id::text)::bigint + 2147483648) / 4294967295.0))
	   * ` + boost + `)`
}

// rankedCursor is "r.<seed>.<offset>.<window start unix>", base64'd so it looks like any other cursor.
type rankedCursor struct {
	Seed   string
	Offset int
	Start  time.Time
}

func (c rankedCursor) encode() string {
	raw := fmt.Sprintf("r.%s.%d.%d", c.Seed, c.Offset, c.Start.Unix())
	return base64.RawURLEncoding.EncodeToString([]byte(raw))
}

// decodeRanked returns ok=false when s isn't a mixed-feed cursor (it may be a normal one).
func decodeRanked(s string) (rankedCursor, bool) {
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return rankedCursor{}, false
	}
	parts := strings.Split(string(raw), ".")
	if len(parts) != 4 || parts[0] != "r" || len(parts[1]) != 16 {
		return rankedCursor{}, false
	}
	off, err1 := strconv.Atoi(parts[2])
	start, err2 := strconv.ParseInt(parts[3], 10, 64)
	if err1 != nil || err2 != nil || off < 0 || off > 5000 {
		return rankedCursor{}, false
	}
	return rankedCursor{Seed: parts[1], Offset: off, Start: time.Unix(start, 0)}, true
}

func newSeed() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// rankedPosts returns one page of a mixed feed. cursorStr is "" for the first page,
// a mixed cursor, or (once the mixed posts have run out) a normal newest-first cursor.
func (h *Handler) rankedPosts(ctx context.Context, v *auth.Viewer, extra string, boostFollowing bool, cursorStr string, limit int) ([]Post, *string, error) {
	rc, isRanked := decodeRanked(cursorStr)
	if cursorStr != "" && !isRanked {
		// Past the mixed part: plain newest-first, older than the mixed window.
		c, err := httpx.DecodeCursor(cursorStr)
		if err != nil {
			return nil, nil, err
		}
		return h.listPosts(ctx, v, extra, nil, c, limit)
	}
	if !isRanked {
		rc = rankedCursor{Seed: newSeed(), Start: time.Now().Add(-rankDays * 24 * time.Hour).Truncate(time.Second)}
	}

	// $1..$4 are postQuery's (cursor left empty); $5 seed, $6 window start, $7 limit+1, $8 offset.
	args := []any{auth.ID(v), auth.AgeCap(v), nil, nil, rc.Seed, rc.Start, limit + 1, rc.Offset}
	sql := postQuery + extra + "\n  AND p.created_at > $6::timestamptz\nORDER BY " +
		fmt.Sprintf(rankScore(boostFollowing), "$5::text") + " DESC, p.id\nLIMIT $7 OFFSET $8"
	posts, _, err := h.runPosts(ctx, v, sql, args, limit)
	if err != nil {
		return nil, nil, err
	}
	if err := h.attachQuotes(ctx, v, posts); err != nil {
		return nil, nil, err
	}

	if len(posts) == limit {
		// runPosts trims the extra row, so a full page means there may be more mixed posts.
		next := rankedCursor{Seed: rc.Seed, Offset: rc.Offset + limit, Start: rc.Start}.encode()
		return posts, &next, nil
	}
	// Mixed posts used up: fill the page with anything older than the window, newest
	// first, and carry on that way.
	older, next, err := h.listPosts(ctx, v, extra, nil,
		&httpx.Cursor{Time: rc.Start, ID: "ffffffff-ffff-ffff-ffff-ffffffffffff"}, limit-len(posts))
	if err != nil {
		return nil, nil, err
	}
	return append(posts, older...), next, nil
}
