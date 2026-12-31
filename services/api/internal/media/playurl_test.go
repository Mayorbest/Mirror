package media

import "testing"

func TestPlayURLPublicRewritesOldLinks(t *testing.T) {
	v := NewVideo("acc", "AK", "SK", "mirror-media", "https://media.mirrorstyleapp.com")
	v.PublicPlayback = true
	if got := v.PlayURL("https://pub-x.r2.dev/videos/u1/abc.mp4"); got != "https://media.mirrorstyleapp.com/videos/u1/abc.mp4" {
		t.Fatal(got)
	}
}
