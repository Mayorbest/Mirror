package auth

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// User is the signed-in user's own account, as in the spec's User schema.
type User struct {
	ID                 string    `json:"id"`
	Email              *string   `json:"email"`
	Username           string    `json:"username"`
	DisplayName        *string   `json:"displayName"`
	Bio                *string   `json:"bio"`
	AvatarURL          *string   `json:"avatarUrl"`
	Verified           *string   `json:"verified"`
	Instagram          *string   `json:"instagram"`
	XHandle            *string   `json:"xHandle"`
	TikTok             *string   `json:"tiktok"`
	BannerURL          *string   `json:"bannerUrl"`
	Pronouns           *string   `json:"pronouns"`
	Location           *string   `json:"location"`
	Website            *string   `json:"website"`
	Currently          *string   `json:"currently"`
	OpenForCommissions bool      `json:"openForCommissions"`
	Badges             []string  `json:"badges"`
	AccountType        string    `json:"accountType"`
	Status             string    `json:"status"`
	Role               string    `json:"role"`
	IsAdult            bool      `json:"isAdult"`
	StrikeCount        int       `json:"strikeCount"`
	StoreSlug          *string   `json:"storeSlug"` // the person's store, if they have one
	CreatedAt          time.Time `json:"createdAt"`
}

// LoadUser reads one user's account.
func LoadUser(ctx context.Context, db *pgxpool.Pool, id string) (User, error) {
	var u User
	var dob time.Time
	err := db.QueryRow(ctx, `
		SELECT u.id::text, u.email::text, p.username::text, p.display_name, p.bio, p.avatar_url, p.verified, p.instagram,
		       p.x_handle, p.tiktok, p.banner_url, p.pronouns, p.location, p.website, p.currently,
		       p.open_for_commissions, p.badges,
		       u.account_type, u.status, u.role, u.date_of_birth, u.created_at,
		       (SELECT count(*) FROM strikes s
		         WHERE s.user_id = u.id AND s.created_at > now() - interval '12 months')::int,
		       (SELECT slug::text FROM stores WHERE owner_id = u.id)
		FROM users u JOIN profiles p ON p.user_id = u.id
		WHERE u.id = $1::uuid`, id,
	).Scan(&u.ID, &u.Email, &u.Username, &u.DisplayName, &u.Bio, &u.AvatarURL, &u.Verified, &u.Instagram,
		&u.XHandle, &u.TikTok, &u.BannerURL, &u.Pronouns, &u.Location, &u.Website, &u.Currently,
		&u.OpenForCommissions, &u.Badges,
		&u.AccountType, &u.Status, &u.Role, &dob, &u.CreatedAt, &u.StrikeCount, &u.StoreSlug)
	if err != nil {
		return User{}, err
	}
	if u.Badges == nil {
		u.Badges = []string{}
	}
	u.IsAdult = AgeOn(dob, time.Now()) >= 18
	if u.IsAdult {
		u.AccountType = "member" // teens become members on their 18th birthday
	}
	return u, nil
}
