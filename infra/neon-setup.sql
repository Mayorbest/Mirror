-- Mirror: full database setup for Neon's SQL Editor.
-- Paste this whole file once and click Run.
-- WARNING: it wipes everything in the database first, so only use it on a new/empty database.

DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT ALL ON SCHEMA public TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO PUBLIC;

-- ===== 000001_identity.up.sql =====
-- Phase 1, step 1: who the users are, how they sign in, and guardian consent for teens.

CREATE EXTENSION IF NOT EXISTS citext;    -- case-insensitive text for emails and usernames
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()

-- Keeps updated_at current on every UPDATE.
CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          citext UNIQUE,                      -- NULL for social-only accounts without an email
  email_verified boolean NOT NULL DEFAULT false,
  password_hash  text,                               -- NULL for social-only accounts
  date_of_birth  date NOT NULL,
  account_type   text NOT NULL CHECK (account_type IN ('teen', 'member')),
  status         text NOT NULL DEFAULT 'active'
                 CHECK (status IN ('pending_guardian', 'active', 'suspended', 'banned')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  -- Under-13s are never stored.
  CONSTRAINT users_min_age CHECK (date_of_birth <= (created_at AT TIME ZONE 'UTC')::date - INTERVAL '13 years')
);
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- One row per sign-in method: email/password lives on users; Google, Apple, Facebook and X live here.
CREATE TABLE auth_identities (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider         text NOT NULL CHECK (provider IN ('google', 'apple', 'facebook', 'x')),
  provider_user_id text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_user_id)
);
CREATE INDEX auth_identities_user_id_idx ON auth_identities (user_id);

CREATE TABLE profiles (
  user_id      uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  username     citext NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_.]{3,30}$'),
  display_name text CHECK (char_length(display_name) <= 60),
  bio          text CHECK (char_length(bio) <= 300),
  avatar_url   text,
  instagram    text,                               -- linked handle, shown on the profile
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Proof that a parent or guardian approved a teen account (NDPA 2023, s.31).
CREATE TABLE guardian_consents (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  guardian_email citext NOT NULL,
  token_hash     bytea NOT NULL UNIQUE,            -- SHA-256 of the emailed token; the token itself is never stored
  status         text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'approved', 'declined', 'expired')),
  expires_at     timestamptz NOT NULL,
  decided_at     timestamptz,
  decided_ip     inet,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guardian_consents_user_id_idx ON guardian_consents (user_id);

-- Refresh-token sessions. Access tokens are short-lived JWTs and are not stored.
CREATE TABLE sessions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  refresh_token_hash bytea NOT NULL UNIQUE,
  user_agent         text,
  ip                 inet,
  expires_at         timestamptz NOT NULL,
  revoked_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);

-- ===== 000002_social.up.sql =====
-- Phase 1: the community side. Follows, communities, posts, comments, likes, notifications.

ALTER TABLE users
  ADD COLUMN role      text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  ADD COLUMN banned_at timestamptz;

CREATE TABLE follows (
  follower_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  followee_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);
CREATE INDEX follows_followee_idx ON follows (followee_id);

