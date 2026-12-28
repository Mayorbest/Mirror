package media

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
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
	UserID  func(ctx context.Context) string
	limiter *httpx.RateLimiter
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
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodHead, link, nil)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return "We couldn't check your video. Try posting again."
	}
	res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "Your video didn't finish uploading. Try again."
	}
	if res.ContentLength > MaxVideoBytes {
		return "Videos can be up to 50 MB."
	}
	return ""
}

func randomName() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
