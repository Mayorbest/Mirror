-- Mirror: database update for "How did you get it?" on reviews (December 2026).
-- Run this ONCE in Neon's SQL Editor, AFTER neon-update-013.sql. Select all (Ctrl+A), then Run.
-- If it says 'column "source" ... already exists', it has already been run. Don't run it again.

-- How the reviewer got the product. "mirror" is only allowed (and checked) for a Mirror order.
ALTER TABLE product_reviews ADD COLUMN source text NOT NULL DEFAULT 'other'
  CHECK (source IN ('mirror', 'in_person', 'online', 'gift', 'other'));

-- Record that step 14 is done.
UPDATE schema_migrations SET version = 14, dirty = false;

-- Should say 14:
SELECT version FROM schema_migrations;