CREATE TABLE blocks (
  blocker_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX blocks_blocked_idx ON blocks (blocked_id);

CREATE TABLE communities (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         citext NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,50}$'),
  name         text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 50),
  description  text CHECK (char_length(description) <= 500),
  min_age      smallint NOT NULL DEFAULT 13 CHECK (min_age IN (13, 18)),  -- 18: hidden from teen accounts
  created_by   uuid REFERENCES users (id) ON DELETE SET NULL,
  member_count integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  community_id uuid NOT NULL REFERENCES communities (id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role         text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator', 'owner')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);
CREATE INDEX memberships_user_idx ON memberships (user_id);

CREATE TABLE posts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  community_id  uuid REFERENCES communities (id) ON DELETE CASCADE,       -- NULL: posted on the author's profile
  body          text NOT NULL DEFAULT '' CHECK (char_length(body) <= 3000),
  media         text[] NOT NULL DEFAULT '{}' CHECK (cardinality(media) <= 4),
  like_count    integer NOT NULL DEFAULT 0,
  comment_count integer NOT NULL DEFAULT 0,
  deleted_at    timestamptz,                                              -- removed by the author or a moderator
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (body <> '' OR cardinality(media) > 0)
);
CREATE INDEX posts_recent_idx    ON posts (created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX posts_author_idx    ON posts (author_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX posts_community_idx ON posts (community_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE comments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  author_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  parent_id  uuid REFERENCES comments (id) ON DELETE CASCADE,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_post_idx ON comments (post_id, created_at);

CREATE TABLE post_likes (
  post_id    uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,       -- who receives it
  kind       text NOT NULL CHECK (kind IN ('follow', 'like', 'comment', 'reply', 'strike', 'system')),
  actor_id   uuid REFERENCES users (id) ON DELETE CASCADE,
  post_id    uuid REFERENCES posts (id) ON DELETE CASCADE,
  message    text NOT NULL,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

-- Counters kept correct by the database, whatever code path changes the rows.
CREATE FUNCTION bump_like_count() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE posts SET like_count = like_count + 1 WHERE id = NEW.post_id;
  ELSE
    UPDATE posts SET like_count = like_count - 1 WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER post_likes_count AFTER INSERT OR DELETE ON post_likes
  FOR EACH ROW EXECUTE FUNCTION bump_like_count();

CREATE FUNCTION bump_comment_count() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE posts SET comment_count = comment_count + 1 WHERE id = NEW.post_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    UPDATE posts SET comment_count = comment_count - 1 WHERE id = NEW.post_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER comments_count AFTER INSERT OR UPDATE OF deleted_at ON comments
  FOR EACH ROW EXECUTE FUNCTION bump_comment_count();

CREATE FUNCTION bump_member_count() RETURNS trigger AS $$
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

-- ===== 000003_moderation_ads.up.sql =====
-- Phase 1: reports, strikes (banned at 5 in 12 months) and fashion/lifestyle ads.

CREATE TABLE reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('post', 'comment', 'user')),
  target_id   text NOT NULL,                       -- post/comment uuid, or the user's id
  reason      text NOT NULL CHECK (reason IN ('spam', 'harassment', 'pornography', 'minor_safety', 'scam', 'threat', 'other')),
  details     text CHECK (char_length(details) <= 1000),
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolution  text CHECK (resolution IN ('dismiss', 'remove_and_strike', 'ban')),
  note        text,
  resolved_by uuid REFERENCES users (id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- One open report per person per target; repeats are ignored.
CREATE UNIQUE INDEX reports_one_open_idx ON reports (reporter_id, target_type, target_id) WHERE status = 'open';
CREATE INDEX reports_status_idx ON reports (status, created_at);

CREATE TABLE strikes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  report_id  uuid REFERENCES reports (id) ON DELETE SET NULL,
  reason     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX strikes_user_idx ON strikes (user_id, created_at DESC);

CREATE TABLE ads (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advertiser  text NOT NULL CHECK (char_length(advertiser) BETWEEN 1 AND 80),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 90),
  body        text CHECK (char_length(body) <= 200),
  image_url   text NOT NULL,
  link_url    text NOT NULL CHECK (link_url LIKE 'https://%'),
  category    text NOT NULL CHECK (category IN ('fashion', 'beauty', 'hair', 'jewellery', 'footwear', 'photography', 'events', 'travel', 'lifestyle')),
  audience    text NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'adults')),
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  impressions bigint NOT NULL DEFAULT 0,
  clicks      bigint NOT NULL DEFAULT 0,
  created_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX ads_running_idx ON ads (starts_at, ends_at) WHERE active;
CREATE TRIGGER ads_updated_at BEFORE UPDATE ON ads
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ===== 000004_seed_communities.up.sql =====
-- Starter communities so the app isn't empty on day one. Safe to edit or delete later.
INSERT INTO communities (slug, name, description, min_age) VALUES
  ('native-fashion',      'Native Fashion',      'Aso-oke, adire, kente, ankara and every native look in between.', 13),
  ('high-school-fashion', 'High School Fashion', 'Uniform hacks, prom looks and school-day style.', 13),
  ('streetwear',          'Streetwear',          'Sneakers, drops, fits and the culture around them.', 13),
  ('culture-heritage',    'Culture & Heritage',  'Festivals, landmarks, crafts, food, music and history.', 13),
  ('tailoring-club',      'Tailoring Club',      'Tailors, fabrics, patterns and fittings.', 13),
  ('beauty-hair',         'Beauty & Hair',       'Makeup, skincare, braids, wigs and barbering.', 13),
  ('swim-lingerie',       'Swim & Lingerie',     'Swimwear and lingerie. Adults only.', 18)
ON CONFLICT (slug) DO NOTHING;

-- ===== 000005_feedback.up.sql =====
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

-- ===== 000006_stores.up.sql =====
-- Storefronts and product listings (catalogue only: checkout and escrow come next).

CREATE TABLE stores (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE, -- one store per person
  slug          citext NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name          text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  bio           text CHECK (char_length(bio) <= 500),
  logo_url      text,
  banner_url    text,
  location      text CHECK (char_length(location) <= 60),
  delivery_note text CHECK (char_length(delivery_note) <= 300), -- e.g. "Lagos 1-3 days, nationwide 3-7 days"
  returns_note  text CHECK (char_length(returns_note) <= 300),
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'suspended')),
  product_count int  NOT NULL DEFAULT 0, -- active, visible products
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stores_created_idx ON stores (created_at DESC, id DESC);

CREATE TABLE products (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id      uuid NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  title         text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 100),
  description   text CHECK (char_length(description) <= 3000),
  price_kobo    bigint NOT NULL CHECK (price_kobo BETWEEN 10000 AND 100000000000), -- ₦100 to ₦1bn
  category      text NOT NULL CHECK (category IN ('clothing', 'shoes', 'bags', 'accessories', 'jewellery',
                                                  'beauty', 'hair', 'fabrics', 'home', 'art', 'other')),
  sizes         text[] NOT NULL DEFAULT '{}' CHECK (cardinality(sizes) <= 20),
  made_to_order boolean NOT NULL DEFAULT false,
  stock         int CHECK (stock BETWEEN 0 AND 100000), -- NULL when made to order
  delivery_days int NOT NULL DEFAULT 3 CHECK (delivery_days BETWEEN 1 AND 60),
  images        text[] NOT NULL CHECK (cardinality(images) BETWEEN 1 AND 8),
  visible       boolean NOT NULL DEFAULT true, -- the seller can hide a listing without deleting it
  save_count    int NOT NULL DEFAULT 0,
  comment_count int NOT NULL DEFAULT 0,
  deleted_at    timestamptz,                   -- deleted by the seller or removed by moderators
  removed_by    uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (made_to_order OR stock IS NOT NULL)
);
CREATE INDEX products_store_idx    ON products (store_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX products_browse_idx   ON products (created_at DESC, id DESC) WHERE deleted_at IS NULL AND visible;
CREATE INDEX products_category_idx ON products (category, created_at DESC) WHERE deleted_at IS NULL AND visible;

-- Saved items are private. notify = "tell me when I can buy this".
CREATE TABLE product_saves (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  notify     boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);
CREATE INDEX product_saves_user_idx ON product_saves (user_id, created_at DESC);
CREATE INDEX product_saves_notify_idx ON product_saves (product_id) WHERE notify;

-- Public questions under a product (there are no DMs on Mirror).
CREATE TABLE product_comments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  author_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  parent_id  uuid REFERENCES product_comments (id) ON DELETE CASCADE,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_comments_product_idx ON product_comments (product_id, created_at);

-- Counters kept by triggers, like posts.
CREATE FUNCTION products_store_count() RETURNS trigger AS $$
BEGIN
  UPDATE stores s SET product_count = (
    SELECT count(*) FROM products p WHERE p.store_id = s.id AND p.deleted_at IS NULL AND p.visible)
  WHERE s.id IN (COALESCE(NEW.store_id, OLD.store_id), COALESCE(OLD.store_id, NEW.store_id));
  RETURN NULL;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER products_store_count AFTER INSERT OR UPDATE OF visible, deleted_at OR DELETE ON products
  FOR EACH ROW EXECUTE FUNCTION products_store_count();

CREATE FUNCTION product_saves_count() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE products SET save_count = save_count + 1 WHERE id = NEW.product_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE products SET save_count = GREATEST(save_count - 1, 0) WHERE id = OLD.product_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER product_saves_count AFTER INSERT OR DELETE ON product_saves
  FOR EACH ROW EXECUTE FUNCTION product_saves_count();

CREATE FUNCTION product_comments_count() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE products SET comment_count = comment_count + 1 WHERE id = NEW.product_id;
  ELSIF TG_OP = 'DELETE' AND OLD.deleted_at IS NULL THEN
    UPDATE products SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = OLD.product_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    UPDATE products SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = NEW.product_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER product_comments_count AFTER INSERT OR UPDATE OF deleted_at OR DELETE ON product_comments
  FOR EACH ROW EXECUTE FUNCTION product_comments_count();

-- Notifications about products: questions to the seller, replies to the asker.
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'follow', 'like', 'comment', 'reply', 'mention', 'quote',
  'join_request', 'join_approved', 'community', 'strike', 'system',
  'product_question', 'product_reply', 'product'));
