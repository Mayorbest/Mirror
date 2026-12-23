// Package moderation handles reports, strikes and bans.
//
// Rules (from the spec): posts show as posted. A rule break removes the content and
// gives the owner a strike; 5 strikes in 12 months bans the account. Sexual content
// involving a minor, confirmed fraud and credible threats are banned at once.
package moderation

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"mirror/api/internal/auth"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
	"mirror/api/internal/notify"
)

const strikesToBan = 5

type Handler struct {
	DB *pgxpool.Pool
}

func (h *Handler) Routes(mux *http.ServeMux) {
	mux.HandleFunc("POST /v1/reports", auth.Require(h.report))
	mux.HandleFunc("GET /v1/admin/reports", auth.RequireAdmin(h.list))
	mux.HandleFunc("POST /v1/admin/reports/{id}/resolve", auth.RequireAdmin(h.resolve))
}

var (
	uuidRe  = regexp.MustCompile(`^[0-9a-fA-F-]{36}$`)
	reasons = map[string]string{
		"spam": "spam", "harassment": "harassment", "pornography": "pornography",
		"minor_safety": "child safety", "scam": "a scam", "threat": "threats", "other": "breaking the rules",
	}
)

func (h *Handler) report(w http.ResponseWriter, r *http.Request) {
	var req struct {
		TargetType string `json:"targetType"`
		TargetID   string `json:"targetId"`
		Reason     string `json:"reason"`
		Details    string `json:"details"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	if _, ok := reasons[req.Reason]; !ok {
		httpx.Error(w, http.StatusBadRequest, "bad_reason", "Pick a reason for the report.")
		return
	}
	if len([]rune(req.Details)) > 1000 {
		httpx.Error(w, http.StatusBadRequest, "too_long", "Details are up to 1,000 characters.")
		return
	}
	target := req.TargetID
	var err error
	switch req.TargetType {
	case "post":
		err = h.exists(ctx, `SELECT 1 FROM posts WHERE id = $1::uuid`, target)
	case "comment":
		err = h.exists(ctx, `SELECT 1 FROM comments WHERE id = $1::uuid`, target)
	case "user":
		err = h.DB.QueryRow(ctx, `SELECT user_id::text FROM profiles WHERE username = $1`, strings.ToLower(target)).Scan(&target)
	case "product":
		err = h.exists(ctx, `SELECT 1 FROM products WHERE id = $1::uuid AND deleted_at IS NULL`, target)
	case "product_comment":
		err = h.exists(ctx, `SELECT 1 FROM product_comments WHERE id = $1::uuid`, target)
	default:
		httpx.Error(w, http.StatusBadRequest, "bad_target", "You can report a post, a comment, a product or a user.")
		return
	}
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "What you reported no longer exists.")
		return
	}
	_, err = h.DB.Exec(ctx, `
		INSERT INTO reports (reporter_id, target_type, target_id, reason, details)
		VALUES ($1::uuid, $2, $3, $4, NULLIF($5, ''))
		ON CONFLICT (reporter_id, target_type, target_id) WHERE status = 'open' DO NOTHING`,
		auth.ViewerFrom(ctx).ID, req.TargetType, target, req.Reason, strings.TrimSpace(req.Details))
	if err != nil {
		slog.Error("report", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	w.WriteHeader(http.StatusCreated)
}

func (h *Handler) exists(ctx context.Context, sql, id string) error {
	if !uuidRe.MatchString(id) {
		return pgx.ErrNoRows
	}
	var one int
	return h.DB.QueryRow(ctx, sql, id).Scan(&one)
}

// ---------------------------------------------------------------- admin queue

type Report struct {
	ID            string    `json:"id"`
	TargetType    string    `json:"targetType"`
	TargetID      string    `json:"targetId"`
	TargetPreview *string   `json:"targetPreview"`
	TargetOwner   *string   `json:"targetOwner"`
	Reason        string    `json:"reason"`
	Details       *string   `json:"details"`
	Status        string    `json:"status"`
	Resolution    *string   `json:"resolution"`
	Reporter      string    `json:"reporter"`
	CreatedAt     time.Time `json:"createdAt"`
}

const reportSelect = `
SELECT r.id::text, r.target_type, r.target_id,
       CASE r.target_type
         WHEN 'post'    THEN (SELECT left(body, 280) FROM posts    WHERE id = r.target_id::uuid)
         WHEN 'comment' THEN (SELECT left(body, 280) FROM comments WHERE id = r.target_id::uuid)
         WHEN 'product' THEN (SELECT left(title || ' · ' || COALESCE(description, ''), 280) FROM products WHERE id = r.target_id::uuid)
         WHEN 'product_comment' THEN (SELECT left(body, 280) FROM product_comments WHERE id = r.target_id::uuid)
       END,
       CASE r.target_type
         WHEN 'post'    THEN (SELECT pr.username::text FROM posts x    JOIN profiles pr ON pr.user_id = x.author_id WHERE x.id = r.target_id::uuid)
         WHEN 'comment' THEN (SELECT pr.username::text FROM comments x JOIN profiles pr ON pr.user_id = x.author_id WHERE x.id = r.target_id::uuid)
         WHEN 'product' THEN (SELECT pr.username::text FROM products x JOIN stores s ON s.id = x.store_id JOIN profiles pr ON pr.user_id = s.owner_id WHERE x.id = r.target_id::uuid)
         WHEN 'product_comment' THEN (SELECT pr.username::text FROM product_comments x JOIN profiles pr ON pr.user_id = x.author_id WHERE x.id = r.target_id::uuid)
         ELSE                (SELECT username::text FROM profiles WHERE user_id = r.target_id::uuid)
       END,
       r.reason, r.details, r.status, r.resolution, rp.username::text, r.created_at
FROM reports r JOIN profiles rp ON rp.user_id = r.reporter_id`

func scanReport(row interface{ Scan(...any) error }) (Report, error) {
	var x Report
	err := row.Scan(&x.ID, &x.TargetType, &x.TargetID, &x.TargetPreview, &x.TargetOwner,
		&x.Reason, &x.Details, &x.Status, &x.Resolution, &x.Reporter, &x.CreatedAt)
	return x, err
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	if status != "resolved" {
		status = "open"
	}
	// Child safety, threats and scams first, then oldest first.
	rows, err := h.DB.Query(r.Context(), reportSelect+`
		WHERE r.status = $1
		ORDER BY (r.reason IN ('minor_safety', 'threat', 'scam')) DESC, r.created_at
		LIMIT 200`, status)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	defer rows.Close()
	list := []Report{}
	for rows.Next() {
		x, err := scanReport(rows)
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
			return
		}
		list = append(list, x)
	}
	httpx.JSON(w, http.StatusOK, list)
}

func (h *Handler) resolve(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var req struct {
		Action string `json:"action"`
		Note   string `json:"note"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	if req.Action != "dismiss" && req.Action != "remove_and_strike" && req.Action != "ban" {
		httpx.Error(w, http.StatusBadRequest, "bad_action", "Action must be dismiss, remove_and_strike or ban.")
		return
	}
	if !uuidRe.MatchString(id) {
		httpx.Error(w, http.StatusNotFound, "not_found", "Report not found.")
		return
	}
	ctx := r.Context()
	admin := auth.ViewerFrom(ctx).ID

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	defer tx.Rollback(ctx) //nolint:errcheck

	var targetType, targetID, reason, status string
	if err := tx.QueryRow(ctx, `SELECT target_type, target_id, reason, status FROM reports WHERE id = $1::uuid FOR UPDATE`, id).
		Scan(&targetType, &targetID, &reason, &status); err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "Report not found.")
		return
	}
	if status == "open" {
		if err := h.apply(ctx, tx, req.Action, targetType, targetID, reason, id); err != nil {
			slog.Error("resolve report", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
			return
		}
		// Every open report about the same thing is settled together.
		if _, err := tx.Exec(ctx, `
			UPDATE reports SET status = 'resolved', resolution = $3, note = NULLIF($4, ''), resolved_by = $5::uuid, resolved_at = now()
			WHERE target_type = $1 AND target_id = $2 AND status = 'open'`,
			targetType, targetID, req.Action, strings.TrimSpace(req.Note), admin); err != nil {
			httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
			return
		}
	}
	if err := tx.Commit(ctx); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	x, err := scanReport(h.DB.QueryRow(ctx, reportSelect+` WHERE r.id = $1::uuid`, id))
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	httpx.JSON(w, http.StatusOK, x)
}

