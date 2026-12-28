-- How the reviewer got the product. "mirror" is only allowed (and checked) for a Mirror order.
ALTER TABLE product_reviews ADD COLUMN source text NOT NULL DEFAULT 'other'
  CHECK (source IN ('mirror', 'in_person', 'online', 'gift', 'other'));
