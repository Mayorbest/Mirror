-- Mirror: database update for the welcome message (December 2026).
-- Run this ONCE in Neon's SQL Editor, AFTER neon-update-010.sql. Select all (Ctrl+A), then Run.
-- It only adds things; nothing existing is removed. Safe to run twice.

-- A welcome message for every new member, shown first in Activity.
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'follow', 'like', 'comment', 'reply', 'mention', 'quote', 'join_request', 'join_approved', 'community', 'strike', 'system', 'product_question', 'product_reply', 'product', 'order', 'sale', 'welcome'));

-- Record that step 11 is done.
UPDATE schema_migrations SET version = 11, dirty = false;

-- Should say 11:
SELECT version FROM schema_migrations;