// apply removes content, adds strikes and bans, inside the caller's transaction.
func (h *Handler) apply(ctx context.Context, tx pgx.Tx, action, targetType, targetID, reason, reportID string) error {
	if action == "dismiss" {
		return nil
	}
	var owner string
	var err error
	switch targetType {
	case "post":
		err = tx.QueryRow(ctx, `UPDATE posts SET deleted_at = COALESCE(deleted_at, now()) WHERE id = $1::uuid RETURNING author_id::text`, targetID).Scan(&owner)
	case "comment":
		err = tx.QueryRow(ctx, `UPDATE comments SET deleted_at = COALESCE(deleted_at, now()) WHERE id = $1::uuid RETURNING author_id::text`, targetID).Scan(&owner)
	case "product":
		err = tx.QueryRow(ctx, `UPDATE products p SET deleted_at = COALESCE(p.deleted_at, now()) FROM stores s
			WHERE p.id = $1::uuid AND s.id = p.store_id RETURNING s.owner_id::text`, targetID).Scan(&owner)
	case "product_comment":
		err = tx.QueryRow(ctx, `UPDATE product_comments SET deleted_at = COALESCE(deleted_at, now()) WHERE id = $1::uuid RETURNING author_id::text`, targetID).Scan(&owner)
	default:
		owner = targetID
	}
	if err != nil {
		if database.IsNoRows(err) {
			return nil // content already gone
		}
		return err
	}

	ban := action == "ban"
	strikes := 0
	if !ban {
		if _, err := tx.Exec(ctx, `INSERT INTO strikes (user_id, report_id, reason) VALUES ($1::uuid, $2::uuid, $3)`, owner, reportID, reason); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `SELECT count(*)::int FROM strikes WHERE user_id = $1::uuid AND created_at > now() - interval '12 months'`, owner).Scan(&strikes); err != nil {
			return err
		}
		ban = strikes >= strikesToBan
	}
	if ban {
		if _, err := tx.Exec(ctx, `UPDATE users SET status = 'banned', banned_at = now() WHERE id = $1::uuid AND role <> 'admin'`, owner); err != nil {
			return err
		}
		return auth.RevokeAllSessions(ctx, tx, owner)
	}
	what := map[string]string{
		"post":            "One of your posts was removed for",
		"comment":         "One of your comments was removed for",
		"product":         "One of your product listings was removed for",
		"product_comment": "One of your product questions was removed for",
		"user":            "Your account was given a strike for",
	}[targetType]
	msg := fmt.Sprintf("%s %s. Strike %d of %d. At %d strikes the account is banned.",
		what, reasons[reason], strikes, strikesToBan, strikesToBan)
	notify.Send(ctx, tx, owner, "", "", "strike", msg)
	return nil
}
