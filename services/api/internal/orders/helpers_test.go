package orders

import "mirror/api/internal/auth"

func viewerOf(id, role string) *auth.Viewer { return &auth.Viewer{ID: id, Role: role} }
