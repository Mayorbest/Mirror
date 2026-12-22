ALTER TABLE notifications DROP COLUMN community_id;
DELETE FROM notifications WHERE kind IN ('mention', 'quote', 'join_request', 'join_approved', 'community');
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('follow', 'like', 'comment', 'reply', 'strike', 'system'));

DROP TABLE bookmarks;
DROP TRIGGER posts_quote_count ON posts;
DROP FUNCTION bump_quote_count();
DROP INDEX posts_quote_idx;
DROP INDEX posts_tags_idx;
DELETE FROM posts WHERE body = '' AND cardinality(media) = 0;
ALTER TABLE posts DROP CONSTRAINT posts_has_content;
ALTER TABLE posts ADD CONSTRAINT posts_check CHECK (body <> '' OR cardinality(media) > 0);
ALTER TABLE posts
  DROP COLUMN removed_by, DROP COLUMN comments_locked, DROP COLUMN quote_count,
  DROP COLUMN is_quote, DROP COLUMN quote_of, DROP COLUMN tags;

DROP TABLE community_restrictions;
DROP TRIGGER memberships_count ON memberships;
DELETE FROM memberships WHERE status = 'pending';
DROP INDEX memberships_pending_idx;
ALTER TABLE memberships DROP COLUMN status;
CREATE OR REPLACE FUNCTION bump_member_count() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE communities SET member_count = member_count + 1 WHERE id = NEW.community_id;
  ELSE
    UPDATE communities SET member_count = member_count - 1 WHERE id = OLD.community_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER memberships_count AFTER INSERT OR DELETE ON memberships
  FOR EACH ROW EXECUTE FUNCTION bump_member_count();

ALTER TABLE communities
  DROP COLUMN cover_url, DROP COLUMN icon_url, DROP COLUMN rules,
  DROP COLUMN allow_quotes, DROP COLUMN posting, DROP COLUMN visibility;

ALTER TABLE profiles
  DROP COLUMN tiktok, DROP COLUMN x_handle, DROP COLUMN badges, DROP COLUMN open_for_commissions,
  DROP COLUMN currently, DROP COLUMN website, DROP COLUMN location, DROP COLUMN pronouns, DROP COLUMN banner_url;
