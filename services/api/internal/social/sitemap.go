package social

import (
	"log/slog"
	"net/http"
	"time"

	"mirror/api/internal/httpx"
)

// The public pages Google may list. Everything here is what a signed-out visitor can
// already see, minus what shouldn't be searchable: revealing posts, private and 18+
// communities, teen accounts and anything by suspended or banned accounts.

type SitemapEntry struct {
	Path    string    `json:"path"`
	Updated time.Time `json:"updated"`
}

// Sitemap limits keep the whole list under Google's 50,000 links per sitemap.
const (
	sitemapPosts       = 20000
	sitemapProducts    = 12000
	sitemapProfiles    = 10000
	sitemapStores      = 4000
	sitemapCommunities = 2000
	sitemapTopics      = 1000
)

// sitemap: GET /v1/sitemap → every public page path with when it last changed, newest first.
func (h *Handler) sitemap(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	queries := []struct {
		name string
		sql  string
		n    int
	}{
		{"stores", `SELECT '/s/' || s.slug::text, s.updated_at FROM stores s JOIN users u ON u.id = s.owner_id
			WHERE s.status = 'active' AND s.product_count > 0 AND u.status = 'active'
			ORDER BY s.updated_at DESC LIMIT $1`, sitemapStores},
		{"products", `SELECT '/product/' || p.id::text, p.updated_at FROM products p
			JOIN stores s ON s.id = p.store_id JOIN users u ON u.id = s.owner_id
			WHERE p.deleted_at IS NULL AND p.visible AND s.status = 'active' AND u.status = 'active'
			ORDER BY p.updated_at DESC LIMIT $1`, sitemapProducts},
		{"communities", `SELECT '/c/' || c.slug::text, c.created_at FROM communities c
			WHERE c.visibility = 'public' AND c.min_age = 13
			ORDER BY c.member_count DESC LIMIT $1`, sitemapCommunities},
		{"profiles", `SELECT '/u/' || pr.username::text, pr.updated_at FROM profiles pr JOIN users u ON u.id = pr.user_id
			WHERE u.status = 'active' AND u.date_of_birth <= current_date - interval '18 years'
			ORDER BY pr.updated_at DESC LIMIT $1`, sitemapProfiles},
		{"posts", `SELECT '/p/' || p.id::text, p.created_at FROM posts p
			JOIN users u ON u.id = p.author_id LEFT JOIN communities c ON c.id = p.community_id
			WHERE p.deleted_at IS NULL AND NOT p.sensitive AND u.status = 'active'
			  AND u.date_of_birth <= current_date - interval '18 years'
			  AND (c.id IS NULL OR (c.visibility = 'public' AND c.min_age = 13))
			ORDER BY p.created_at DESC LIMIT $1`, sitemapPosts},
		{"topics", `SELECT '/t/' || t, max(p.created_at) FROM posts p
			LEFT JOIN communities c ON c.id = p.community_id CROSS JOIN LATERAL unnest(p.tags) AS t
			WHERE p.deleted_at IS NULL AND NOT p.sensitive AND (c.id IS NULL OR (c.visibility = 'public' AND c.min_age = 13))
			GROUP BY t HAVING count(*) >= 3 ORDER BY count(*) DESC LIMIT $1`, sitemapTopics},
	}
	out := []SitemapEntry{}
	for _, q := range queries {
		rows, err := h.DB.Query(ctx, q.sql, q.n)
		if err != nil {
			slog.Error("sitemap", "part", q.name, "err", err)
			continue // one broken part shouldn't hide the rest from Google
		}
		for rows.Next() {
			var e SitemapEntry
			if rows.Scan(&e.Path, &e.Updated) == nil {
				out = append(out, e)
			}
		}
		rows.Close()
	}
	w.Header().Set("Cache-Control", "public, max-age=3600")
	httpx.JSON(w, http.StatusOK, out)
}
