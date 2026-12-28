package media

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/url"
	"sort"
	"strings"
	"time"
)

// Presign makes an S3 "query string" signed URL (AWS Signature Version 4), which
// Cloudflare R2 accepts. The browser uses it to send the file straight to storage, so
// big videos never pass through Mirror's servers. Every header in signed must be sent
// with exactly that value, which is how the size and type are locked in.
type Presign struct {
	AccessKey, SecretKey string
	Region, Service      string // R2: "auto", "s3"
}

func (p Presign) URL(method, host, path string, signed map[string]string, expires time.Duration, now time.Time) string {
	date := now.UTC().Format("20060102T150405Z")
	day := date[:8]
	scope := fmt.Sprintf("%s/%s/%s/aws4_request", day, p.Region, p.Service)

	headers := map[string]string{"host": host}
	for k, v := range signed {
		headers[strings.ToLower(k)] = strings.TrimSpace(v)
	}
	names := make([]string, 0, len(headers))
	for k := range headers {
		names = append(names, k)
	}
	sort.Strings(names)
	var canonHeaders strings.Builder
	for _, k := range names {
		canonHeaders.WriteString(k + ":" + headers[k] + "\n")
	}
	signedNames := strings.Join(names, ";")

	q := url.Values{}
	q.Set("X-Amz-Algorithm", "AWS4-HMAC-SHA256")
	q.Set("X-Amz-Credential", p.AccessKey+"/"+scope)
	q.Set("X-Amz-Date", date)
	q.Set("X-Amz-Expires", fmt.Sprint(int(expires.Seconds())))
	q.Set("X-Amz-SignedHeaders", signedNames)
	query := strings.ReplaceAll(q.Encode(), "+", "%20")

	canonical := strings.Join([]string{method, uriEncodePath(path), query, canonHeaders.String(), signedNames, "UNSIGNED-PAYLOAD"}, "\n")
	toSign := strings.Join([]string{"AWS4-HMAC-SHA256", date, scope, hexSHA(canonical)}, "\n")

	key := hmacSHA([]byte("AWS4"+p.SecretKey), day)
	key = hmacSHA(key, p.Region)
	key = hmacSHA(key, p.Service)
	key = hmacSHA(key, "aws4_request")
	sig := hex.EncodeToString(hmacSHA(key, toSign))

	return "https://" + host + uriEncodePath(path) + "?" + query + "&X-Amz-Signature=" + sig
}

func uriEncodePath(p string) string {
	parts := strings.Split(p, "/")
	for i, s := range parts {
		parts[i] = strings.ReplaceAll(url.PathEscape(s), "+", "%2B")
	}
	return strings.Join(parts, "/")
}

func hexSHA(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:])
}

func hmacSHA(key []byte, s string) []byte {
	m := hmac.New(sha256.New, key)
	m.Write([]byte(s))
	return m.Sum(nil)
}