ALTER TABLE notifications ADD COLUMN product_id uuid REFERENCES products (id) ON DELETE CASCADE;

-- Products and product questions can be reported.
ALTER TABLE reports DROP CONSTRAINT reports_target_type_check;
ALTER TABLE reports ADD CONSTRAINT reports_target_type_check
  CHECK (target_type IN ('post', 'comment', 'user', 'product', 'product_comment'));

-- ===== 000007_sizing.up.sql =====
-- Sizing: a Fragrance category, size types, options with their own price and stock,
-- and measurements for made-to-measure pieces.

ALTER TABLE products DROP CONSTRAINT products_category_check;
ALTER TABLE products ADD CONSTRAINT products_category_check CHECK (category IN (
  'clothing', 'shoes', 'bags', 'accessories', 'jewellery', 'beauty', 'fragrance',
  'hair', 'fabrics', 'home', 'art', 'other'));

ALTER TABLE products
  -- none: no sizes · one_size · letter: S–XXL · uk: UK dress sizes · length: inches (gowns, wigs)
  -- shoe: EU sizes · volume: ml (perfume) · measure: made to the buyer's measurements
  ADD COLUMN size_type text NOT NULL DEFAULT 'none'
    CHECK (size_type IN ('none', 'one_size', 'letter', 'uk', 'length', 'shoe', 'volume', 'measure')),
  -- Which measurements a made-to-order seller needs from the buyer at checkout.
  ADD COLUMN measurements text[] NOT NULL DEFAULT '{}' CHECK (cardinality(measurements) <= 10),
  -- Cheapest and dearest option, kept by the API, for "From ₦…" and sorting by price.
  ADD COLUMN min_price_kobo bigint,
  ADD COLUMN max_price_kobo bigint;
