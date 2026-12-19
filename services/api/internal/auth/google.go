package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"mirror/api/internal/httpx"
)

// Google sign-in (OAuth 2.0 authorization code flow).
//
// Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, and add this redirect URI in the
// Google Cloud console: <API_PUBLIC_URL>/v1/auth/google/callback
//
// Google does not reliably share a birthday, so new Google users still enter their
// date of birth on the web app's /signup/google page.

const (
	googleAuthURL     = "https://accounts.google.com/o/oauth2/v2/auth"
	googleTokenURL    = "https://oauth2.googleapis.com/token"
	googleUserinfoURL = "https://openidconnect.googleapis.com/v1/userinfo"
	stateCookie       = "mirror_oauth_state"
)

var httpClient = &http.Client{Timeout: 10 * time.Second}

func (h *Handler) googleRedirectURI() string {
	return h.Cfg.PublicAPIURL + "/v1/auth/google/callback"
}

func (h *Handler) googleStart(w http.ResponseWriter, r *http.Request) {
	if !h.Cfg.GoogleEnabled() {
		httpx.Error(w, http.StatusNotImplemented, "google_off", "Google sign-in is not set up yet.")
		return
	}
	state := randomHex(16)
	h.setCookie(w, stateCookie, state, "/v1/auth/google", 10*time.Minute)
	q := url.Values{
		"client_id":     {h.Cfg.GoogleClientID},
		"redirect_uri":  {h.googleRedirectURI()},
		"response_type": {"code"},
		"scope":         {"openid email profile"},
		"state":         {state},
		"prompt":        {"select_account"},
	}
	http.Redirect(w, r, googleAuthURL+"?"+q.Encode(), http.StatusFound)
}

type googleUser struct {
	Sub           string `json:"sub"`
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	Name          string `json:"name"`
	Picture       string `json:"picture"`
}

func (h *Handler) googleCallback(w http.ResponseWriter, r *http.Request) {
	web := h.Cfg.WebOrigin
	fail := func(code string) { http.Redirect(w, r, web+"/login?error="+code, http.StatusFound) }

	c, err := r.Cookie(stateCookie)
	if err != nil || c.Value == "" || c.Value != r.URL.Query().Get("state") {
		fail("google_state")
		return
	}
	h.setCookie(w, stateCookie, "", "/v1/auth/google", -time.Second)
	code := r.URL.Query().Get("code")
	if code == "" {
		fail("google_cancelled")
		return
	}
	gu, err := h.googleProfile(r.Context(), code)
	if err != nil || gu.Sub == "" {
		slog.Error("google profile", "err", err)
		fail("google_failed")
		return
	}

	ctx := r.Context()
	var userID, status string
	err = h.DB.QueryRow(ctx, `
		SELECT u.id::text, u.status FROM auth_identities i JOIN users u ON u.id = i.user_id
		WHERE i.provider = 'google' AND i.provider_user_id = $1`, gu.Sub).Scan(&userID, &status)
	if err != nil && gu.EmailVerified && gu.Email != "" {
		// Same verified email as an existing account: link Google to it.
		if err = h.DB.QueryRow(ctx, `SELECT id::text, status FROM users WHERE email = $1`, strings.ToLower(gu.Email)).Scan(&userID, &status); err == nil {
			_, _ = h.DB.Exec(ctx, `INSERT INTO auth_identities (user_id, provider, provider_user_id) VALUES ($1::uuid, 'google', $2) ON CONFLICT DO NOTHING`, userID, gu.Sub)
		}
	}
	if err == nil {
		if status != "active" {
			fail(status)
			return
		}
		if err := h.startSession(w, r, userID); err != nil {
			fail("google_failed")
			return
		}
		http.Redirect(w, r, web+"/home", http.StatusFound)
		return
	}

	// New person: carry the Google details in a short-lived signed token to the sign-up page.
	token, err := SignJWT(Claims{Type: "google_signup", GoogleSub: gu.Sub, Email: strings.ToLower(gu.Email), Name: gu.Name, Picture: gu.Picture},
		h.Cfg.JWTSecret, 30*time.Minute)
	if err != nil {
		fail("google_failed")
		return
	}
	http.Redirect(w, r, web+"/signup/google?token="+url.QueryEscape(token)+"&name="+url.QueryEscape(gu.Name), http.StatusFound)
}

func (h *Handler) googleProfile(ctx context.Context, code string) (googleUser, error) {
	form := url.Values{
		"code":          {code},
		"client_id":     {h.Cfg.GoogleClientID},
		"client_secret": {h.Cfg.GoogleClientSecret},
		"redirect_uri":  {h.googleRedirectURI()},
		"grant_type":    {"authorization_code"},
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, googleTokenURL, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	var tok struct {
		AccessToken string `json:"access_token"`
	}
	if err := doJSON(req, &tok); err != nil {
		return googleUser{}, fmt.Errorf("token exchange: %w", err)
	}
	if tok.AccessToken == "" {
		return googleUser{}, errors.New("no access token")
	}
	req, _ = http.NewRequestWithContext(ctx, http.MethodGet, googleUserinfoURL, nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	var gu googleUser
	if err := doJSON(req, &gu); err != nil {
		return googleUser{}, fmt.Errorf("userinfo: %w", err)
	}
	return gu, nil
}

func doJSON(req *http.Request, dst any) error {
	resp, err := httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("status %d: %s", resp.StatusCode, truncate(string(body), 200))
	}
	return json.Unmarshal(body, dst)
}

func (h *Handler) googleComplete(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Token         string `json:"token"`
		DateOfBirth   string `json:"dateOfBirth"`
		Username      string `json:"username"`
		GuardianEmail string `json:"guardianEmail"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	c, err := ParseJWT(req.Token, h.Cfg.JWTSecret, "google_signup")
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_token", "That sign-up link expired. Start again with Google.")
		return
	}
	h.createAccount(w, r, newAccount{
		Email: c.Email, EmailVerified: c.Email != "", DateOfBirth: req.DateOfBirth, Username: req.Username,
		DisplayName: c.Name, GuardianEmail: req.GuardianEmail, GoogleSub: c.GoogleSub,
	})
}
