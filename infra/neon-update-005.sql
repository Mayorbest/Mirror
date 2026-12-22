-- Mirror: database update for the December 2026 feedback release.
-- Run this ONCE in Neon's SQL Editor (paste the whole file, click Run).
-- It adds to your existing tables and keeps all accounts, posts and communities.
-- If it says "column ... already exists", it has already been run. Don't run it again.

-- Team feedback, December 2026: fuller profiles, community admin tools, tags,
-- quotes, bookmarks and more notification types.

-- ---------------------------------------------------------------- profiles
ALTER TABLE profiles
  ADD COLUMN banner_url           text,
  ADD COLUMN pronouns             text CHECK (char_length(pronouns) <= 30),
  ADD COLUMN location             text CHECK (char_length(location) <= 60),
  ADD COLUMN website              text CHECK (char_length(website) <= 200),
  ADD COLUMN currently            text CHECK (char_length(currently) <= 120),   -- "what I'm working on"
  ADD COLUMN open_for_commissions boolean NOT NULL DEFAULT false,
  ADD COLUMN badges               text[] NOT NULL DEFAULT '{}' CHECK (cardinality(badges) <= 5),
  ADD COLUMN x_handle             text CHECK (char_length(x_handle) <= 30),
  ADD COLUMN tiktok               text CHECK (char_length(tiktok) <= 30);

-- ---------------------------------------------------------------- communities
ALTER TABLE communities
  ADD COLUMN visibility   text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),  -- private: approval to join, posts hidden from non-members
  ADD COLUMN posting      text NOT NULL DEFAULT 'members' CHECK (posting IN ('members', 'moderators')), -- moderators: announcement mode
  ADD COLUMN allow_quotes boolean NOT NULL DEFAULT true,
  ADD COLUMN rules        text CHECK (char_length(rules) <= 2000),
  ADD COLUMN icon_url     text,
  ADD COLUMN cover_url    text;

-- Join requests for private communities wait as 'pending'.
ALTER TABLE memberships
  ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending'));
CREATE INDEX memberships_pending_idx ON memberships (community_id, created_at) WHERE status = 'pending';

-- member_count counts active members only.
CREATE OR REPLACE FUNCTION bump_member_count() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'active' THEN
      UPDATE communities SET member_count = member_count + 1 WHERE id = NEW.community_id;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 'active' THEN
      UPDATE communities SET member_count = member_count - 1 WHERE id = OLD.community_id;
    END IF;
  ELSIF OLD.status <> NEW.status THEN
    UPDATE communities
       SET member_count = member_count + CASE WHEN NEW.status = 'active' THEN 1 ELSE -1 END
     WHERE id = NEW.community_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER memberships_count ON memberships;
CREATE TRIGGER memberships_count AFTER INSERT OR DELETE OR UPDATE OF status ON memberships
  FOR EACH ROW EXECUTE FUNCTION bump_member_count();

-- Muted members can read but not post or comment; banned members are removed and can't rejoin.
CREATE TABLE community_restrictions (
  community_id uuid NOT NULL REFERENCES communities (id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('mute', 'ban')),
  created_by   uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);

-- ---------------------------------------------------------------- posts
ALTER TABLE posts
  ADD COLUMN tags            text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 5),
  ADD COLUMN quote_of        uuid REFERENCES posts (id) ON DELETE SET NULL,
  ADD COLUMN is_quote        boolean NOT NULL DEFAULT false,  -- stays true if the quoted post is later removed
  ADD COLUMN quote_count     integer NOT NULL DEFAULT 0,
  ADD COLUMN comments_locked boolean NOT NULL DEFAULT false,
  ADD COLUMN removed_by      uuid REFERENCES users (id) ON DELETE SET NULL;

-- A quote may have no words of its own (a plain repost).
ALTER TABLE posts DROP CONSTRAINT posts_check;
ALTER TABLE posts ADD CONSTRAINT posts_has_content CHECK (body <> '' OR cardinality(media) > 0 OR is_quote);

CREATE INDEX posts_tags_idx  ON posts USING gin (tags) WHERE deleted_at IS NULL;
CREATE INDEX posts_quote_idx ON posts (quote_of) WHERE quote_of IS NOT NULL;

CREATE FUNCTION bump_quote_count() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.quote_of IS NOT NULL THEN
    UPDATE posts SET quote_count = quote_count + 1 WHERE id = NEW.quote_of;
  ELSIF TG_OP = 'UPDATE' AND NEW.quote_of IS NOT NULL AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    UPDATE posts SET quote_count = quote_count - 1 WHERE id = NEW.quote_of;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER posts_quote_count AFTER INSERT OR UPDATE OF deleted_at ON posts
  FOR EACH ROW EXECUTE FUNCTION bump_quote_count();

CREATE TABLE bookmarks (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  post_id    uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX bookmarks_user_idx ON bookmarks (user_id, created_at DESC);

-- ---------------------------------------------------------------- notifications
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'follow', 'like', 'comment', 'reply', 'mention', 'quote',
  'join_request', 'join_approved', 'community', 'strike', 'system'));
ALTER TABLE notifications ADD COLUMN community_id uuid REFERENCES communities (id) ON DELETE CASCADE;

-- Record that step 5 is done.
UPDATE schema_migrations SET version = 5, dirty = false;

-- Should say 5:
SELECT version FROM schema_migrations;
