// Command api runs the Mirror HTTP API.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"mirror/api/internal/ads"
	"mirror/api/internal/auth"
	"mirror/api/internal/config"
	"mirror/api/internal/database"
	"mirror/api/internal/health"
	"mirror/api/internal/httpx"
	"mirror/api/internal/mail"
	"mirror/api/internal/media"
	"mirror/api/internal/moderation"
	"mirror/api/internal/social"
	"mirror/api/internal/store"
)

// version is set at build time: go build -ldflags "-X main.version=1.2.3"
var version = "dev"

func main() {
	if err := run(); err != nil {
		slog.Error("api stopped", "err", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	if cfg.IsProduction() {
		slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	db, err := database.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer db.Close()

	mailer, err := mail.New(cfg.SMTPURL, cfg.EmailFrom)
	if err != nil {
		return err
	}
	mediaHandler, err := media.New(cfg.MediaDir, cfg.PublicAPIURL)
	if err != nil {
		return err
	}
	adsHandler := &ads.Handler{DB: db, MediaPrefixes: cfg.MediaPrefixes()}

	mux := http.NewServeMux()
	mux.Handle("GET /health", health.Handler{DB: db, Version: version})
	auth.New(db, mailer, cfg).Routes(mux)
	mediaHandler.Routes(mux, auth.Require)
	(&social.Handler{DB: db, Cfg: cfg, PickAds: adsHandler.Pick}).Routes(mux)
	(&moderation.Handler{DB: db}).Routes(mux)
	(&store.Handler{DB: db, Cfg: cfg}).Routes(mux)
	adsHandler.Routes(mux)

	handler := httpx.Chain(mux,
		httpx.Recover,
		httpx.Logger,
		httpx.CORS(cfg.WebOrigin),
		httpx.SameOrigin(cfg.WebOrigin, cfg.PublicAPIURL),
		auth.Authenticate(db, cfg.JWTSecret),
	)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second, // image uploads
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		slog.Info("api listening", "port", cfg.Port, "env", cfg.Env, "version", version,
			"google", cfg.GoogleEnabled(), "smtp", cfg.SMTPURL != "")
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
	}

	slog.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return srv.Shutdown(shutdownCtx)
}
