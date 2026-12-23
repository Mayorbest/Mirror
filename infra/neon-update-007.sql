-- Mirror: database update for sizing (December 2026): Fragrance category, size types,
-- sizes with their own price and stock, and measurements for made-to-measure pieces.
-- Run this ONCE in Neon's SQL Editor, AFTER neon-update-006.sql. Select all (Ctrl+A), then Run.
-- It keeps all products; any sizes already listed become options with the product's stock.
-- If it says 'column "size_type" ... already exists', it has already been run. Don't run it again.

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

-- Record that step 7 is done.
UPDATE schema_migrations SET version = 7, dirty = false;

-- Should say 7:
SELECT version FROM schema_migrations;
