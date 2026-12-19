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
