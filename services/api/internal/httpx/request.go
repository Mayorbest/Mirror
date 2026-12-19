package httpx

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// DecodeJSON reads a JSON body into dst. On failure it writes a 400 and returns false.
func DecodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		Error(w, http.StatusBadRequest, "invalid_json", "The request body is not valid JSON for this endpoint.")
		return false
	}
	return true
}

// ClientIP returns the caller's IP. Behind a proxy, trust X-Forwarded-For's first entry.
func ClientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		return strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// SameOrigin blocks cross-site form posts (CSRF). A request that changes data is
// allowed when any of these is true:
//   - it has no Origin header (curl, mobile apps; browsers always send one on POST)
//   - the browser marks it Sec-Fetch-Site: same-origin (pages can't fake this header)
//   - its Origin is the same site the request was sent to (e.g. any Vercel address
//     of this deployment, where the site and API share one address)
//   - its Origin is one of the configured addresses (WEB_ORIGIN, API_PUBLIC_URL)
func SameOrigin(allowed ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodGet, http.MethodHead, http.MethodOptions:
				next.ServeHTTP(w, r)
				return
			}
			origin := r.Header.Get("Origin")
			if origin == "" || r.Header.Get("Sec-Fetch-Site") == "same-origin" || sameHost(origin, r) {
				next.ServeHTTP(w, r)
				return
			}
			for _, a := range allowed {
				if origin == a {
					next.ServeHTTP(w, r)
					return
				}
			}
			slog.Warn("blocked cross-site request", "origin", origin, "host", requestHost(r), "path", r.URL.Path, "allowed", allowed)
			Error(w, http.StatusForbidden, "bad_origin", "Requests must come from the Mirror app.")
		})
	}
}

// requestHost is the address the browser sent the request to. Behind Vercel's
// router that's in X-Forwarded-Host, which Vercel sets itself.
func requestHost(r *http.Request) string {
	if h := r.Header.Get("X-Forwarded-Host"); h != "" {
		return strings.TrimSpace(strings.Split(h, ",")[0])
	}
	return r.Host
}

func sameHost(origin string, r *http.Request) bool {
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}
	return strings.EqualFold(u.Host, requestHost(r))
}

// RateLimiter allows `limit` requests per `window` per key (usually an IP). In memory,
// so each API instance counts separately; move to Redis when running several instances.
type RateLimiter struct {
	mu     sync.Mutex
	limit  int
	window time.Duration
	hits   map[string][]time.Time
}

func NewRateLimiter(limit int, window time.Duration) *RateLimiter {
	return &RateLimiter{limit: limit, window: window, hits: map[string][]time.Time{}}
}

func (l *RateLimiter) Allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	cutoff := now.Add(-l.window)
	kept := l.hits[key][:0]
	for _, t := range l.hits[key] {
		if t.After(cutoff) {
			kept = append(kept, t)
		}
	}
	if len(kept) >= l.limit {
		l.hits[key] = kept
		return false
	}
	l.hits[key] = append(kept, now)
	if len(l.hits) > 50_000 { // keep memory bounded
		l.hits = map[string][]time.Time{}
	}
	return true
}

// Limit wraps a handler with the limiter, keyed by client IP.
func (l *RateLimiter) Limit(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !l.Allow(ClientIP(r)) {
			Error(w, http.StatusTooManyRequests, "rate_limited", "Too many attempts. Wait a minute and try again.")
			return
		}
		next(w, r)
	}
}

// Cursor marks a position in a newest-first list: the last item's time and id.
type Cursor struct {
	Time time.Time
	ID   string
}

func EncodeCursor(t time.Time, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(t.UTC().Format(time.RFC3339Nano) + "|" + id))
}

// DecodeCursor returns nil for an empty string.
func DecodeCursor(s string) (*Cursor, error) {
	if s == "" {
		return nil, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return nil, errors.New("bad cursor")
	}
	ts, id, ok := strings.Cut(string(raw), "|")
	if !ok {
		return nil, errors.New("bad cursor")
	}
	t, err := time.Parse(time.RFC3339Nano, ts)
	if err != nil {
		return nil, errors.New("bad cursor")
	}
	return &Cursor{Time: t, ID: id}, nil
}
