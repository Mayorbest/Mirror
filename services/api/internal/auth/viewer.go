package auth

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"mirror/api/internal/httpx"
)

// Viewer is the signed-in person making the request.
type Viewer struct {
	ID          string
	Username    string
	Role        string
	DateOfBirth time.Time
}

func (v *Viewer) IsAdult() bool { return AgeOn(v.DateOfBirth, time.Now()) >= 18 }
func (v *Viewer) IsAdmin() bool { return v.Role == "admin" }

// AgeCap is the highest community min_age this person may see: 18 for adults,
// 13 for teens and for signed-out visitors (whose age is unknown).
func AgeCap(v *Viewer) int {
	if v != nil && v.IsAdult() {
		return 18
	}
	return 13
}

// ID returns the viewer's id, or nil for SQL when signed out.
func ID(v *Viewer) any {
	if v == nil {
		return nil
	}
	return v.ID
}

type ctxKey struct{}

// ViewerFrom returns the signed-in viewer, or nil.
func ViewerFrom(ctx context.Context) *Viewer {
	v, _ := ctx.Value(ctxKey{}).(*Viewer)
	return v
}

const (
	accessCookie  = "mirror_at"
	refreshCookie = "mirror_rt"
	accessTTL     = 15 * time.Minute
	refreshTTL    = 30 * 24 * time.Hour
)

// Authenticate attaches the Viewer to the request when a valid access token is present.
// It never rejects a request; handlers decide with Require / RequireAdmin.
func Authenticate(db *pgxpool.Pool, secret string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			token := ""
			if h := r.Header.Get("Authorization"); strings.HasPrefix(h, "Bearer ") {
				token = strings.TrimPrefix(h, "Bearer ")
			} else if c, err := r.Cookie(accessCookie); err == nil {
				token = c.Value
			}
			if token == "" {
				next.ServeHTTP(w, r)
				return
			}
			claims, err := ParseJWT(token, secret, "access")
			if err != nil {
				next.ServeHTTP(w, r)
				return
			}
			var v Viewer
			err = db.QueryRow(r.Context(), `
				SELECT u.id::text, p.username::text, u.role, u.date_of_birth
				FROM users u JOIN profiles p ON p.user_id = u.id
				WHERE u.id = $1::uuid AND u.status = 'active'`, claims.Subject,
			).Scan(&v.ID, &v.Username, &v.Role, &v.DateOfBirth)
			if err != nil { // deleted, banned, suspended: treat as signed out
				next.ServeHTTP(w, r)
				return
			}
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, &v)))
		})
	}
}

// Require rejects signed-out requests with 401.
func Require(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if ViewerFrom(r.Context()) == nil {
			httpx.Error(w, http.StatusUnauthorized, "signed_out", "Sign in first.")
			return
		}
		next(w, r)
	}
}

// RequireAdmin allows only admins.
func RequireAdmin(next http.HandlerFunc) http.HandlerFunc {
	return Require(func(w http.ResponseWriter, r *http.Request) {
		if !ViewerFrom(r.Context()).IsAdmin() {
			httpx.Error(w, http.StatusForbidden, "admin_only", "Only Mirror admins can do this.")
			return
		}
		next(w, r)
	})
}
