package social

import (
	"reflect"
	"testing"
)

func TestCollectTags(t *testing.T) {
	got := collectTags([]string{"#FYB", "asoebi", "bad tag!", "fyb"}, "Owambe fit #Lagos #fyb and email me@x.com #a #b #c")
	want := []string{"fyb", "asoebi", "lagos", "a", "b"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("collectTags = %v, want %v", got, want)
	}
	if got := collectTags(nil, "price is 5000#off and url.com/#frag"); len(got) != 0 {
		t.Errorf("tags glued to other text should be ignored, got %v", got)
	}
}

func TestMentionedUsernames(t *testing.T) {
	got := mentionedUsernames("Thanks @Ada and @ada, cc @tobi_s. Shop @mayor-wears- now. Email me@mail.com or @x (too short)")
	want := []string{"ada", "tobi_s", "mayor-wears"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("mentionedUsernames = %v, want %v", got, want)
	}
}
