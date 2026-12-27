-- Mirror: database update for verified ticks (December 2026).
-- Run this ONCE in Neon's SQL Editor, AFTER neon-update-009.sql. Select all (Ctrl+A), then Run.
-- It only adds things; nothing existing is removed.
-- If it says 'column "verified" ... already exists', it has already been run. Don't run it again.

-- Verified ticks shown next to a name: Mirror's own account, the CEO, the founding team,
-- and (later) verified people. Set by a Mirror admin (Admin → Verified) or in SQL.
ALTER TABLE profiles ADD COLUMN verified text CHECK (verified IN ('official', 'ceo', 'team', 'person'));
-- Only one Mirror account and one CEO at a time.
CREATE UNIQUE INDEX profiles_one_official ON profiles (verified) WHERE verified IN ('official', 'ceo');
-- Verified stores come later (CAC or other papers, small fee).
ALTER TABLE stores ADD COLUMN verified_at timestamptz;

-- Record that step 10 is done.
UPDATE schema_migrations SET version = 10, dirty = false;

-- Should say 10:
SELECT version FROM schema_migrations;

-- To give ticks here instead of the Admin tab, run lines like these (use real usernames):
--   UPDATE profiles SET verified = 'official' WHERE username = 'mirror';
--   UPDATE profiles SET verified = 'ceo'      WHERE username = 'ceo_username';
--   UPDATE profiles SET verified = 'team'     WHERE username IN ('teammate1', 'teammate2');
-- To remove one:
--   UPDATE profiles SET verified = NULL WHERE username = 'someone';
