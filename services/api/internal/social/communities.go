package social

import (
	"context"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
	"mirror/api/internal/media"
	"mirror/api/internal/notify"
)

type Community struct {
	ID           string    `json:"id"`
	Slug         string    `json:"slug"`
	Name         string    `json:"name"`
	Description  *string   `json:"description"`
	Rules        *string   `json:"rules"`
	IconURL      *string   `json:"iconUrl"`
	CoverURL     *string   `json:"coverUrl"`
	MinAge       int       `json:"minAge"`
	Visibility   string    `json:"visibility"` // public | private
	Posting      string    `json:"posting"`    // members | moderators (announcement mode)
	AllowQuotes  bool      `json:"allowQuotes"`
	MemberCount  int       `json:"memberCount"`
	Membership   string    `json:"membership"` // none | pending | member
	MyRole       *string   `json:"myRole"`     // member | moderator | owner, when a member
	Restriction  *string   `json:"restriction"`
	CanPost      bool      `json:"canPost"`
	CanModerate  bool      `json:"canModerate"`
	PendingCount int       `json:"pendingCount"` // join requests waiting, for moderators
	IsMember     bool      `json:"isMember"`     // kept for older screens: membership == member
	CreatedAt    time.Time `json:"createdAt"`
}

// $1 viewer id, $2 age cap
const communitySelect = `
SELECT c.id::text, c.slug::text, c.name, c.description, c.rules, c.icon_url, c.cover_url,
       c.min_age::int, c.visibility, c.posting, c.allow_quotes, c.member_count,
       m.status, m.role, r.kind,
       (SELECT count(*) FROM memberships pm WHERE pm.community_id = c.id AND pm.status = 'pending')::int,
       c.created_at
FROM communities c
LEFT JOIN memberships m ON m.community_id = c.id AND m.user_id = $1::uuid
LEFT JOIN community_restrictions r ON r.community_id = c.id AND r.user_id = $1::uuid
WHERE c.min_age <= $2`

