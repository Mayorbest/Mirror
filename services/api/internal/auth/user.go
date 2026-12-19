package auth

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// User is the signed-in user's own account, as in the spec's User schema.
type User struct {
	ID          string    `json:"id"`
	Email       *string   `json:"email"`
	Username    string    `json:"username"`
	DisplayName *string   `json:"displayName"`
	Bio         *string   `json:"bio"`
	AvatarURL   *string   `json:"avatarUrl"`
	Instagram   *string   `json:"instagram"`
	AccountType string    `json:"accountType"`
	Status      string    `json:"status"`
	Role        string    `json:"role"`
	IsAdult     bool      `json:"isAdult"`
	StrikeCount int       `json:"strikeCount"`
	CreatedAt   time.Time `json:"createdAt"`
}

// LoadUser reads one user's account.
func LoadUser(ctx context.Context, db *pgxpool.Pool, id string) (User, error) {
	var u User
	var dob time.Time
	err := db.QueryRow(ctx, `
		SELECT u.id::text, u.email::text, p.username::text, p.display_name, p.bio, p.avatar_url, p.instagram,
		       u.account_type, u.status, u.role, u.date_of_birth, u.created_at,
		       (SELECT count(*) FROM strikes s
		         WHERE s.user_id = u.id AND s.created_at > now() - interval '12 months')::int
		FROM users u JOIN profiles p ON p.user_id = u.id
		WHERE u.id = $1::uuid`, id,
	).Scan(&u.ID, &u.Email, &u.Username, &u.DisplayName, &u.Bio, &u.AvatarURL, &u.Instagram,
		&u.AccountType, &u.Status, &u.Role, &dob, &u.CreatedAt, &u.StrikeCount)
	if err != nil {
		return User{}, err
	}
	u.IsAdult = AgeOn(dob, time.Now()) >= 18
	if u.IsAdult {
		u.AccountType = "member" // teens become members on their 18th birthday
	}
	return u, nil
}
