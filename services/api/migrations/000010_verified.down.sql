ALTER TABLE stores DROP COLUMN verified_at;
DROP INDEX profiles_one_official;
ALTER TABLE profiles DROP COLUMN verified;
