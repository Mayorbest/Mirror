// Package auth handles sign-up (with the age rules), guardian consent, sign-in,
// sessions, Google sign-in and the signed-in user's own account.
package auth

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"mirror/api/internal/config"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
	mailer "mirror/api/internal/mail"
	"mirror/api/internal/media"
)

type Handler struct {
	DB      *pgxpool.Pool
	Mail    mailer.Mailer
	Cfg     config.Config
	limiter *httpx.RateLimiter
}

func New(db *pgxpool.Pool, m mailer.Mailer, cfg config.Config) *Handler {
	return &Handler{DB: db, Mail: m, Cfg: cfg, limiter: httpx.NewRateLimiter(30, time.Minute)} // 30 a minute per address: room for a group signing up on the same Wi-Fi
}

func (h *Handler) Routes(mux *http.ServeMux) {
	mux.HandleFunc("POST /v1/auth/signup", h.limiter.Limit(h.signUp))
	mux.HandleFunc("POST /v1/auth/login", h.limiter.Limit(h.logIn))
	mux.HandleFunc("POST /v1/auth/password/forgot", h.limiter.Limit(h.forgotPassword))
	mux.HandleFunc("POST /v1/auth/password/reset", h.limiter.Limit(h.resetPassword))
	mux.HandleFunc("POST /v1/auth/refresh", h.refresh)
	mux.HandleFunc("POST /v1/auth/logout", h.logOut)
	mux.HandleFunc("GET /v1/auth/guardian-consent/{token}", h.getConsent)
	mux.HandleFunc("POST /v1/auth/guardian-consent/{token}", h.decideConsent)
	mux.HandleFunc("POST /v1/auth/guardian-consent/resend", h.limiter.Limit(h.resendConsent))
	mux.HandleFunc("GET /v1/auth/google/start", h.googleStart)
	mux.HandleFunc("GET /v1/auth/google/callback", h.googleCallback)
	mux.HandleFunc("POST /v1/auth/google/complete", h.limiter.Limit(h.googleComplete))
	mux.HandleFunc("GET /v1/me", Require(h.me))
	mux.HandleFunc("PATCH /v1/me", Require(h.updateMe))
	mux.HandleFunc("DELETE /v1/me", Require(h.deleteMe))
}

// ---------------------------------------------------------------- sign-up

var usernameRe = regexp.MustCompile(`^[a-z0-9_.]{3,30}$`)

type signUpRequest struct {
	Email         string `json:"email"`
	Password      string `json:"password"`
	DateOfBirth   string `json:"dateOfBirth"`
	Username      string `json:"username"`
	DisplayName   string `json:"displayName"`
	GuardianEmail string `json:"guardianEmail"`
}

type signUpResponse struct {
	User              User `json:"user"`
	GuardianEmailSent bool `json:"guardianEmailSent"`
}

// newAccount is what both email and Google sign-up need.
type newAccount struct {
	Email         string
	EmailVerified bool
	PasswordHash  *string
	DateOfBirth   string
	Username      string
	DisplayName   string
	AvatarURL     string
	GuardianEmail string
	GoogleSub     string
}

func validEmail(s string) bool {
	a, err := mail.ParseAddress(s)
	return err == nil && a.Address == s && len(s) <= 254
}

func (h *Handler) signUp(w http.ResponseWriter, r *http.Request) {
	var req signUpRequest
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	if !validEmail(req.Email) {
		httpx.Error(w, http.StatusBadRequest, "bad_email", "Enter a valid email address.")
		return
	}
	if len(req.Password) < 8 || len(req.Password) > 200 {
		httpx.Error(w, http.StatusBadRequest, "weak_password", "Use at least 8 characters for your password.")
		return
	}
	hash, err := HashPassword(req.Password)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	h.createAccount(w, r, newAccount{
		Email: req.Email, PasswordHash: &hash, DateOfBirth: req.DateOfBirth,
		Username: req.Username, DisplayName: req.DisplayName, GuardianEmail: req.GuardianEmail,
	})
}

