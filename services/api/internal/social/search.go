package social

import (
	"log/slog"
	"net/http"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/httpx"
)

// PersonResult is one person in search results.
type PersonResult struct {
	ProfileSummary
	Bio         *string `json:"bio"`
	IsFollowing bool    `json:"isFollowing"`
	IsMe        bool    `json:"isMe"`
}

// SearchResult always has every list; the ones not asked for are empty.
type SearchResult struct {
	People      []PersonResult `json:"people"`
	Topics      []TagCount     `json:"topics"`
	Communities []Community    `json:"communities"`
	Stores      []any          `json:"stores"`
	Posts       PostPage       `json:"posts"`
}

// likeEscape makes the person's words safe inside LIKE '%…%'.
func likeEscape(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// search: GET /v1/search?q=adire&type=top|posts|people|topics|communities|stores&cursor=
// "top" gives a few of each; the others give a full list (posts page with ?cursor=).
// Starting q with # searches topics and tagged posts only.
func (h *Handler) search(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	kind := r.URL.Query().Get("type")
	if kind == "" {
		kind = "top"
	}
	switch kind {
	case "top", "posts", "people", "topics", "communities", "stores":
	default:
		httpx.Error(w, http.StatusBadRequest, "bad_type", "Search type must be top, posts, people, topics, communities or stores.")
		return
	}
	out := SearchResult{People: []PersonResult{}, Topics: []TagCount{}, Communities: []Community{}, Stores: []any{}, Posts: PostPage{Items: []Post{}}}
	tagOnly := strings.HasPrefix(q, "#")
	word := strings.TrimLeft(q, "#@ ")
	if len([]rune(word)) < 2 || len([]rune(word)) > 60 {
		httpx.JSON(w, http.StatusOK, out) // too short to search: nothing yet
		return
	}
	tag := cleanTag(word)

	// Each part is searched on its own: if one fails (it's logged), the others still show.
	failed := 0
	peopleN, topicsN, groupsN := 30, 30, 30
	if kind == "top" {
		peopleN, topicsN, groupsN = 3, 6, 3
	}

	if (kind == "top" || kind == "communities") && !tagOnly {
		// Hidden: 18+ communities from teens (the age cap). Private ones are listed, like on Explore.
		list, err := h.queryCommunities(ctx, v, `
			  AND (r.kind IS NULL OR r.kind <> 'ban')
			  AND (c.name ILIKE '%' || $3 || '%' OR c.slug::text ILIKE '%' || $3 || '%' OR c.description ILIKE '%' || $3 || '%')
			ORDER BY (c.name ILIKE $3 || '%') DESC, (c.name ILIKE '%' || $3 || '%') DESC, c.member_count DESC, c.name
			LIMIT $4`, likeEscape(word), groupsN)
		if err != nil {
			slog.Error("search communities", "err", err)
			failed++
		} else {
			out.Communities = list
		}
	}

	if (kind == "top" || kind == "stores") && !tagOnly && h.FindStores != nil {
		list, err := h.FindStores(ctx, v, word, groupsN)
		if err != nil {
			slog.Error("search stores", "err", err)
			failed++
		} else {
			out.Stores = list
		}
	}

	if (kind == "top" || kind == "people") && !tagOnly {
		rows, err := h.DB.Query(ctx, `
			SELECT pr.username::text, pr.display_name, pr.avatar_url, pr.verified, pr.bio,
			       EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $2::uuid AND f.followee_id = u.id),
			       COALESCE(u.id = $2::uuid, false)
			FROM profiles pr JOIN users u ON u.id = pr.user_id AND u.status = 'active'
			WHERE (pr.username::text ILIKE '%' || $1 || '%' OR pr.display_name ILIKE '%' || $1 || '%')
			  AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $2::uuid AND b.blocked_id = u.id)
			                                        OR (b.blocker_id = u.id AND b.blocked_id = $2::uuid))
			ORDER BY (pr.verified IN ('official', 'ceo', 'team')) DESC NULLS LAST, (pr.username::text ILIKE $1 || '%') DESC,
			         (SELECT count(*) FROM follows f WHERE f.followee_id = u.id) DESC, pr.username
			LIMIT $3`, likeEscape(word), auth.ID(v), peopleN)
		if err != nil {
			slog.Error("search people", "err", err)
			failed++
		} else {
			for rows.Next() {
				var p PersonResult
				if rows.Scan(&p.Username, &p.DisplayName, &p.AvatarURL, &p.Verified, &p.Bio, &p.IsFollowing, &p.IsMe) == nil {
					out.People = append(out.People, p)
				}
			}
			rows.Close()
		}
	}

	if (kind == "top" || kind == "topics") && tag != "" {
		rows, err := h.DB.Query(ctx, `
			SELECT t, count(*)::int FROM posts p
			LEFT JOIN communities c ON c.id = p.community_id
			CROSS JOIN LATERAL unnest(p.tags) AS t
			WHERE p.deleted_at IS NULL AND NOT p.sensitive
			  AND (c.id IS NULL OR (c.visibility = 'public' AND c.min_age <= $2))
			  AND t LIKE $1 || '%'
			GROUP BY t ORDER BY (t = $3) DESC, count(*) DESC, t LIMIT $4`,
			likeEscape(tag), auth.AgeCap(v), tag, topicsN)
		if err != nil {
			slog.Error("search topics", "err", err)
			failed++
		} else {
			for rows.Next() {
				var t TagCount
				if rows.Scan(&t.Tag, &t.Count) == nil {
					out.Topics = append(out.Topics, t)
				}
			}
			rows.Close()
		}
	}

	if kind == "top" || kind == "posts" {
		cursor, err := httpx.DecodeCursor(r.URL.Query().Get("cursor"))
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "bad_cursor", "That page link is not valid.")
			return
		}
		extra := `AND (p.body ILIKE '%' || $5 || '%' OR $6 = ANY(p.tags))`
		args := []any{likeEscape(word), tag}
		if tagOnly {
			extra, args = `AND $5 = ANY(p.tags)`, []any{tag}
		}
		if v == nil || !v.IsAdult() {
			extra += teenExploreFilter // same as Explore: teens see community posts only
		}
		limit := pageSize
		if kind == "top" {
			limit = 5
		}
		posts, next, err := h.listPosts(ctx, v, extra, args, cursor, limit)
		if err != nil {
			slog.Error("search posts", "err", err)
			failed++
			posts, next = []Post{}, nil
		}
		out.Posts = PostPage{Items: posts, NextCursor: next}
		if kind == "top" {
			out.Posts.NextCursor = nil
		}
	}
	if failed > 0 && kind != "top" {
		// Only one part was asked for and it failed.
		httpx.Error(w, http.StatusInternalServerError, "search_failed", "Search isn't working right now. Please try again in a moment.")
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// ---------------------------------------------------------------- views

// recordViews: POST /v1/posts/views {"ids": [...]} from the feed when posts have been
// on screen for a moment. One view per person per post; your own views don't count.
func (h *Handler) recordViews(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs []string `json:"ids"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ids := make([]string, 0, len(req.IDs))
	for _, id := range req.IDs {
		if uuidRe.MatchString(id) && len(ids) < 50 {
			ids = append(ids, id)
		}
	}
	if len(ids) > 0 {
		_, err := h.DB.Exec(r.Context(), `
			WITH added AS (
			  INSERT INTO post_views (post_id, viewer_id)
			  SELECT p.id, $2::uuid FROM posts p
			  WHERE p.id = ANY($1::uuid[]) AND p.deleted_at IS NULL AND p.author_id <> $2::uuid
			  ON CONFLICT DO NOTHING
			  RETURNING post_id)
			UPDATE posts SET view_count = view_count + 1 WHERE id IN (SELECT post_id FROM added)`,
			ids, auth.ViewerFrom(r.Context()).ID)
		if err != nil {
			slog.Error("record views", "err", err)
			internalError(w)
			return
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------------------------------------------------------------- content settings

type ContentSettings struct {
	ShowRevealing bool   `json:"showRevealing"`
	CanChange     bool   `json:"canChange"` // false for under-16s
	AgeGroup      string `json:"ageGroup"`  // "adult", "16-17" or "under-16"
}

func ageGroup(v *auth.Viewer) string {
	switch age := auth.AgeOn(v.DateOfBirth, time.Now()); {
	case age >= 18:
		return "adult"
	case age >= 16:
		return "16-17"
	default:
		return "under-16"
	}
}

func (h *Handler) readContentSettings(r *http.Request) (ContentSettings, error) {
	v := auth.ViewerFrom(r.Context())
	var pref *bool
	err := h.DB.QueryRow(r.Context(), `SELECT show_revealing FROM users WHERE id = $1::uuid`, v.ID).Scan(&pref)
	g := ageGroup(v)
	s := ContentSettings{AgeGroup: g, CanChange: g != "under-16"}
	switch g {
	case "adult":
		s.ShowRevealing = pref == nil || *pref
	case "16-17":
		s.ShowRevealing = pref != nil && *pref
	}
	return s, err
}

func (h *Handler) getContentSettings(w http.ResponseWriter, r *http.Request) {
	s, err := h.readContentSettings(r)
	if err != nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusOK, s)
}

func (h *Handler) putContentSettings(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ShowRevealing bool `json:"showRevealing"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	v := auth.ViewerFrom(r.Context())
	if ageGroup(v) == "under-16" {
		httpx.Error(w, http.StatusForbidden, "too_young", "Revealing posts stay hidden until you're 16.")
		return
	}
	if _, err := h.DB.Exec(r.Context(), `UPDATE users SET show_revealing = $2 WHERE id = $1::uuid`, v.ID, req.ShowRevealing); err != nil {
		internalError(w)
		return
	}
	h.getContentSettings(w, r)
}
