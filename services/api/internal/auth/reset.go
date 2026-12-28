package auth

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"mirror/api/internal/httpx"
)

// Forgot password. The answer to "send me a link" is always the same, whether or not
// the email has an account, so nobody can use it to find out who's on Mirror.
// A link works once, for an hour; using it signs the account out everywhere else.
// It also lets someone who signed up with Google add a password.

const (
	resetTTL      = time.Hour
	resetsPerHour = 3
)

func (h *Handler) forgotPassword(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if !validEmail(email) {
		httpx.Error(w, http.StatusBadRequest, "invalid_email", "Enter the email address you signed up with.")
		return
	}
	ctx := r.Context()
	var userID, username, status string
	err := h.DB.QueryRow(ctx, `SELECT u.id::text, COALESCE(p.username::text, ''), u.status FROM users u
		LEFT JOIN profiles p ON p.user_id = u.id WHERE u.email = $1`, email).Scan(&userID, &username, &status)
	if err == nil && status != "banned" {
		var recent int
		_ = h.DB.QueryRow(ctx, `SELECT count(*) FROM password_resets WHERE user_id = $1::uuid AND created_at > now() - interval '1 hour'`,
			userID).Scan(&recent)
		if recent < resetsPerHour {
			raw, hash, err := NewToken()
			if err == nil {
				_, err = h.DB.Exec(ctx, `INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2::uuid, $3)`,
					hash, userID, time.Now().Add(resetTTL))
			}
			if err != nil {
				slog.Error("password reset", "err", err)
			} else {
				h.sendResetEmail(ctx, email, username, raw)
			}
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]string{
		"message": "If that email has a Mirror account, we've sent a link to reset the password. Check your inbox and spam folder.",
	})
}

func (h *Handler) sendResetEmail(ctx context.Context, to, username, token string) {
	link := fmt.Sprintf("%s/reset?token=%s", h.Cfg.WebOrigin, token)
	name := "there"
	if username != "" {
		name = "@" + username
	}
	body := fmt.Sprintf(`Hi %s,

Someone asked to reset the password for your Mirror account. If it was you, choose a new password here (the link works once, for the next hour):
%s

If it wasn't you, ignore this email. Your password stays the same.

The Mirror team`, name, link)
	sendCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
	defer cancel()
	if err := h.Mail.Send(sendCtx, to, "Reset your Mirror password", body); err != nil {
		slog.Error("send reset email", "err", err)
	}
}

func (h *Handler) resetPassword(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	if len(req.Password) < 8 {
		httpx.Error(w, http.StatusBadRequest, "weak_password", "Use at least 8 characters for your password.")
		return
	}
	hash, err := HashPassword(req.Password)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	ctx := r.Context()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	defer tx.Rollback(ctx)
	var userID, status string
	err = tx.QueryRow(ctx, `
		UPDATE password_resets pr SET used_at = now()
		FROM users u
		WHERE pr.token_hash = $1 AND pr.used_at IS NULL AND pr.expires_at > now() AND u.id = pr.user_id
		RETURNING u.id::text, u.status`, HashToken(strings.TrimSpace(req.Token))).Scan(&userID, &status)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_token", "This link has expired or was already used. Ask for a new one.")
		return
	}
	if _, err := tx.Exec(ctx, `UPDATE users SET password_hash = $2 WHERE id = $1::uuid`, userID, hash); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	// Other links for this account stop working, and every device is signed out.
	if _, err := tx.Exec(ctx, `UPDATE password_resets SET used_at = now() WHERE user_id = $1::uuid AND used_at IS NULL`, userID); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	if err := RevokeAllSessions(ctx, tx, userID); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	if err := tx.Commit(ctx); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	if !h.allowedToSignIn(w, status) {
		return // password changed; the account still can't sign in (e.g. waiting for a guardian)
	}
	if err := h.startSession(w, r, userID); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	u, err := LoadUser(ctx, h.DB, userID)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	httpx.JSON(w, http.StatusOK, u)
}
