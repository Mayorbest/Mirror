-- Verified ticks shown next to a name: Mirror's own account, the CEO, the founding team,
-- and (later) verified people. Set by a Mirror admin (Admin → Verified) or in SQL.
ALTER TABLE profiles ADD COLUMN verified text CHECK (verified IN ('official', 'ceo', 'team', 'person'));
-- Only one Mirror account and one CEO at a time.
CREATE UNIQUE INDEX profiles_one_official ON profiles (verified) WHERE verified IN ('official', 'ceo');
-- Verified stores come later (CAC or other papers, small fee).
ALTER TABLE stores ADD COLUMN verified_at timestamptz;
