DROP TABLE post_views;
ALTER TABLE posts DROP COLUMN view_count;
ALTER TABLE users DROP COLUMN show_revealing;
ALTER TABLE posts DROP COLUMN sensitive;
DROP INDEX profiles_display_name_trgm_idx;
DROP INDEX profiles_username_trgm_idx;
DROP INDEX posts_body_trgm_idx;
