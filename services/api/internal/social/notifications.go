package social

import (
	"net/http"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/httpx"
)

type Notification struct {
	ID        string          `json:"id"`
	Kind      string          `json:"kind"`
	Actor     *ProfileSummary `json:"actor"`
	PostID    *string         `json:"postId"`
	Message   string          `json:"message"`
	Read      bool            `json:"read"`
	CreatedAt time.Time       `json:"createdAt"`
}

func (h *Handler) listNotifications(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := auth.ViewerFrom(ctx).ID
	rows, err := h.DB.Query(ctx, `
		SELECT n.id::text, n.kind, pr.username::text, pr.display_name, pr.avatar_url,
		       n.post_id::text, n.message, n.read_at IS NOT NULL, n.created_at
		FROM notifications n
		LEFT JOIN profiles pr ON pr.user_id = n.actor_id
		WHERE n.user_id = $1::uuid
		ORDER BY n.created_at DESC
		LIMIT 50`, me)
	if err != nil {
		internalError(w)
		return
	}
	defer rows.Close()
	items := []Notification{}
	for rows.Next() {
		var n Notification
		var actorName *string
		var actor ProfileSummary
		if err := rows.Scan(&n.ID, &n.Kind, &actorName, &actor.DisplayName, &actor.AvatarURL,
			&n.PostID, &n.Message, &n.Read, &n.CreatedAt); err != nil {
			internalError(w)
			return
		}
		if actorName != nil {
			actor.Username = *actorName
			n.Actor = &actor
		}
		items = append(items, n)
	}
	if rows.Err() != nil {
		internalError(w)
		return
	}
	var unread int
	_ = h.DB.QueryRow(ctx, `SELECT count(*)::int FROM notifications WHERE user_id = $1::uuid AND read_at IS NULL`, me).Scan(&unread)
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items, "unread": unread})
}

func (h *Handler) markRead(w http.ResponseWriter, r *http.Request) {
	if _, err := h.DB.Exec(r.Context(), `UPDATE notifications SET read_at = now() WHERE user_id = $1::uuid AND read_at IS NULL`,
		auth.ViewerFrom(r.Context()).ID); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
