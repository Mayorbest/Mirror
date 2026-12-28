-- Mirror: database update for "Forgot password" and product reviews (December 2026).
-- Run this ONCE in Neon's SQL Editor, AFTER neon-update-011.sql. Select all (Ctrl+A), then Run.
-- It only adds things; nothing existing is removed.
-- If it says 'relation "password_resets" already exists', it has already been run. Don't run it again.

-- Forgot password: one-time links, valid for an hour.
CREATE TABLE password_resets (
  token_hash bytea PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_resets_user_idx ON password_resets (user_id, created_at DESC);

-- Product reviews: stars and words, one per person per product, with an optional reply from the seller.
CREATE TABLE product_reviews (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id   uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  author_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  rating       smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body         text NOT NULL DEFAULT '' CHECK (char_length(body) <= 1000),
  seller_reply text CHECK (char_length(seller_reply) <= 1000),
  replied_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, author_id)
);
CREATE INDEX product_reviews_product_idx ON product_reviews (product_id, created_at DESC);

-- Kept up to date by the API on every review change, so lists don't recount.
ALTER TABLE products ADD COLUMN rating_sum integer NOT NULL DEFAULT 0, ADD COLUMN rating_count integer NOT NULL DEFAULT 0;
ALTER TABLE stores   ADD COLUMN rating_sum integer NOT NULL DEFAULT 0, ADD COLUMN rating_count integer NOT NULL DEFAULT 0;

-- Record that step 12 is done.
UPDATE schema_migrations SET version = 12, dirty = false;

-- Should say 12:
SELECT version FROM schema_migrations;
