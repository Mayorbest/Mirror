package media

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"mirror/api/internal/httpx"
)

// Videos go to Cloudflare R2. The app asks for an upload link (POST /v1/media/video),
// sends the file straight to R2 with it, then attaches the public link to a post.
// The link only accepts that exact size and type, for 15 minutes, into the person's own
// folder (videos/<user id>/), and posts check the file is really there before saving.

const (
	MaxVideoBytes   = 50 << 20 // 50 MB
	MaxVideoSeconds = 60
	videoLinkTTL    = 15 * time.Minute
)

var videoTypes = map[string]string{"video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm"}

type Video struct {
	AccountID, AccessKey, SecretKey, Bucket, PublicURL string
	// UserID returns the signed-in person's id (set in main; media can't import auth).
	UserID func(ctx context.Context) string
	// PublicPlayback: play videos straight from PublicURL. Off by default, because the shared
	// r2.dev address is unreachable on some networks; then videos play from signed links on
	// R2's main address, the same one uploads use. Turn it on once media.yourdomain is set up.
	PublicPlayback bool
	limiter        *httpx.RateLimiter
}

// PlayURL turns a stored video link into one a browser can play.
func (v *Video) PlayURL(stored string) string {
	if v == nil || !v.On() {
		return stored
	}
	key, ok := strings.CutPrefix(stored, v.PublicURL+"/")
	if !ok {
		i := strings.Index(stored, "/videos/")
		if i < 0 {
			return stored
		}
		key = stored[i+1:]
	}
	if v.PublicPlayback {
		// Old posts may still hold the r2.dev address: serve them from today's public address.
		return v.PublicURL + "/" + key
	}
	// Sign from the start of the hour so the link stays the same for an hour (browsers can
	// cache it); it works for 3 hours, so it's always good for at least 2.
	start := time.Now().UTC().Truncate(time.Hour)
	return Presign{AccessKey: v.AccessKey, SecretKey: v.SecretKey, Region: "auto", Service: "s3"}.
		URL("GET", v.AccountID+".r2.cloudflarestorage.com", "/"+v.Bucket+"/"+key, nil, 3*time.Hour, start)
}

func NewVideo(accountID, accessKey, secretKey, bucket, publicURL string) *Video {
	return &Video{AccountID: accountID, AccessKey: accessKey, SecretKey: secretKey, Bucket: bucket,
		PublicURL: strings.TrimRight(publicURL, "/"), limiter: httpx.NewRateLimiter(10, time.Minute)}
}

func (v *Video) On() bool {
	return v != nil && v.AccountID != "" && v.Bucket != "" && v.PublicURL != ""
}

func (v *Video) Routes(mux *http.ServeMux, requireUser func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("GET /v1/media/video", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, http.StatusOK, map[string]any{"enabled": v.On(), "maxBytes": MaxVideoBytes, "maxSeconds": MaxVideoSeconds})
	})
	mux.HandleFunc("POST /v1/media/video", requireUser(v.limiter.Limit(v.uploadLink)))
}

func (v *Video) uploadLink(w http.ResponseWriter, r *http.Request) {
	if !v.On() {
		httpx.Error(w, http.StatusServiceUnavailable, "videos_off", "Video uploads aren't switched on yet.")
		return
	}
	var req struct {
		ContentType string `json:"contentType"`
		Size        int64  `json:"size"`
	}
	if !httpx.DecodeJSON(w, r, &req) {
		return
	}
	ext, ok := videoTypes[req.ContentType]
	switch {
	case !ok:
		httpx.Error(w, http.StatusBadRequest, "bad_video_type", "Use an MP4, MOV or WebM video.")
		return
	case req.Size <= 0 || req.Size > MaxVideoBytes:
		httpx.Error(w, http.StatusBadRequest, "video_too_big", "Videos can be up to 50 MB. Try a shorter clip or a lower quality.")
		return
	}
	key := fmt.Sprintf("videos/%s/%s%s", v.UserID(r.Context()), randomName(), ext)
	host := v.AccountID + ".r2.cloudflarestorage.com"
	signed := map[string]string{"content-type": req.ContentType, "content-length": strconv.FormatInt(req.Size, 10)}
	upload := Presign{AccessKey: v.AccessKey, SecretKey: v.SecretKey, Region: "auto", Service: "s3"}.
		URL("PUT", host, "/"+v.Bucket+"/"+key, signed, videoLinkTTL, time.Now())
	httpx.JSON(w, http.StatusOK, map[string]any{
		"uploadUrl": upload,
		"url":       v.PublicURL + "/" + key,
		"headers":   map[string]string{"Content-Type": req.ContentType},
	})
}

var videoName = regexp.MustCompile(`^videos/([0-9a-f-]{36})/[A-Za-z0-9_-]{8,64}\.(mp4|mov|webm)$`)

// CheckVideo makes sure a video link is one this person uploaded to Mirror's R2 and that
// the file is really there (and not too big). It returns a message for the person, or "".
func (v *Video) CheckVideo(ctx context.Context, userID, link string) string {
	if !v.On() {
		return "Video uploads aren't switched on yet."
	}
	key, ok := strings.CutPrefix(link, v.PublicURL+"/")
	if m := videoName.FindStringSubmatch(key); !ok || m == nil || m[1] != userID {
		return "Upload the video first, then attach the link you get back."
	}
	// Ask R2 itself (the same signed address the upload went to), not the public r2.dev
	// address: it doesn't depend on public access and is reachable wherever uploads are.
	host := v.AccountID + ".r2.cloudflarestorage.com"
	var lastErr error
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			time.Sleep(time.Duration(attempt) * 700 * time.Millisecond)
		}
		head := Presign{AccessKey: v.AccessKey, SecretKey: v.SecretKey, Region: "auto", Service: "s3"}.
			URL("HEAD", host, "/"+v.Bucket+"/"+key, nil, 5*time.Minute, time.Now())
		rctx, cancel := context.WithTimeout(ctx, 12*time.Second)
		req, _ := http.NewRequestWithContext(rctx, http.MethodHead, head, nil)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			cancel()
			lastErr = err
			continue
		}
		res.Body.Close()
		cancel()
		switch {
		case res.StatusCode == http.StatusNotFound:
			return "Your video didn't finish uploading. Try again."
		case res.StatusCode == http.StatusForbidden || res.StatusCode == http.StatusUnauthorized:
			slog.Error("check video: R2 refused the check; check R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET", "status", res.StatusCode)
			return "We couldn't check your video. Try posting again."
		case res.StatusCode != http.StatusOK:
			lastErr = fmt.Errorf("R2 answered %d", res.StatusCode)
			continue
		case res.ContentLength > MaxVideoBytes:
			return "Videos can be up to 50 MB."
		}
		return ""
	}
	slog.Error("check video: couldn't reach R2", "err", lastErr)
	return "We couldn't check your video. Try posting again."
}

func randomName() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
