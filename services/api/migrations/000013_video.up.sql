-- Video posts: one video (up to 60 seconds) instead of photos, stored in Cloudflare R2.
ALTER TABLE posts
  ADD COLUMN video_url text,
  ADD COLUMN video_poster text,
  ADD COLUMN video_seconds smallint CHECK (video_seconds BETWEEN 1 AND 60),
  ADD CONSTRAINT posts_video_or_photos CHECK (video_url IS NULL OR cardinality(media) = 0);