// createAccount applies the age rules, saves the user, emails the guardian for teens,
// and signs adults straight in.
func (h *Handler) createAccount(w http.ResponseWriter, r *http.Request, a newAccount) {
	ctx := r.Context()
	dob, err := time.Parse("2006-01-02", a.DateOfBirth)
	if err != nil || dob.After(time.Now()) || dob.Year() < 1900 {
		httpx.Error(w, http.StatusBadRequest, "bad_date_of_birth", "Enter your real date of birth.")
		return
	}
	age := AgeOn(dob, time.Now())
	if age < 13 {
		// Nothing is stored for under-13s.
		httpx.Error(w, http.StatusUnprocessableEntity, "too_young", "Sorry, Mirror is for ages 13 and up.")
		return
	}
	a.Username = strings.ToLower(strings.TrimSpace(a.Username))
	if !usernameRe.MatchString(a.Username) {
		httpx.Error(w, http.StatusBadRequest, "bad_username", "Usernames are 3 to 30 characters: letters, numbers, _ and .")
		return
	}
	a.DisplayName = strings.TrimSpace(a.DisplayName)
	if len([]rune(a.DisplayName)) > 60 {
		httpx.Error(w, http.StatusBadRequest, "bad_display_name", "Display names are up to 60 characters.")
		return
	}

	teen := age < 18
	accountType, status := "member", "active"
	a.GuardianEmail = strings.ToLower(strings.TrimSpace(a.GuardianEmail))
	if teen {
		accountType, status = "teen", "pending_guardian"
		if !validEmail(a.GuardianEmail) {
			httpx.Error(w, http.StatusBadRequest, "guardian_email_required", "Because you're under 18, enter a parent or guardian's email.")
			return
		}
		if a.GuardianEmail == a.Email {
			httpx.Error(w, http.StatusBadRequest, "guardian_email_same", "Your guardian's email must be different from yours.")
			return
		}
	}

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	defer tx.Rollback(ctx) //nolint:errcheck // no-op after Commit

	var userID string
	err = tx.QueryRow(ctx, `
		INSERT INTO users (email, email_verified, password_hash, date_of_birth, account_type, status)
		VALUES (NULLIF($1, ''), $2, $3, $4::date, $5, $6) RETURNING id::text`,
		a.Email, a.EmailVerified, a.PasswordHash, a.DateOfBirth, accountType, status,
	).Scan(&userID)
	if err != nil {
		if database.UniqueViolation(err) == "users_email_key" {
			httpx.Error(w, http.StatusConflict, "email_taken", "That email already has an account. Try signing in.")
			return
		}
		slog.Error("insert user", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO profiles (user_id, username, display_name, avatar_url)
		VALUES ($1::uuid, $2, NULLIF($3, ''), NULLIF($4, ''))`,
		userID, a.Username, a.DisplayName, a.AvatarURL)
	if err != nil {
		if database.UniqueViolation(err) == "profiles_username_key" {
			httpx.Error(w, http.StatusConflict, "username_taken", "That username is taken. Try another.")
			return
		}
		slog.Error("insert profile", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	if a.GoogleSub != "" {
		if _, err = tx.Exec(ctx, `INSERT INTO auth_identities (user_id, provider, provider_user_id) VALUES ($1::uuid, 'google', $2)`,
			userID, a.GoogleSub); err != nil {
			httpx.Error(w, http.StatusConflict, "google_linked", "That Google account already has a Mirror account.")
			return
		}
	}
	var consentToken string
	if teen {
		consentToken, err = createConsent(ctx, tx, userID, a.GuardianEmail)
		if err != nil {
			slog.Error("create consent", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
			return
		}
	}
	if err := tx.Commit(ctx); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}

	welcome(ctx, h.DB, userID, a.DisplayName, a.Username)

	if teen {
		h.sendConsentEmail(ctx, a.GuardianEmail, a.Username, consentToken)
	} else if err := h.startSession(w, r, userID); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Account created, but signing in failed. Try signing in.")
		return
	}
	u, err := LoadUser(ctx, h.DB, userID)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	httpx.JSON(w, http.StatusCreated, signUpResponse{User: u, GuardianEmailSent: teen})
}

// ---------------------------------------------------------------- guardian consent

const consentTTL = 7 * 24 * time.Hour

func createConsent(ctx context.Context, tx pgx.Tx, userID, guardianEmail string) (string, error) {
	raw, hash, err := NewToken()
	if err != nil {
		return "", err
	}
	// Any older pending link stops working.
	if _, err := tx.Exec(ctx, `UPDATE guardian_consents SET status = 'expired' WHERE user_id = $1::uuid AND status = 'pending'`, userID); err != nil {
		return "", err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO guardian_consents (user_id, guardian_email, token_hash, expires_at)
		VALUES ($1::uuid, $2, $3, $4)`, userID, guardianEmail, hash, time.Now().Add(consentTTL))
	return raw, err
}

func (h *Handler) sendConsentEmail(ctx context.Context, to, username, token string) {
	link := fmt.Sprintf("%s/guardian/%s", h.Cfg.WebOrigin, token)
	body := fmt.Sprintf(`Hello,

@%s wants to join Mirror, a fashion, culture and lifestyle community, and gave your email as their parent or guardian.

With a teen account they can post, comment, follow people and join communities. Adults-only communities are hidden from them, and they cannot buy, sell or hire anyone.

Approve or decline here (the link works for 7 days):
%s

If you don't know who this is, ignore this email. The account stays switched off, and declined accounts are deleted.

The Mirror team`, username, link)
	sendCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
	defer cancel()
	if err := h.Mail.Send(sendCtx, to, "Approve @"+username+"'s Mirror account", body); err != nil {
		slog.Error("send guardian email", "err", err)
	}
}

type consentResponse struct {
	TeenUsername string    `json:"teenUsername"`
	Status       string    `json:"status"`
	ExpiresAt    time.Time `json:"expiresAt"`
}

func (h *Handler) findConsent(ctx context.Context, token string) (id, userID string, c consentResponse, err error) {
	err = h.DB.QueryRow(ctx, `
		SELECT g.id::text, g.user_id::text, p.username::text, g.status, g.expires_at
		FROM guardian_consents g JOIN profiles p ON p.user_id = g.user_id
		WHERE g.token_hash = $1`, HashToken(token),
	).Scan(&id, &userID, &c.TeenUsername, &c.Status, &c.ExpiresAt)
	if err == nil && c.Status == "pending" && time.Now().After(c.ExpiresAt) {
		c.Status = "expired"
		_, _ = h.DB.Exec(ctx, `UPDATE guardian_consents SET status = 'expired' WHERE id = $1::uuid`, id)
	}
	return
}

func (h *Handler) getConsent(w http.ResponseWriter, r *http.Request) {
	_, _, c, err := h.findConsent(r.Context(), r.PathValue("token"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "This link is not valid.")
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

func (h *Handler) decideConsent(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Approve bool `json:"approve"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	id, userID, c, err := h.findConsent(ctx, r.PathValue("token"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "This link is not valid.")
		return
	}
	switch c.Status {
	case "expired":
		httpx.Error(w, http.StatusGone, "expired", "This link has expired. Ask the teen to send a new one from the sign-in page.")
		return
	case "approved", "declined":
		httpx.JSON(w, http.StatusOK, c) // already decided; answer the same
		return
	}

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	c.Status = "declined"
	if req.Approve {
		c.Status = "approved"
	}
	if _, err = tx.Exec(ctx, `
		UPDATE guardian_consents SET status = $2, decided_at = now(), decided_ip = NULLIF($3, '')::inet
		WHERE id = $1::uuid`, id, c.Status, httpx.ClientIP(r)); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	if req.Approve {
		_, err = tx.Exec(ctx, `UPDATE users SET status = 'active' WHERE id = $1::uuid AND status = 'pending_guardian'`, userID)
	} else {
		// Declined: delete the teen's data (the consent row goes with it).
		_, err = tx.Exec(ctx, `DELETE FROM users WHERE id = $1::uuid AND status = 'pending_guardian'`, userID)
	}
	if err != nil || tx.Commit(ctx) != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

func (h *Handler) resendConsent(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	var userID, username, guardian string
	err := h.DB.QueryRow(ctx, `
		SELECT u.id::text, p.username::text, g.guardian_email::text
		FROM users u
		JOIN profiles p ON p.user_id = u.id
		JOIN LATERAL (SELECT guardian_email FROM guardian_consents WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) g ON true
		WHERE u.email = $1 AND u.status = 'pending_guardian'`, strings.ToLower(strings.TrimSpace(req.Email)),
	).Scan(&userID, &username, &guardian)
	if err == nil {
		if tx, err := h.DB.Begin(ctx); err == nil {
			token, err := createConsent(ctx, tx, userID, guardian)
			if err == nil && tx.Commit(ctx) == nil {
				h.sendConsentEmail(ctx, guardian, username, token)
			} else {
				_ = tx.Rollback(ctx)
			}
		}
	}
	w.WriteHeader(http.StatusAccepted) // same answer either way
}

// ---------------------------------------------------------------- sessions

func (h *Handler) logIn(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	var id, status string
	var hash *string
	err := h.DB.QueryRow(ctx, `SELECT id::text, password_hash, status FROM users WHERE email = $1`,
		strings.ToLower(strings.TrimSpace(req.Email))).Scan(&id, &hash, &status)
	if err != nil || hash == nil || !CheckPassword(req.Password, *hash) {
		httpx.Error(w, http.StatusUnauthorized, "bad_credentials", "Wrong email or password.")
		return
	}
	if !h.allowedToSignIn(w, status) {
		return
	}
	if err := h.startSession(w, r, id); err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	u, err := LoadUser(ctx, h.DB, id)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	httpx.JSON(w, http.StatusOK, u)
}

func (h *Handler) allowedToSignIn(w http.ResponseWriter, status string) bool {
	switch status {
	case "active":
		return true
	case "pending_guardian":
		httpx.Error(w, http.StatusForbidden, "pending_guardian", "Your parent or guardian hasn't approved your account yet. Check with them, or send the email again.")
	case "banned":
		httpx.Error(w, http.StatusForbidden, "banned", "This account has been banned for breaking Mirror's rules.")
	default:
		httpx.Error(w, http.StatusForbidden, "suspended", "This account is suspended. Contact support.")
	}
	return false
}

func (h *Handler) startSession(w http.ResponseWriter, r *http.Request, userID string) error {
	raw, hash, err := NewToken()
	if err != nil {
		return err
	}
	if _, err = h.DB.Exec(r.Context(), `
		INSERT INTO sessions (user_id, refresh_token_hash, user_agent, ip, expires_at)
		VALUES ($1::uuid, $2, $3, NULLIF($4, '')::inet, $5)`,
		userID, hash, truncate(r.UserAgent(), 300), httpx.ClientIP(r), time.Now().Add(refreshTTL)); err != nil {
		return err
	}
	access, err := SignJWT(Claims{Subject: userID, Type: "access"}, h.Cfg.JWTSecret, accessTTL)
	if err != nil {
		return err
	}
	h.setCookie(w, accessCookie, access, "/", accessTTL)
	h.setCookie(w, refreshCookie, raw, "/v1/auth", refreshTTL)
	return nil
}

func (h *Handler) refresh(w http.ResponseWriter, r *http.Request) {
	c, err := r.Cookie(refreshCookie)
	if err != nil {
		httpx.Error(w, http.StatusUnauthorized, "signed_out", "Sign in first.")
		return
	}
	ctx := r.Context()
	var userID, status string
	// Rotate: the old refresh token is revoked as it is used.
	err = h.DB.QueryRow(ctx, `
		UPDATE sessions s SET revoked_at = now()
		FROM users u
		WHERE s.refresh_token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.id = s.user_id
		RETURNING s.user_id::text, u.status`, HashToken(c.Value)).Scan(&userID, &status)
	if err != nil || status != "active" {
		h.clearCookies(w)
		httpx.Error(w, http.StatusUnauthorized, "signed_out", "Your session ended. Sign in again.")
		return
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

func (h *Handler) logOut(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(refreshCookie); err == nil {
		_, _ = h.DB.Exec(r.Context(), `UPDATE sessions SET revoked_at = now() WHERE refresh_token_hash = $1 AND revoked_at IS NULL`, HashToken(c.Value))
	}
	h.clearCookies(w)
	w.WriteHeader(http.StatusNoContent)
}

// deleteMe permanently deletes the signed-in account. The person types their
// username to confirm. Everything tied to the account goes with it: profile, posts,
// comments, likes, follows, memberships, saved posts, notifications and sessions.
// The answer lists the account's uploaded photos so the web app can remove them
// from file storage too.
func (h *Handler) deleteMe(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Confirm string `json:"confirm"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ctx := r.Context()
	v := ViewerFrom(ctx)
	if !strings.EqualFold(strings.TrimPrefix(strings.TrimSpace(req.Confirm), "@"), v.Username) {
		httpx.Error(w, http.StatusBadRequest, "confirm_mismatch", "Type your username exactly to confirm.")
		return
	}
	// Money may be held for open orders: those must finish first.
	var open bool
	if err := h.DB.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM orders
		WHERE (buyer_id = $1::uuid OR seller_id = $1::uuid) AND status IN ('paid', 'shipped', 'delivered', 'disputed'))`,
		v.ID).Scan(&open); err == nil && open {
		httpx.Error(w, http.StatusConflict, "open_orders", "You have orders still in progress. Finish or cancel them first, then delete your account.")
		return
	}
	photos := []string{}
	rows, err := h.DB.Query(ctx, `
		SELECT u FROM (
		  SELECT avatar_url AS u FROM profiles WHERE user_id = $1::uuid
		  UNION SELECT banner_url FROM profiles WHERE user_id = $1::uuid
		  UNION SELECT unnest(media) FROM posts WHERE author_id = $1::uuid
		  UNION SELECT logo_url FROM stores WHERE owner_id = $1::uuid
		  UNION SELECT banner_url FROM stores WHERE owner_id = $1::uuid
		  UNION SELECT unnest(p.images) FROM products p JOIN stores s ON s.id = p.store_id WHERE s.owner_id = $1::uuid
		) x WHERE u IS NOT NULL`, v.ID)
	if err == nil {
		for rows.Next() {
			var u string
			if rows.Scan(&u) == nil && media.Allowed(h.Cfg.MediaPrefixes(), u) {
				photos = append(photos, u)
			}
		}
		rows.Close()
	}
	if _, err := h.DB.Exec(ctx, `DELETE FROM users WHERE id = $1::uuid`, v.ID); err != nil {
		slog.Error("delete account", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	slog.Info("account deleted", "user", v.ID, "photos", len(photos))
	h.clearCookies(w)
	httpx.JSON(w, http.StatusOK, map[string]any{"media": photos})
}

func (h *Handler) setCookie(w http.ResponseWriter, name, value, path string, ttl time.Duration) {
	http.SetCookie(w, &http.Cookie{
		Name: name, Value: value, Path: path, MaxAge: int(ttl.Seconds()),
		HttpOnly: true, Secure: h.Cfg.SecureCookies(), SameSite: http.SameSiteLaxMode,
	})
}

func (h *Handler) clearCookies(w http.ResponseWriter) {
	h.setCookie(w, accessCookie, "", "/", -time.Second)
	h.setCookie(w, refreshCookie, "", "/v1/auth", -time.Second)
}

// RevokeAllSessions signs a user out everywhere (used when banning).
func RevokeAllSessions(ctx context.Context, q database.Execer, userID string) error {
	_, err := q.Exec(ctx, `UPDATE sessions SET revoked_at = now() WHERE user_id = $1::uuid AND revoked_at IS NULL`, userID)
	return err
}

// ---------------------------------------------------------------- the signed-in user

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	u, err := LoadUser(r.Context(), h.DB, ViewerFrom(r.Context()).ID)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	httpx.JSON(w, http.StatusOK, u)
}

var (
	instagramRe = regexp.MustCompile(`^[A-Za-z0-9_.]{1,30}$`)
	xHandleRe   = regexp.MustCompile(`^[A-Za-z0-9_]{1,15}$`)
	tiktokRe    = regexp.MustCompile(`^[A-Za-z0-9_.]{2,24}$`)
)

// Badges people can pick for their profile (up to five). Keep in step with the
// web app's list and the API spec.
var Badges = []string{
	"Tailoring", "Native wear", "Streetwear", "Vintage", "Thrift", "Made-to-order", "Lagos-made",
	"Sustainable", "Knitwear", "Accessories", "Jewellery", "Footwear", "Beauty", "Hair",
	"Makeup", "Styling", "Photography", "Modelling", "Fabrics", "Luxury", "Minimalist", "Avant-garde",
}

func validBadge(b string) bool {
	for _, x := range Badges {
		if x == b {
			return true
		}
	}
	return false
}

// cleanWebsite accepts "mirror.ng" or "https://mirror.ng/page" and returns an https or http link.
func cleanWebsite(s string) (string, bool) {
	if s == "" {
		return "", true
	}
	if !strings.HasPrefix(s, "http://") && !strings.HasPrefix(s, "https://") {
		s = "https://" + s
	}
	u, err := url.Parse(s)
	if err != nil || u.Host == "" || !strings.Contains(u.Host, ".") || len(s) > 200 || strings.ContainsAny(s, " <>\"") {
		return "", false
	}
	return u.String(), true
}

func (h *Handler) updateMe(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DisplayName        *string   `json:"displayName"`
		Bio                *string   `json:"bio"`
		AvatarURL          *string   `json:"avatarUrl"`
		BannerURL          *string   `json:"bannerUrl"`
		Instagram          *string   `json:"instagram"`
		XHandle            *string   `json:"xHandle"`
		TikTok             *string   `json:"tiktok"`
		Pronouns           *string   `json:"pronouns"`
		Location           *string   `json:"location"`
		Website            *string   `json:"website"`
		Currently          *string   `json:"currently"`
		OpenForCommissions *bool     `json:"openForCommissions"`
		Badges             *[]string `json:"badges"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	trim := func(p *string) string {
		if p == nil {
			return ""
		}
		return strings.TrimSpace(*p)
	}
	handle := func(p *string) string { return strings.TrimPrefix(trim(p), "@") }
	name, bio, avatar, banner := trim(req.DisplayName), trim(req.Bio), trim(req.AvatarURL), trim(req.BannerURL)
	ig, x, tt := handle(req.Instagram), handle(req.XHandle), handle(req.TikTok)
	pronouns, location, currently := trim(req.Pronouns), trim(req.Location), trim(req.Currently)
	website, websiteOK := cleanWebsite(trim(req.Website))
	bad := func(code, msg string) { httpx.Error(w, http.StatusBadRequest, code, msg) }
	allowedImage := func(u string) bool {
		if u == "" || media.Allowed(h.Cfg.MediaPrefixes(), u) {
			return true
		}
		slog.Warn("image link not from our storage", "url", u, "allowed", h.Cfg.MediaPrefixes())
		return false
	}
	switch {
	case len([]rune(name)) > 60:
		bad("bad_display_name", "Display names are up to 60 characters.")
		return
	case len([]rune(bio)) > 300:
		bad("bad_bio", "Bios are up to 300 characters.")
		return
	case !allowedImage(avatar):
		bad("bad_avatar", "Upload your photo first, then use the link it gives you.")
		return
	case !allowedImage(banner):
		bad("bad_banner", "Upload your banner first, then use the link it gives you.")
		return
	case ig != "" && !instagramRe.MatchString(ig):
		bad("bad_instagram", "Enter just your Instagram handle.")
		return
	case x != "" && !xHandleRe.MatchString(x):
		bad("bad_x", "Enter just your X handle (letters, numbers and _ only).")
		return
	case tt != "" && !tiktokRe.MatchString(tt):
		bad("bad_tiktok", "Enter just your TikTok handle.")
		return
	case len([]rune(pronouns)) > 30:
		bad("bad_pronouns", "Pronouns are up to 30 characters.")
		return
	case len([]rune(location)) > 60:
		bad("bad_location", "Locations are up to 60 characters.")
		return
	case len([]rune(currently)) > 120:
		bad("bad_currently", "Keep \"Currently\" to 120 characters.")
		return
	case !websiteOK:
		bad("bad_website", "Enter a website address, like mirror.ng.")
		return
	}
	var badges []string
	if req.Badges != nil {
		seen := map[string]bool{}
		for _, b := range *req.Badges {
			if !validBadge(b) {
				bad("bad_badge", "Pick badges from the list.")
				return
			}
			if !seen[b] {
				seen[b] = true
				badges = append(badges, b)
			}
		}
		if len(badges) > 5 {
			bad("too_many_badges", "Pick up to 5 badges.")
			return
		}
		if badges == nil {
			badges = []string{}
		}
	}
	id := ViewerFrom(r.Context()).ID
	_, err := h.DB.Exec(r.Context(), `
		UPDATE profiles SET
		  display_name = CASE WHEN $2  THEN NULLIF($3, '')  ELSE display_name END,
		  bio          = CASE WHEN $4  THEN NULLIF($5, '')  ELSE bio END,
		  avatar_url   = CASE WHEN $6  THEN NULLIF($7, '')  ELSE avatar_url END,
		  instagram    = CASE WHEN $8  THEN NULLIF($9, '')  ELSE instagram END,
		  banner_url   = CASE WHEN $10 THEN NULLIF($11, '') ELSE banner_url END,
		  x_handle     = CASE WHEN $12 THEN NULLIF($13, '') ELSE x_handle END,
		  tiktok       = CASE WHEN $14 THEN NULLIF($15, '') ELSE tiktok END,
		  pronouns     = CASE WHEN $16 THEN NULLIF($17, '') ELSE pronouns END,
		  location     = CASE WHEN $18 THEN NULLIF($19, '') ELSE location END,
		  website      = CASE WHEN $20 THEN NULLIF($21, '') ELSE website END,
		  currently    = CASE WHEN $22 THEN NULLIF($23, '') ELSE currently END,
		  open_for_commissions = COALESCE($24, open_for_commissions),
		  badges       = COALESCE($25, badges)
		WHERE user_id = $1::uuid`,
		id, req.DisplayName != nil, name, req.Bio != nil, bio, req.AvatarURL != nil, avatar, req.Instagram != nil, ig,
		req.BannerURL != nil, banner, req.XHandle != nil, x, req.TikTok != nil, tt,
		req.Pronouns != nil, pronouns, req.Location != nil, location, req.Website != nil, website,
		req.Currently != nil, currently, req.OpenForCommissions, badges)
	if err != nil {
		slog.Error("update profile", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
		return
	}
	h.me(w, r)
}

func truncate(s string, n int) string {
	if len(s) > n {
		return s[:n]
	}
	return s
}
