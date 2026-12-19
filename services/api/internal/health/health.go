// Package health serves GET /health.
package health

import (
	"context"
	"net/http"
	"time"

	"mirror/api/internal/httpx"
)

// Pinger is anything that can check the database is reachable (pgxpool.Pool is one).
type Pinger interface {
	Ping(ctx context.Context) error
}

// Response matches the Health schema in packages/api-spec/openapi.yaml.
type Response struct {
	Status   string `json:"status"`   // ok | degraded
	Database string `json:"database"` // ok | down
	Version  string `json:"version,omitempty"`
}

type Handler struct {
	DB      Pinger
	Version string
}

func (h Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	resp := Response{Status: "ok", Database: "ok", Version: h.Version}
	status := http.StatusOK
	if err := h.DB.Ping(ctx); err != nil {
		resp.Status, resp.Database = "degraded", "down"
		status = http.StatusServiceUnavailable
	}
	httpx.JSON(w, status, resp)
}
