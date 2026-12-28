package media

import (
	"strings"
	"testing"
	"time"
)

// The worked example from AWS's "Authenticating Requests: Using Query Parameters" page,
// except that it signs the payload hash as UNSIGNED-PAYLOAD (which is what the page uses too).
func TestPresignMatchesAWSExample(t *testing.T) {
	p := Presign{AccessKey: "AKIAIOSFODNN7EXAMPLE", SecretKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", Region: "us-east-1", Service: "s3"}
	now, _ := time.Parse("20060102T150405Z", "20130524T000000Z")
	got := p.URL("GET", "examplebucket.s3.amazonaws.com", "/test.txt", nil, 86400*time.Second, now)
	want := "X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404"
	if !strings.HasSuffix(got, want) {
		t.Fatalf("signature mismatch:\n got %s\nwant …%s", got, want)
	}
}
