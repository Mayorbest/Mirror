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
	MediaDir     string // where uploaded images are stored (local disk for now)

	SMTPURL   string // smtp://user:pass@host:587 ; empty prints emails to the log
	EmailFrom string

	GoogleClientID     string
	GoogleClientSecret string
}

const devSecret = "dev-only-secret-change-me"

// Load reads the environment. It fails fast on settings the API cannot run without.
func Load() (Config, error) {
	c := Config{
		Env:                getenv("APP_ENV", "development"),
		Port:               getenv("API_PORT", "8080"),
		DatabaseURL:        os.Getenv("DATABASE_URL"),
		WebOrigin:          strings.TrimRight(getenv("WEB_ORIGIN", "http://localhost:3000"), "/"),
		PublicAPIURL:       strings.TrimRight(getenv("API_PUBLIC_URL", "http://localhost:8080"), "/"),
		JWTSecret:          getenv("JWT_SECRET", devSecret),
		MediaDir:           getenv("MEDIA_DIR", "./data/media"),
		SMTPURL:            os.Getenv("SMTP_URL"),
		EmailFrom:          getenv("EMAIL_FROM", "Mirror <no-reply@mirror.app>"),
		GoogleClientID:     os.Getenv("GOOGLE_CLIENT_ID"),
		GoogleClientSecret: os.Getenv("GOOGLE_CLIENT_SECRET"),
	}

	var errs []error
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