UPDATE products SET min_price_kobo = price_kobo, max_price_kobo = price_kobo;
ALTER TABLE products ALTER COLUMN min_price_kobo SET NOT NULL, ALTER COLUMN max_price_kobo SET NOT NULL;
CREATE INDEX products_price_idx ON products (min_price_kobo) WHERE deleted_at IS NULL AND visible;

CREATE TABLE product_options (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  label      text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 20), -- "M", "UK 12", "56\"", "100ml"
  price_kobo bigint CHECK (price_kobo BETWEEN 10000 AND 100000000000),  -- NULL: the product's price
  stock      int CHECK (stock BETWEEN 0 AND 100000),                    -- NULL when made to order
  position   int NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX product_options_label_idx ON product_options (product_id, lower(label));
CREATE INDEX product_options_product_idx ON product_options (product_id, position);

-- Existing sizes become options. Each size gets the product's stock; sellers can adjust.
INSERT INTO product_options (product_id, label, stock, position)
SELECT p.id, s.label, CASE WHEN p.made_to_order THEN NULL ELSE p.stock END, s.ord
FROM products p, unnest(p.sizes) WITH ORDINALITY AS s(label, ord);
UPDATE products SET size_type = CASE
    WHEN EXISTS (SELECT 1 FROM unnest(sizes) x WHERE x ILIKE 'uk%') THEN 'uk'
    WHEN EXISTS (SELECT 1 FROM unnest(sizes) x WHERE x ILIKE 'eu%') THEN 'shoe'
    WHEN EXISTS (SELECT 1 FROM unnest(sizes) x WHERE x ~* '^[0-9.]+ ?ml$') THEN 'volume'
    WHEN EXISTS (SELECT 1 FROM unnest(sizes) x WHERE x ~* '^[0-9.]+ ?("|in|inch|inches)$') THEN 'length'
    ELSE 'letter' END
WHERE cardinality(sizes) > 0;
UPDATE products p SET stock = (SELECT sum(o.stock) FROM product_options o WHERE o.product_id = p.id)
WHERE cardinality(p.sizes) > 0 AND NOT p.made_to_order;
ALTER TABLE products DROP COLUMN sizes;

-- ===== 000008_checkout.up.sql =====
-- Checkout (sandbox first): orders, delivery settings, payout accounts, payouts.
-- Money rule: the buyer pays Mirror; the money is held until the buyer gets the item
-- (delivery code) and 48 hours pass without a problem report, then the seller is paid.

