-- Mirror: database update for storefronts and product listings (December 2026).
-- Run this ONCE in Neon's SQL Editor (paste the whole file, click Run).
-- It only adds new tables and keeps all accounts, posts and communities.
-- If it says 'relation "stores" already exists', it has already been run. Don't run it again.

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

-- Record that step 6 is done.
UPDATE schema_migrations SET version = 6, dirty = false;

-- Should say 6:
SELECT version FROM schema_migrations;
