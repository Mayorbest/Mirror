-- Mirror: database update for video posts (December 2026).
-- Run this ONCE in Neon's SQL Editor, AFTER neon-update-012.sql. Select all (Ctrl+A), then Run.
-- It only adds things; nothing existing is removed.
-- If it says 'column "video_url" ... already exists', it has already been run. Don't run it again.

-- Video posts: one video (up to 60 seconds) instead of photos, stored in Cloudflare R2.
ALTER TABLE posts
  ADD COLUMN video_url text,
  ADD COLUMN video_poster text,
  ADD COLUMN video_seconds smallint CHECK (video_seconds BETWEEN 1 AND 60),
  ADD CONSTRAINT posts_video_or_photos CHECK (video_url IS NULL OR cardinality(media) = 0);

-- Record that step 13 is done.
UPDATE schema_migrations SET version = 13, dirty = false;

-- Should say 13:
SELECT version FROM schema_migrations;
