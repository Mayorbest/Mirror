// Package notify creates in-app notifications.
package notify

import (
	"context"
	"log/slog"

	"mirror/api/internal/database"
)

// Send notifies userID. actorID and postID may be "". Nobody is notified about their own actions.
// Failures are logged, never returned: a missed notification must not break the main action.
func Send(ctx context.Context, q database.Execer, userID, actorID, postID, kind, message string) {
	if userID == "" || userID == actorID {
		return
	}
	_, err := q.Exec(ctx, `
		INSERT INTO notifications (user_id, kind, actor_id, post_id, message)
		VALUES ($1::uuid, $2, NULLIF($3, '')::uuid, NULLIF($4, '')::uuid, $5)`,
		userID, kind, actorID, postID, message)
	if err != nil {
		slog.Error("notify", "err", err, "kind", kind)
	}
}

// SendCommunity is Send for community events (join requests, approvals, moderation).
func SendCommunity(ctx context.Context, q database.Execer, userID, actorID, communityID, kind, message string) {
	if userID == "" || userID == actorID {
		return
	}
	_, err := q.Exec(ctx, `
		INSERT INTO notifications (user_id, kind, actor_id, community_id, message)
		VALUES ($1::uuid, $2, NULLIF($3, '')::uuid, NULLIF($4, '')::uuid, $5)`,
		userID, kind, actorID, communityID, message)
	if err != nil {
		slog.Error("notify", "err", err, "kind", kind)
	}
}

// SendProduct is Send for product questions and answers.
func SendProduct(ctx context.Context, q database.Execer, userID, actorID, productID, kind, message string) {
	if userID == "" || userID == actorID {
		return
	}
	_, err := q.Exec(ctx, `
		INSERT INTO notifications (user_id, kind, actor_id, product_id, message)
		VALUES ($1::uuid, $2, NULLIF($3, '')::uuid, NULLIF($4, '')::uuid, $5)`,
		userID, kind, actorID, productID, message)
	if err != nil {
		slog.Error("notify", "err", err, "kind", kind)
	}
}
