package social

import (
	"net/http"
	"regexp"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
)

type Community struct {
	ID          string    `json:"id"`
	Slug        string    `json:"slug"`
	Name        string    `json:"name"`
	Description *string   `json:"description"`
	MinAge      int       `json:"minAge"`
	MemberCount int       `json:"memberCount"`
	IsMember    bool      `json:"isMember"`
	CreatedAt   time.Time `json:"createdAt"`
}

// $1 viewer id, $2 age cap
const communitySelect = `
SELECT c.id::text, c.slug::text, c.name, c.description, c.min_age::int, c.member_count,
       EXISTS (SELECT 1 FROM memberships m WHERE m.community_id = c.id AND m.user_id = $1::uuid),
       c.created_at
FROM communities c
WHERE c.min_age <= $2`

func scanCommunity(row interface{ Scan(...any) error }) (Community, error) {
	var c Community
	err := row.Scan(&c.ID, &c.Slug, &c.Name, &c.Description, &c.MinAge, &c.MemberCount, &c.IsMember, &c.CreatedAt)
	return c, err
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

func (h *Handler) listCommunities(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	rows, err := h.DB.Query(ctx, communitySelect+`
		  AND ($3 = '' OR c.name ILIKE '%' || $3 || '%')
		ORDER BY c.member_count DESC, c.name
		LIMIT 100`, auth.ID(v), auth.AgeCap(v), likeEscaper.Replace(q))
	if err != nil {
		internalError(w)
		return
	}
	defer rows.Close()
	list := []Community{}
	for rows.Next() {
		c, err := scanCommunity(rows)
		if err != nil {
			internalError(w)
			return
		}
		list = append(list, c)
	}
	if rows.Err() != nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusOK, list)
}

var nonSlug = regexp.MustCompile(`[^a-z0-9]+`)

func slugify(name string) string {
	s := strings.Trim(nonSlug.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if len(s) > 50 {
		s = strings.Trim(s[:50], "-")
	}
	return s
}

func (h *Handler) createCommunity(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name        string `json:"name"`
		Description string `json:"description"`
		MinAge      int    `json:"minAge"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	req.Name, req.Description = strings.TrimSpace(req.Name), strings.TrimSpace(req.Description)
	slug := slugify(req.Name)
	switch {
	case len([]rune(req.Name)) < 3 || len([]rune(req.Name)) > 50 || len(slug) < 3:
		httpx.Error(w, http.StatusBadRequest, "bad_name", "Community names are 3 to 50 characters, with some letters or numbers.")
		return
	case len([]rune(req.Description)) > 500:
		httpx.Error(w, http.StatusBadRequest, "bad_description", "Descriptions are up to 500 characters.")
		return
	case req.MinAge != 13 && req.MinAge != 18:
		httpx.Error(w, http.StatusBadRequest, "bad_min_age", "Choose 13+ (open to teens) or 18+ (adults only).")
		return
	case req.MinAge == 18 && !v.IsAdult():
		httpx.Error(w, http.StatusForbidden, "adults_only", "Only adults can create 18+ communities.")
		return
	}

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		internalError(w)
		return
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO communities (slug, name, description, min_age, created_by)
		VALUES ($1, $2, NULLIF($3, ''), $4, $5::uuid) RETURNING id::text`,
		slug, req.Name, req.Description, req.MinAge, v.ID).Scan(&id)
	if err != nil {
		if database.UniqueViolation(err) == "communities_slug_key" {
			httpx.Error(w, http.StatusConflict, "name_taken", "A community with that name already exists.")
			return
		}
		internalError(w)
		return
	}
	if _, err := tx.Exec(ctx, `INSERT INTO memberships (community_id, user_id, role) VALUES ($1::uuid, $2::uuid, 'owner')`, id, v.ID); err != nil {
		internalError(w)
		return
	}
	if tx.Commit(ctx) != nil {
		internalError(w)
		return
	}
	c, err := scanCommunity(h.DB.QueryRow(ctx, communitySelect+` AND c.id = $3::uuid`, v.ID, auth.AgeCap(v), id))
	if err != nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, c)
}

func (h *Handler) findCommunity(r *http.Request) (Community, error) {
	v := auth.ViewerFrom(r.Context())
	return scanCommunity(h.DB.QueryRow(r.Context(), communitySelect+` AND c.slug = $3`,
		auth.ID(v), auth.AgeCap(v), strings.ToLower(r.PathValue("slug"))))
}

func (h *Handler) getCommunity(w http.ResponseWriter, r *http.Request) {
	c, err := h.findCommunity(r)
	if err != nil {
		notFound(w, "Community")
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

func (h *Handler) join(w http.ResponseWriter, r *http.Request) {
	c, err := h.findCommunity(r)
	if err != nil {
		notFound(w, "Community")
		return
	}
	if _, err := h.DB.Exec(r.Context(), `INSERT INTO memberships (community_id, user_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`,
		c.ID, auth.ViewerFrom(r.Context()).ID); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) leave(w http.ResponseWriter, r *http.Request) {
	c, err := h.findCommunity(r)
	if err != nil {
		notFound(w, "Community")
		return
	}
	if _, err := h.DB.Exec(r.Context(), `DELETE FROM memberships WHERE community_id = $1::uuid AND user_id = $2::uuid`,
		c.ID, auth.ViewerFrom(r.Context()).ID); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) communityPosts(w http.ResponseWriter, r *http.Request) {
	c, err := h.findCommunity(r)
	if err != nil {
		notFound(w, "Community")
		return
	}
	h.writePage(w, r, "AND p.community_id = $5::uuid", c.ID)
}