-- Delivery and payout settings on each store.
ALTER TABLE stores
  ADD COLUMN delivery_mode text NOT NULL DEFAULT 'fee' CHECK (delivery_mode IN ('free', 'fee')),
  ADD COLUMN fee_lagos_kobo bigint NOT NULL DEFAULT 250000 CHECK (fee_lagos_kobo BETWEEN 0 AND 10000000),
  ADD COLUMN fee_other_kobo bigint NOT NULL DEFAULT 450000 CHECK (fee_other_kobo BETWEEN 0 AND 10000000),
  ADD COLUMN pickup_available boolean NOT NULL DEFAULT false,
  ADD COLUMN pickup_note text CHECK (char_length(pickup_note) <= 200),
  ADD COLUMN payout_bank_code text,
  ADD COLUMN payout_bank_name text,
  ADD COLUMN payout_account_number text CHECK (payout_account_number ~ '^[0-9]{10}$'),
  ADD COLUMN payout_account_name text,
  -- Mirror's cut in basis points (800 = 8%). Founding sellers pay 5% until founding_until.
  ADD COLUMN fee_bps int NOT NULL DEFAULT 800 CHECK (fee_bps BETWEEN 0 AND 3000),
  ADD COLUMN founding_until timestamptz;

CREATE TABLE orders (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text NOT NULL UNIQUE,                 -- short reference people can read, e.g. MR-8F3K2Q
  buyer_id         uuid REFERENCES users (id) ON DELETE SET NULL,
  store_id         uuid REFERENCES stores (id) ON DELETE SET NULL,
  seller_id        uuid REFERENCES users (id) ON DELETE SET NULL,
  status           text NOT NULL DEFAULT 'pending_payment' CHECK (status IN (
                     'pending_payment', -- waiting for the buyer to pay
                     'paid',            -- paid; the seller should prepare and send it
                     'shipped',         -- on its way (tracking given)
                     'delivered',       -- delivery code entered; 48-hour window running
                     'completed',       -- money released to the seller
                     'disputed',        -- the buyer reported a problem; money frozen
                     'refunded',        -- money sent back to the buyer
                     'cancelled')),     -- never paid, or cancelled before shipping (refunded)

  -- What was bought, copied so the order stays readable if the listing changes.
  product_id       uuid REFERENCES products (id) ON DELETE SET NULL,
  option_label     text,
  title            text NOT NULL,
  image            text,
  unit_price_kobo  bigint NOT NULL CHECK (unit_price_kobo > 0),
  quantity         int NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  made_to_order    boolean NOT NULL DEFAULT false,
  measurements     jsonb NOT NULL DEFAULT '{}',          -- {"bust": "36 in", ...}
  buyer_note       text CHECK (char_length(buyer_note) <= 500),

  -- Delivery.
  delivery_method  text NOT NULL CHECK (delivery_method IN ('delivery', 'pickup')),
  delivery_zone    text CHECK (delivery_zone IN ('lagos', 'other')),
  ship_name        text,
  ship_phone       text,
  ship_address     text,
  ship_city        text,
  ship_state       text,
  courier          text CHECK (char_length(courier) <= 60),
  tracking_number  text CHECK (char_length(tracking_number) <= 80),
  delivery_code    text NOT NULL,                        -- 6 digits; shown only to the buyer
  code_attempts    int NOT NULL DEFAULT 0,
  rider_token      text NOT NULL UNIQUE,                 -- secret link for the rider's code page

  -- Money (kobo).
  subtotal_kobo    bigint NOT NULL,
  delivery_fee_kobo bigint NOT NULL DEFAULT 0,
  total_kobo       bigint NOT NULL,
  fee_bps          int NOT NULL,                         -- Mirror's rate when the order was made
  fee_kobo         bigint NOT NULL,                      -- Mirror's cut of the subtotal
  seller_kobo      bigint NOT NULL,                      -- subtotal - fee + delivery fee
  gateway_fee_kobo bigint,                               -- what Flutterwave charged (Mirror pays it)
  refund_kobo      bigint NOT NULL DEFAULT 0,

  -- Payment.
  tx_ref           text NOT NULL UNIQUE,
  flw_tx_id        bigint,

  -- Timeline.
  paid_at          timestamptz,
  shipped_at       timestamptz,
  delivered_at     timestamptz,
  release_at       timestamptz,                          -- delivered_at + 48 hours
  completed_at     timestamptz,
  disputed_at      timestamptz,
  dispute_reason   text CHECK (char_length(dispute_reason) <= 1000),
  resolution       text CHECK (char_length(resolution) <= 1000),
  cancelled_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),

  CHECK (total_kobo = subtotal_kobo + delivery_fee_kobo),
  CHECK (seller_kobo = subtotal_kobo - fee_kobo + delivery_fee_kobo),
  CHECK (delivery_method = 'pickup' OR (delivery_zone IS NOT NULL AND ship_address IS NOT NULL))
);
CREATE INDEX orders_buyer_idx  ON orders (buyer_id, created_at DESC);
CREATE INDEX orders_seller_idx ON orders (seller_id, created_at DESC) WHERE status <> 'pending_payment';
CREATE INDEX orders_release_idx ON orders (release_at) WHERE status = 'delivered';
CREATE INDEX orders_disputed_idx ON orders (disputed_at) WHERE status = 'disputed';

