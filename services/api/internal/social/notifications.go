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
	ProductID *string         `json:"productId"`
	OrderID   *string         `json:"orderId"`
	Community *CommunityRef   `json:"community"`
	Message   string          `json:"message"`
	Read      bool            `json:"read"`
	CreatedAt time.Time       `json:"createdAt"`
}

// notificationFilters maps the Activity tabs to notification kinds.
var notificationFilters = map[string][]string{
	"comments":    {"comment", "reply", "product_question", "product_reply"},
	"mentions":    {"mention"},
	"quotes":      {"quote"},
	"likes":       {"like"},
	"follows":     {"follow"},
	"communities": {"join_request", "join_approved", "community"},
	"orders":      {"order", "sale"},
}

// listNotifications: the latest 50, optionally ?filter=comments|mentions|quotes|likes|follows|communities.
func (h *Handler) listNotifications(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := auth.ViewerFrom(ctx).ID
	var kinds []string
	if f := r.URL.Query().Get("filter"); f != "" && f != "all" {
		var ok bool
		if kinds, ok = notificationFilters[f]; !ok {
			httpx.Error(w, http.StatusBadRequest, "bad_filter", "Unknown filter.")
			return
		}
	}
	rows, err := h.DB.Query(ctx, `
		SELECT n.id::text, n.kind, pr.username::text, pr.display_name, pr.avatar_url,
		       n.post_id::text, n.product_id::text, n.order_id::text, c.slug::text, c.name, c.visibility, n.message, n.read_at IS NOT NULL, n.created_at
		FROM notifications n
		LEFT JOIN profiles pr ON pr.user_id = n.actor_id
		LEFT JOIN communities c ON c.id = n.community_id
		WHERE n.user_id = $1::uuid AND ($2::text[] IS NULL OR n.kind = ANY($2::text[]))
		ORDER BY n.created_at DESC
		LIMIT 50`, me, kinds)
	if err != nil {
		internalError(w)
		return
	}
	defer rows.Close()
	items := []Notification{}
	for rows.Next() {
		var n Notification
		var actorName, slug, name, vis *string
		var actor ProfileSummary
		if err := rows.Scan(&n.ID, &n.Kind, &actorName, &actor.DisplayName, &actor.AvatarURL,
			&n.PostID, &n.ProductID, &n.OrderID, &slug, &name, &vis, &n.Message, &n.Read, &n.CreatedAt); err != nil {
			internalError(w)
			return
		}
		if actorName != nil {
			actor.Username = *actorName
			n.Actor = &actor
		}
		if slug != nil && name != nil && vis != nil {
			n.Community = &CommunityRef{Slug: *slug, Name: *name, Visibility: *vis}
		}
		items = append(items, n)
	}
	if rows.Err() != nil {
		internalError(w)
		return
	}
	var unread int
	_ = h.DB.QueryRow(ctx, `SELECT count(*)::int FROM notifications WHERE user_id = $1::uuid AND read_at IS NULL`, me).Scan(&unread)
	byFilter := map[string]int{}
	if krows, err := h.DB.Query(ctx, `SELECT kind, count(*)::int FROM notifications WHERE user_id = $1::uuid AND read_at IS NULL GROUP BY kind`, me); err == nil {
		for krows.Next() {
			var k string
			var n int
			if krows.Scan(&k, &n) == nil {
				for f, ks := range notificationFilters {
					for _, x := range ks {
						if x == k {
							byFilter[f] += n
						}
					}
				}
			}
		}
		krows.Close()
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": items, "unread": unread, "unreadByFilter": byFilter})
}

func (h *Handler) markRead(w http.ResponseWriter, r *http.Request) {
	if _, err := h.DB.Exec(r.Context(), `UPDATE notifications SET read_at = now() WHERE user_id = $1::uuid AND read_at IS NULL`,
		auth.ViewerFrom(r.Context()).ID); err != nil {
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
