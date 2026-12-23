ALTER TABLE products ADD COLUMN sizes text[] NOT NULL DEFAULT '{}' CHECK (cardinality(sizes) <= 20);
UPDATE products p SET sizes = COALESCE((SELECT array_agg(o.label ORDER BY o.position) FROM (
  SELECT label, position FROM product_options WHERE product_id = p.id ORDER BY position LIMIT 20) o), '{}');
DROP TABLE product_options;
DROP INDEX products_price_idx;
ALTER TABLE products DROP COLUMN size_type, DROP COLUMN measurements, DROP COLUMN min_price_kobo, DROP COLUMN max_price_kobo;
UPDATE products SET category = 'beauty' WHERE category = 'fragrance';
ALTER TABLE products DROP CONSTRAINT products_category_check;
ALTER TABLE products ADD CONSTRAINT products_category_check CHECK (category IN ('clothing', 'shoes', 'bags', 'accessories', 'jewellery',
  'beauty', 'hair', 'fabrics', 'home', 'art', 'other'));
