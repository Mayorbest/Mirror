package social

import (
	"log/slog"
	"net/http"
	"strings"

	"mirror/api/internal/auth"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
)

// Verified ticks a Mirror admin can give now. "person" (the blue tick) is kept for later,
// when verification for everyone opens; verified stores live on the store.
var adminTicks = map[string]bool{"official": true, "ceo": true, "team": true, "person": true}

// adminVerified lists everyone with a tick (Admin → Verified).
func (h *Handler) adminVerified(w http.ResponseWriter, r *http.Request) {
	rows, err := h.DB.Query(r.Context(), `
		SELECT pr.username::text, pr.display_name, pr.avatar_url, pr.verified
		FROM profiles pr JOIN users u ON u.id = pr.user_id
		WHERE pr.verified IS NOT NULL AND u.status <> 'banned'
		ORDER BY array_position(ARRAY['official','ceo','team','person'], pr.verified), pr.username`)
	if err != nil {
		slog.Error("admin verified", "err", err)
		internalError(w)
		return
	}
	defer rows.Close()
	out := []ProfileSummary{}
	for rows.Next() {
		var p ProfileSummary
		if rows.Scan(&p.Username, &p.DisplayName, &p.AvatarURL, &p.Verified) == nil {
			out = append(out, p)
		}
	}
	httpx.JSON(w, http.StatusOK, out)
}

// setVerified: PUT /v1/admin/users/{username}/verified {"verified": "team"} (null removes it).
func (h *Handler) setVerified(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Verified *string `json:"verified"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	if req.Verified != nil && !adminTicks[*req.Verified] {
		httpx.Error(w, http.StatusBadRequest, "bad_verified", "Pick official, ceo, team or person.")
		return
	}
	name := strings.TrimPrefix(strings.ToLower(strings.TrimSpace(r.PathValue("username"))), "@")
	tag, err := h.DB.Exec(r.Context(), `UPDATE profiles SET verified = $2 WHERE username = $1`, name, req.Verified)
	switch {
	case database.UniqueViolation(err) != "":
		who := map[string]string{"official": "Mirror account", "ceo": "CEO"}[*req.Verified]
		httpx.Error(w, http.StatusConflict, "taken", "Only one account can be the "+who+". Remove it from the other account first.")
		return
	case err != nil:
		slog.Error("set verified", "err", err)
		internalError(w)
		return
	case tag.RowsAffected() == 0:
		notFound(w, "Account")
		return
	}
	slog.Info("verified tick changed", "username", name, "verified", req.Verified, "by", auth.ViewerFrom(r.Context()).Username)
	h.adminVerified(w, r)
}
