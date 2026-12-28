package auth

import (
	"context"
	"fmt"
	"strings"

	"mirror/api/internal/database"
	"mirror/api/internal/notify"
)

// WelcomeMessage is the first thing every new member finds in Activity.
// %s is their display name (or username). Keep it short enough to read in one glance.
const WelcomeMessage = "Welcome on board, %s! We're thrilled to have you join Mirror, the home of fashion, culture and style. " +
	"Share your looks, find your people, get discovered as a model or creative, and shop from the best stores across Nigeria. " +
	"Make it yours: add a profile photo and join a few communities. This is the start of something beautiful. " +
	"With love, the Mirror Team"

// welcome sends the welcome message. It never fails the sign-up.
func welcome(ctx context.Context, q database.Execer, userID, displayName, username string) {
	name := strings.TrimSpace(displayName)
	if name == "" {
		name = username
	}
	notify.Send(ctx, q, userID, "", "", "welcome", fmt.Sprintf(WelcomeMessage, name))
}