func scanCommunity(row interface{ Scan(...any) error }, v *auth.Viewer) (Community, error) {
	var c Community
	var status, role, restriction *string
	err := row.Scan(&c.ID, &c.Slug, &c.Name, &c.Description, &c.Rules, &c.IconURL, &c.CoverURL,
		&c.MinAge, &c.Visibility, &c.Posting, &c.AllowQuotes, &c.MemberCount,
		&status, &role, &restriction, &c.PendingCount, &c.CreatedAt)
	if err != nil {
		return c, err
	}
	c.Membership = "none"
	if status != nil {
		c.Membership = map[string]string{"active": "member", "pending": "pending"}[*status]
	}
	c.IsMember = c.Membership == "member"
	if c.IsMember {
		c.MyRole = role
	}
	c.Restriction = restriction
	isMod := c.IsMember && role != nil && (*role == "owner" || *role == "moderator")
	c.CanModerate = v != nil && (isMod || v.IsAdmin())
	c.CanPost = v != nil && restriction == nil &&
		(c.Visibility == "public" || c.IsMember) &&
		(c.Posting == "members" || c.CanModerate)
	if !c.CanModerate {
		c.PendingCount = 0
	}
	return c, nil
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

func (h *Handler) queryCommunities(ctx context.Context, v *auth.Viewer, extra string, args ...any) ([]Community, error) {
	rows, err := h.DB.Query(ctx, communitySelect+extra, append([]any{auth.ID(v), auth.AgeCap(v)}, args...)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []Community{}
	for rows.Next() {
		c, err := scanCommunity(rows, v)
		if err != nil {
			return nil, err
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

// listCommunities: ?q= searches names; ?mine=1 lists the viewer's communities.
func (h *Handler) listCommunities(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	extra := ` AND ($3 = '' OR c.name ILIKE '%' || $3 || '%')`
	if r.URL.Query().Get("mine") == "1" {
		extra += ` AND m.status = 'active'`
	}
	list, err := h.queryCommunities(ctx, v, extra+` ORDER BY c.member_count DESC, c.name LIMIT 100`, likeEscaper.Replace(q))
	if err != nil {
		slog.Error("list communities", "err", err)
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusOK, list)
}

// recommendedCommunities: communities the viewer hasn't joined, those joined by
// people they follow first, then the biggest.
func (h *Handler) recommendedCommunities(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	list, err := h.queryCommunities(ctx, v, `
		  AND m.user_id IS NULL AND (r.kind IS NULL OR r.kind <> 'ban')
		ORDER BY (SELECT count(*) FROM memberships fm JOIN follows f ON f.followee_id = fm.user_id
		          WHERE fm.community_id = c.id AND fm.status = 'active' AND f.follower_id = $1::uuid) DESC,
		         c.member_count DESC, c.created_at DESC
		LIMIT 24`)
	if err != nil {
		slog.Error("recommended communities", "err", err)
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
		Visibility  string `json:"visibility"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	req.Name, req.Description = strings.TrimSpace(req.Name), strings.TrimSpace(req.Description)
	if req.Visibility == "" {
		req.Visibility = "public"
	}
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
	case req.Visibility != "public" && req.Visibility != "private":
		httpx.Error(w, http.StatusBadRequest, "bad_visibility", "Choose public or private.")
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
		INSERT INTO communities (slug, name, description, min_age, visibility, created_by)
		VALUES ($1, $2, NULLIF($3, ''), $4, $5, $6::uuid) RETURNING id::text`,
		slug, req.Name, req.Description, req.MinAge, req.Visibility, v.ID).Scan(&id)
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
	c, err := h.communityByID(ctx, v, id)
	if err != nil {
		internalError(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, c)
}

func (h *Handler) communityBySlug(ctx context.Context, v *auth.Viewer, slug string) (Community, error) {
	return scanCommunity(h.DB.QueryRow(ctx, communitySelect+` AND c.slug = $3`, auth.ID(v), auth.AgeCap(v), strings.ToLower(slug)), v)
}

func (h *Handler) communityByID(ctx context.Context, v *auth.Viewer, id string) (Community, error) {
	return scanCommunity(h.DB.QueryRow(ctx, communitySelect+` AND c.id = $3::uuid`, auth.ID(v), auth.AgeCap(v), id), v)
}

func (h *Handler) findCommunity(r *http.Request) (Community, error) {
	return h.communityBySlug(r.Context(), auth.ViewerFrom(r.Context()), r.PathValue("slug"))
}

func (h *Handler) getCommunity(w http.ResponseWriter, r *http.Request) {
	c, err := h.findCommunity(r)
	if err != nil {
		notFound(w, "Community")
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

// memberState is one person's standing in one community.
type memberState struct {
	Status      string // "" | active | pending
	Role        string // member | moderator | owner
	Restriction string // "" | mute | ban
}

func (s memberState) isModerator() bool {
	return s.Status == "active" && (s.Role == "owner" || s.Role == "moderator")
}

func (h *Handler) memberState(ctx context.Context, communityID, userID string) memberState {
	var s memberState
	var status, role, restriction *string
	_ = h.DB.QueryRow(ctx, `
		SELECT m.status, m.role, r.kind
		FROM (SELECT 1) x
		LEFT JOIN memberships m ON m.community_id = $1::uuid AND m.user_id = $2::uuid
		LEFT JOIN community_restrictions r ON r.community_id = $1::uuid AND r.user_id = $2::uuid`,
		communityID, userID).Scan(&status, &role, &restriction)
	if status != nil {
		s.Status = *status
	}
	if role != nil {
		s.Role = *role
	}
	if restriction != nil {
		s.Restriction = *restriction
	}
	return s
}

// notifyModerators tells a community's owners and moderators about something.
func (h *Handler) notifyModerators(ctx context.Context, communityID, actorID, kind, message string) {
	rows, err := h.DB.Query(ctx, `SELECT user_id::text FROM memberships
		WHERE community_id = $1::uuid AND status = 'active' AND role IN ('owner', 'moderator')`, communityID)
	if err != nil {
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
		notify.SendCommunity(ctx, h.DB, id, actorID, communityID, kind, message)
	}
}

// join adds the viewer to a public community, or files a request for a private one.
func (h *Handler) join(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	c, err := h.findCommunity(r)
	if err != nil {
		notFound(w, "Community")
		return
	}
	if c.Restriction != nil && *c.Restriction == "ban" {
		httpx.Error(w, http.StatusForbidden, "banned", "You can't join this community.")
		return
	}
	status := "active"
	if c.Visibility == "private" {
		status = "pending"
	}
	tag, err := h.DB.Exec(ctx, `INSERT INTO memberships (community_id, user_id, status) VALUES ($1::uuid, $2::uuid, $3) ON CONFLICT DO NOTHING`,
		c.ID, v.ID, status)
	if err != nil {
		internalError(w)
		return
	}
	if tag.RowsAffected() == 1 && status == "pending" {
		h.notifyModerators(ctx, c.ID, v.ID, "join_request", "asked to join "+c.Name)
	}
	c, _ = h.communityByID(ctx, v, c.ID)
	httpx.JSON(w, http.StatusOK, c)
}

func (h *Handler) leave(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	c, err := h.findCommunity(r)
	if err != nil {
		notFound(w, "Community")
		return
	}
	if c.MyRole != nil && *c.MyRole == "owner" {
		var owners int
		_ = h.DB.QueryRow(ctx, `SELECT count(*)::int FROM memberships WHERE community_id = $1::uuid AND role = 'owner' AND status = 'active'`, c.ID).Scan(&owners)
		if owners <= 1 {
			httpx.Error(w, http.StatusConflict, "last_owner", "Make someone else an owner before you leave.")
			return
		}
	}
	if _, err := h.DB.Exec(ctx, `DELETE FROM memberships WHERE community_id = $1::uuid AND user_id = $2::uuid`, c.ID, v.ID); err != nil {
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

// updateCommunity changes settings. Owners, moderators and site admins only.
func (h *Handler) updateCommunity(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Description *string `json:"description"`
		Rules       *string `json:"rules"`
		IconURL     *string `json:"iconUrl"`
		CoverURL    *string `json:"coverUrl"`
		Visibility  *string `json:"visibility"`
		Posting     *string `json:"posting"`
		AllowQuotes *bool   `json:"allowQuotes"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	c, err := h.findCommunity(r)
	if err != nil {
		notFound(w, "Community")
		return
	}
	if !c.CanModerate {
		httpx.Error(w, http.StatusForbidden, "not_moderator", "Only this community's admins can change its settings.")
		return
	}
	str := func(p *string) string {
		if p == nil {
			return ""
		}
		return strings.TrimSpace(*p)
	}
	desc, rules, icon, cover := str(req.Description), str(req.Rules), str(req.IconURL), str(req.CoverURL)
	switch {
	case len([]rune(desc)) > 500:
		httpx.Error(w, http.StatusBadRequest, "bad_description", "Descriptions are up to 500 characters.")
		return
	case len([]rune(rules)) > 2000:
		httpx.Error(w, http.StatusBadRequest, "bad_rules", "Rules are up to 2,000 characters.")
		return
	case icon != "" && !media.Allowed(h.Cfg.MediaPrefixes(), icon), cover != "" && !media.Allowed(h.Cfg.MediaPrefixes(), cover):
		httpx.Error(w, http.StatusBadRequest, "bad_media", "Upload the image first, then use the link it gives you.")
		return
	case req.Visibility != nil && *req.Visibility != "public" && *req.Visibility != "private":
		httpx.Error(w, http.StatusBadRequest, "bad_visibility", "Choose public or private.")
		return
	case req.Posting != nil && *req.Posting != "members" && *req.Posting != "moderators":
		httpx.Error(w, http.StatusBadRequest, "bad_posting", "Choose who can post: members or admins only.")
		return
	}
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		internalError(w)
		return
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	_, err = tx.Exec(ctx, `
		UPDATE communities SET
		  description  = CASE WHEN $2 THEN NULLIF($3, '') ELSE description END,
		  rules        = CASE WHEN $4 THEN NULLIF($5, '') ELSE rules END,
		  icon_url     = CASE WHEN $6 THEN NULLIF($7, '') ELSE icon_url END,
		  cover_url    = CASE WHEN $8 THEN NULLIF($9, '') ELSE cover_url END,
		  visibility   = COALESCE($10, visibility),
		  posting      = COALESCE($11, posting),
		  allow_quotes = COALESCE($12, allow_quotes)
		WHERE id = $1::uuid`,
		c.ID, req.Description != nil, desc, req.Rules != nil, rules, req.IconURL != nil, icon, req.CoverURL != nil, cover,
		req.Visibility, req.Posting, req.AllowQuotes)
	if err != nil {
		slog.Error("update community", "err", err)
		internalError(w)
		return
	}
	// Going public lets everyone who was waiting in.
	if req.Visibility != nil && *req.Visibility == "public" {
		if _, err := tx.Exec(ctx, `UPDATE memberships SET status = 'active' WHERE community_id = $1::uuid AND status = 'pending'`, c.ID); err != nil {
			internalError(w)
			return
		}
	}
	if tx.Commit(ctx) != nil {
		internalError(w)
		return
	}
	c, _ = h.communityByID(ctx, v, c.ID)
	httpx.JSON(w, http.StatusOK, c)
}

type Member struct {
	ProfileSummary
	Role        string    `json:"role"`
	Status      string    `json:"status"`
	Restriction *string   `json:"restriction"`
	JoinedAt    time.Time `json:"joinedAt"`
}

// listMembers: moderators see members (?status=active), requests (?status=pending)
// and restricted people (?status=restricted), searchable with ?q=.
func (h *Handler) listMembers(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	c, err := h.findCommunity(r)
	if err != nil {
		notFound(w, "Community")
		return
	}
	if !c.CanModerate {
		httpx.Error(w, http.StatusForbidden, "not_moderator", "Only this community's admins can see this list.")
		return
	}
	status := r.URL.Query().Get("status")
	q := likeEscaper.Replace(strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q"))))
	var sql string
	switch status {
	case "restricted":
		sql = `
		SELECT pr.username::text, pr.display_name, pr.avatar_url, COALESCE(m.role, 'member'), COALESCE(m.status, 'removed'), x.kind, x.created_at
		FROM community_restrictions x
		JOIN profiles pr ON pr.user_id = x.user_id
		LEFT JOIN memberships m ON m.community_id = x.community_id AND m.user_id = x.user_id
		WHERE x.community_id = $1::uuid AND ($2 = '' OR pr.username::text LIKE '%' || $2 || '%')
		ORDER BY x.created_at DESC LIMIT 200`
	case "pending":
		sql = `
		SELECT pr.username::text, pr.display_name, pr.avatar_url, m.role, m.status, x.kind, m.created_at
		FROM memberships m JOIN profiles pr ON pr.user_id = m.user_id
		JOIN users u ON u.id = m.user_id AND u.status = 'active'
		LEFT JOIN community_restrictions x ON x.community_id = m.community_id AND x.user_id = m.user_id
		WHERE m.community_id = $1::uuid AND m.status = 'pending' AND ($2 = '' OR pr.username::text LIKE '%' || $2 || '%')
		ORDER BY m.created_at LIMIT 200`
	default:
		sql = `
		SELECT pr.username::text, pr.display_name, pr.avatar_url, m.role, m.status, x.kind, m.created_at
		FROM memberships m JOIN profiles pr ON pr.user_id = m.user_id
		JOIN users u ON u.id = m.user_id AND u.status = 'active'
		LEFT JOIN community_restrictions x ON x.community_id = m.community_id AND x.user_id = m.user_id
		WHERE m.community_id = $1::uuid AND m.status = 'active' AND ($2 = '' OR pr.username::text LIKE '%' || $2 || '%')
		ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, m.created_at LIMIT 200`
	}
	rows, err := h.DB.Query(ctx, sql, c.ID, q)
	if err != nil {
		slog.Error("list members", "err", err)
		internalError(w)
		return
	}
	defer rows.Close()
	out := []Member{}
	for rows.Next() {
		var m Member
		if err := rows.Scan(&m.Username, &m.DisplayName, &m.AvatarURL, &m.Role, &m.Status, &m.Restriction, &m.JoinedAt); err != nil {
			internalError(w)
			return
		}
		out = append(out, m)
	}
	httpx.JSON(w, http.StatusOK, out)
}

// memberAction: approve | decline | remove | mute | unmute | ban | unban |
// make_moderator | make_member | make_owner.
//
// Moderators handle requests and ordinary members. Only owners (and site admins)
// change roles or act on moderators. Nobody can act on an owner except a site admin.
func (h *Handler) memberAction(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Action string `json:"action"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	c, err := h.findCommunity(r)
	if err != nil {
		notFound(w, "Community")
		return
	}
	if !c.CanModerate {
		httpx.Error(w, http.StatusForbidden, "not_moderator", "Only this community's admins can do that.")
		return
	}
	targetID, err := h.userID(ctx, username(r))
	if err != nil {
		notFound(w, "Member")
		return
	}
	me := h.memberState(ctx, c.ID, v.ID)
	them := h.memberState(ctx, c.ID, targetID)
	isOwner := v.IsAdmin() || (me.Status == "active" && me.Role == "owner")
	if targetID == v.ID && !v.IsAdmin() {
		httpx.Error(w, http.StatusBadRequest, "self", "You can't do that to yourself.")
		return
	}
	if them.Role == "owner" && them.Status == "active" && !v.IsAdmin() {
		httpx.Error(w, http.StatusForbidden, "owner", "Owners can only be changed by Mirror's admins.")
		return
	}
	if them.Role == "moderator" && them.Status == "active" && !isOwner {
		httpx.Error(w, http.StatusForbidden, "moderator", "Only an owner can act on another admin.")
		return
	}

	exec := func(sql string, args ...any) bool {
		if _, err := h.DB.Exec(ctx, sql, args...); err != nil {
			slog.Error("member action", "err", err, "action", req.Action)
			internalError(w)
			return false
		}
		return true
	}
	switch req.Action {
	case "approve":
		if them.Status != "pending" {
			httpx.Error(w, http.StatusBadRequest, "no_request", "There's no request from this person.")
			return
		}
		if !exec(`UPDATE memberships SET status = 'active' WHERE community_id = $1::uuid AND user_id = $2::uuid`, c.ID, targetID) {
			return
		}
		notify.SendCommunity(ctx, h.DB, targetID, v.ID, c.ID, "join_approved", "approved your request to join "+c.Name)
	case "decline", "remove":
		if !exec(`DELETE FROM memberships WHERE community_id = $1::uuid AND user_id = $2::uuid`, c.ID, targetID) {
			return
		}
	case "mute":
		if !exec(`INSERT INTO community_restrictions (community_id, user_id, kind, created_by) VALUES ($1::uuid, $2::uuid, 'mute', $3::uuid)
			ON CONFLICT (community_id, user_id) DO UPDATE SET kind = 'mute', created_by = $3::uuid, created_at = now()`, c.ID, targetID, v.ID) {
			return
		}
		notify.SendCommunity(ctx, h.DB, targetID, "", c.ID, "community", "The moderators of "+c.Name+" paused your posting and commenting there.")
	case "ban":
		if !exec(`DELETE FROM memberships WHERE community_id = $1::uuid AND user_id = $2::uuid`, c.ID, targetID) ||
			!exec(`INSERT INTO community_restrictions (community_id, user_id, kind, created_by) VALUES ($1::uuid, $2::uuid, 'ban', $3::uuid)
			ON CONFLICT (community_id, user_id) DO UPDATE SET kind = 'ban', created_by = $3::uuid, created_at = now()`, c.ID, targetID, v.ID) {
			return
		}
	case "unmute", "unban":
		if !exec(`DELETE FROM community_restrictions WHERE community_id = $1::uuid AND user_id = $2::uuid`, c.ID, targetID) {
			return
		}
	case "make_moderator", "make_member", "make_owner":
		if !isOwner {
			httpx.Error(w, http.StatusForbidden, "owner_only", "Only an owner can change roles.")
			return
		}
		role := strings.TrimPrefix(req.Action, "make_")
		if c.MinAge == 18 {
			var adult bool
			_ = h.DB.QueryRow(ctx, `SELECT date_of_birth <= current_date - interval '18 years' FROM users WHERE id = $1::uuid`, targetID).Scan(&adult)
			if !adult {
				httpx.Error(w, http.StatusBadRequest, "adults_only", "This is an 18+ community, so its admins must be adults.")
				return
			}
		}
		// Admins can make anyone an owner or moderator; it joins them if needed.
		if !exec(`INSERT INTO memberships (community_id, user_id, role, status) VALUES ($1::uuid, $2::uuid, $3, 'active')
			ON CONFLICT (community_id, user_id) DO UPDATE SET role = $3, status = 'active'`, c.ID, targetID, role) {
			return
		}
		if role != "member" {
			notify.SendCommunity(ctx, h.DB, targetID, v.ID, c.ID, "community", "made you "+map[string]string{"owner": "an owner", "moderator": "a moderator"}[role]+" of "+c.Name)
		}
	default:
		httpx.Error(w, http.StatusBadRequest, "bad_action", "Unknown action.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------------------------------------------------------------- site admin

type AdminCommunity struct {
	Community
	Owners []string `json:"owners"`
}

func (h *Handler) adminCommunities(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	list, err := h.queryCommunities(ctx, v, ` ORDER BY c.member_count DESC, c.name LIMIT 500`)
	if err != nil {
		internalError(w)
		return
	}
	out := make([]AdminCommunity, 0, len(list))
	for _, c := range list {
		ac := AdminCommunity{Community: c, Owners: []string{}}
		rows, err := h.DB.Query(ctx, `SELECT pr.username::text FROM memberships m JOIN profiles pr ON pr.user_id = m.user_id
			WHERE m.community_id = $1::uuid AND m.role = 'owner' AND m.status = 'active' ORDER BY m.created_at`, c.ID)
		if err == nil {
			for rows.Next() {
				var u string
				if rows.Scan(&u) == nil {
					ac.Owners = append(ac.Owners, u)
				}
			}
			rows.Close()
		}
		out = append(out, ac)
	}
	httpx.JSON(w, http.StatusOK, out)
}
