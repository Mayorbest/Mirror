// Package database opens the PostgreSQL connection pool.
package database

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Connect opens a pool and checks the database answers within 5 seconds.
func Connect(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("parse DATABASE_URL: %w", err)
	}
	// On Vercel many small copies of the API run at once, so each keeps few connections.
	// Use the database's pooled connection string there (Neon: the "-pooler" host).
	cfg.MaxConns = 20
	if os.Getenv("VERCEL") != "" {
		cfg.MaxConns = 4
	}
	cfg.MaxConnIdleTime = 5 * time.Minute

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("open pool: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}
	return pool, nil
}

// SchemaVersion is the database step this code needs (the highest number in
// migrations/ and infra/neon-update-NNN.sql). Bump it with every new migration.
const SchemaVersion = 14

// CheckVersion logs a clear warning when the database is behind the code, which
// otherwise shows up as "Something went wrong" on whichever screen needs the new parts.
func CheckVersion(ctx context.Context, pool *pgxpool.Pool) {
	var v int
	if err := pool.QueryRow(ctx, `SELECT version FROM schema_migrations`).Scan(&v); err != nil {
		slog.Warn("couldn't read the database version", "err", err)
		return
	}
	if v < SchemaVersion {
		slog.Warn(fmt.Sprintf("DATABASE IS OUT OF DATE: it is at step %d, this code needs step %d. "+
			"Run infra/neon-update-%03d.sql (and any earlier ones) in Neon's SQL Editor.", v, SchemaVersion, v+1))
	}
}