-- Everything that happens to an order, for both sides and for support.
CREATE TABLE order_events (
  id         bigserial PRIMARY KEY,
  order_id   uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  kind       text NOT NULL,
  actor_id   uuid REFERENCES users (id) ON DELETE SET NULL,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order_idx ON order_events (order_id, id);

-- Money going out to sellers (ledger mode: Mirror pays by Flutterwave transfer).
CREATE TABLE payouts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL UNIQUE REFERENCES orders (id) ON DELETE CASCADE,
  store_id        uuid REFERENCES stores (id) ON DELETE SET NULL,
  amount_kobo     bigint NOT NULL CHECK (amount_kobo >= 0),
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'awaiting_bank', 'sent', 'failed')),
  reference       text NOT NULL UNIQUE,
  flw_transfer_id bigint,
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payouts_status_idx ON payouts (status) WHERE status <> 'sent';

-- Order updates in Activity: 'order' goes to the buyer, 'sale' to the seller.
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'follow', 'like', 'comment', 'reply', 'mention', 'quote',
  'join_request', 'join_approved', 'community', 'strike', 'system',
  'product_question', 'product_reply', 'product', 'order', 'sale'));
ALTER TABLE notifications ADD COLUMN order_id uuid REFERENCES orders (id) ON DELETE CASCADE;

-- ===== record that steps 1-8 are done =====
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

-- Step 9 above.

-- Verified ticks shown next to a name: Mirror's own account, the CEO, the founding team,
-- and (later) verified people. Set by a Mirror admin (Admin → Verified) or in SQL.
ALTER TABLE profiles ADD COLUMN verified text CHECK (verified IN ('official', 'ceo', 'team', 'person'));
-- Only one Mirror account and one CEO at a time.
CREATE UNIQUE INDEX profiles_one_official ON profiles (verified) WHERE verified IN ('official', 'ceo');
-- Verified stores come later (CAC or other papers, small fee).
ALTER TABLE stores ADD COLUMN verified_at timestamptz;

-- Step 10 above.

-- A welcome message for every new member, shown first in Activity.
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'follow', 'like', 'comment', 'reply', 'mention', 'quote', 'join_request', 'join_approved', 'community', 'strike', 'system', 'product_question', 'product_reply', 'product', 'order', 'sale', 'welcome'));

-- Step 11 above.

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

-- Step 12 above.

-- Video posts: one video (up to 60 seconds) instead of photos, stored in Cloudflare R2.
ALTER TABLE posts
  ADD COLUMN video_url text,
  ADD COLUMN video_poster text,
  ADD COLUMN video_seconds smallint CHECK (video_seconds BETWEEN 1 AND 60),
  ADD CONSTRAINT posts_video_or_photos CHECK (video_url IS NULL OR cardinality(media) = 0);

-- Step 13 above.

-- How the reviewer got the product. "mirror" is only allowed (and checked) for a Mirror order.
ALTER TABLE product_reviews ADD COLUMN source text NOT NULL DEFAULT 'other'
  CHECK (source IN ('mirror', 'in_person', 'online', 'gift', 'other'));

-- Step 14 above.

CREATE TABLE schema_migrations (version bigint NOT NULL PRIMARY KEY, dirty boolean NOT NULL);
INSERT INTO schema_migrations VALUES (14, false);

-- Should list 7 communities:
SELECT name FROM communities ORDER BY name;
