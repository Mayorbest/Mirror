-- Mirror: database update for search, the revealing-content tag and post views (December 2026).
-- Run this ONCE in Neon's SQL Editor, AFTER neon-update-008.sql. Select all (Ctrl+A), then Run.
-- It only adds things; nothing existing is removed.
-- If it says 'column "sensitive" ... already exists', it has already been run. Don't run it again.

-- Search, the "revealing content" tag and post views.

-- Fast "contains" search on post text, usernames and display names.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX posts_body_trgm_idx ON posts USING gin (body gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX profiles_username_trgm_idx ON profiles USING gin ((username::text) gin_trgm_ops);
CREATE INDEX profiles_display_name_trgm_idx ON profiles USING gin (display_name gin_trgm_ops);

-- Revealing content (swimwear, lingerie, sheer outfits). Not blurred: hidden from
-- under-16s, hidden from 16-17s unless they switch it on, shown to adults unless
-- they switch it off. NULL show_revealing means "the default for my age".
ALTER TABLE posts ADD COLUMN sensitive boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN show_revealing boolean;

-- Views: one per signed-in person per post (the author's own views don't count).
ALTER TABLE posts ADD COLUMN view_count integer NOT NULL DEFAULT 0;
CREATE TABLE post_views (
  post_id    uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  viewer_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, viewer_id)
);

-- Record that step 9 is done.
UPDATE schema_migrations SET version = 9, dirty = false;

-- Should say 9:
SELECT version FROM schema_migrations;
