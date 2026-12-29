// Package config reads the API's settings from environment variables.
package config

import (
	"errors"
	"fmt"
	"os"
	"strings"
)

type Config struct {
	Env          string // development | staging | production
	Port         string
	DatabaseURL  string
	WebOrigin    string // the web app's URL: CORS origin and base for links in emails
	PublicAPIURL string // this API's public URL: base for media links and OAuth callbacks
	JWTSecret    string
	MediaDir     string // where uploaded images are stored when no cloud storage is set up
	// MediaURLPrefix is the start of image links from cloud storage (e.g. the Vercel Blob
	// store URL + "/media/"). Posts may only attach images from here or from this API.
	MediaURLPrefix string

	SMTPURL   string // smtp://user:pass@host:587 ; empty prints emails to the log
	EmailFrom string

	GoogleClientID     string
	GoogleClientSecret string

	// Flutterwave. Test keys (FLWSECK_TEST-...) use the sandbox: no real money moves.
	FLWSecretKey   string
	FLWWebhookHash string // the "secret hash" set in Flutterwave's webhook settings
	FLWBaseURL     string
	// PaymentHoldMode is where held money sits: "ledger" (Mirror's Flutterwave balance; the
	// only mode available now) or "escrow" (Flutterwave holds it; needs Flutterwave to enable it).
	PaymentHoldMode string
	CronSecret      string // Vercel Cron sends this to /v1/cron/orders

	// Cloudflare R2 for videos. All five set = video posts on; any missing = off.
	R2AccountID string
	R2AccessKey string
	R2SecretKey string
	R2Bucket    string
	R2PublicURL string // e.g. https://pub-xxxx.r2.dev or https://media.yourdomain
	R2Playback  string // "public" to play from R2PublicURL; otherwise signed links (default)
}

// VideosOn reports whether video uploads are set up.
func (c Config) VideosOn() bool {
	return c.R2AccountID != "" && c.R2AccessKey != "" && c.R2SecretKey != "" && c.R2Bucket != "" && c.R2PublicURL != ""
}

const devSecret = "dev-only-secret-change-me"

// Load reads the environment. It fails fast on settings the API cannot run without.
func Load() (Config, error) {
	LoadDotEnv()
	c := Config{
		Env:                getenv("APP_ENV", "development"),
		Port:               getenv("PORT", getenv("API_PORT", "8080")), // hosts like Vercel set PORT
		DatabaseURL:        os.Getenv("DATABASE_URL"),
		WebOrigin:          strings.TrimRight(getenv("WEB_ORIGIN", "http://localhost:3000"), "/"),
		PublicAPIURL:       strings.TrimRight(getenv("API_PUBLIC_URL", "http://localhost:8080"), "/"),
		JWTSecret:          getenv("JWT_SECRET", devSecret),
		MediaDir:           getenv("MEDIA_DIR", defaultMediaDir()),
		MediaURLPrefix:     strings.TrimSpace(os.Getenv("MEDIA_URL_PREFIX")),
		SMTPURL:            os.Getenv("SMTP_URL"),
		EmailFrom:          getenv("EMAIL_FROM", "Mirror <no-reply@mirror.app>"),
		GoogleClientID:     os.Getenv("GOOGLE_CLIENT_ID"),
		GoogleClientSecret: os.Getenv("GOOGLE_CLIENT_SECRET"),
		FLWSecretKey:       strings.TrimSpace(os.Getenv("FLW_SECRET_KEY")),
		FLWWebhookHash:     strings.TrimSpace(os.Getenv("FLW_WEBHOOK_HASH")),
		FLWBaseURL:         strings.TrimSpace(os.Getenv("FLW_BASE_URL")),
		PaymentHoldMode:    getenv("PAYMENT_HOLD_MODE", "ledger"),
		R2AccountID:        strings.TrimSpace(os.Getenv("R2_ACCOUNT_ID")),
		R2AccessKey:        strings.TrimSpace(os.Getenv("R2_ACCESS_KEY_ID")),
		R2SecretKey:        strings.TrimSpace(os.Getenv("R2_SECRET_ACCESS_KEY")),
		R2Bucket:           strings.TrimSpace(os.Getenv("R2_BUCKET")),
		R2PublicURL:        strings.TrimRight(strings.TrimSpace(os.Getenv("R2_PUBLIC_URL")), "/"),
		R2Playback:         strings.ToLower(strings.TrimSpace(os.Getenv("R2_PLAYBACK"))),
		CronSecret:         strings.TrimSpace(os.Getenv("CRON_SECRET")),
	}

	var errs []error
	switch c.PaymentHoldMode {
	case "ledger":
	case "escrow":
		errs = append(errs, errors.New("PAYMENT_HOLD_MODE=escrow isn't built yet: Flutterwave hasn't enabled escrow for this account. Use ledger"))
	default:
		errs = append(errs, errors.New("PAYMENT_HOLD_MODE must be ledger"))
	}
	if c.Env == "production" && strings.Contains(c.FLWSecretKey, "_TEST") {
		errs = append(errs, errors.New("FLW_SECRET_KEY is a test key but APP_ENV is production"))
	}
	if c.DatabaseURL == "" {
		errs = append(errs, errors.New("DATABASE_URL is required"))
	}
	if c.IsProduction() {
		if c.JWTSecret == devSecret || c.JWTSecret == "change-me" || len(c.JWTSecret) < 32 {
			errs = append(errs, errors.New("JWT_SECRET must be a random string of 32+ characters in production"))
		}
		if !strings.HasPrefix(c.WebOrigin, "https://") || !strings.HasPrefix(c.PublicAPIURL, "https://") {
			errs = append(errs, errors.New("WEB_ORIGIN and API_PUBLIC_URL must use https in production"))
		}
	}
	if len(errs) > 0 {
		return Config{}, fmt.Errorf("config: %w", errors.Join(errs...))
	}
	return c, nil
}

func (c Config) IsProduction() bool { return c.Env == "production" }

// MediaPrefixes lists the link prefixes that count as images we stored.
func (c Config) MediaPrefixes() []string {
	p := []string{c.PublicAPIURL + "/media/"}
	if c.MediaURLPrefix != "" {
		p = append(p, strings.TrimRight(c.MediaURLPrefix, "/")+"/")
	}
	if b := BlobMediaPrefix(os.Getenv("BLOB_READ_WRITE_TOKEN")); b != "" {
		p = append(p, b)
	}
	return p
}

// BlobMediaPrefix works out the Vercel Blob folder for images from the store's token
// (vercel_blob_rw_<storeId>_<secret>), so MEDIA_URL_PREFIX doesn't have to be set by hand.
// Only the store ID is used; the secret part never leaves this function.
func BlobMediaPrefix(token string) string {
	parts := strings.Split(token, "_")
	if len(parts) < 5 || parts[0] != "vercel" || parts[1] != "blob" || parts[3] == "" {
		return ""
	}
	return "https://" + strings.ToLower(parts[3]) + ".public.blob.vercel-storage.com/media/"
}

// On Vercel only /tmp is writable; elsewhere keep uploads next to the API.
func defaultMediaDir() string {
	if os.Getenv("VERCEL") != "" {
		return "/tmp/mirror-media"
	}
	return "./data/media"
}

// SecureCookies is true whenever the site runs over https.
func (c Config) SecureCookies() bool { return strings.HasPrefix(c.PublicAPIURL, "https://") }

// GoogleEnabled reports whether Google sign-in is configured.
func (c Config) GoogleEnabled() bool { return c.GoogleClientID != "" && c.GoogleClientSecret != "" }

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
