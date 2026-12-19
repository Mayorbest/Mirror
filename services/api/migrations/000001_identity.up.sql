-- Phase 1, step 1: who the users are, how they sign in, and guardian consent for teens.

CREATE EXTENSION IF NOT EXISTS citext;    -- case-insensitive text for emails and usernames
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()

-- Keeps updated_at current on every UPDATE.
CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          citext UNIQUE,                      -- NULL for social-only accounts without an email
  email_verified boolean NOT NULL DEFAULT false,
  password_hash  text,                               -- NULL for social-only accounts
  date_of_birth  date NOT NULL,
  account_type   text NOT NULL CHECK (account_type IN ('teen', 'member')),
  status         text NOT NULL DEFAULT 'active'
                 CHECK (status IN ('pending_guardian', 'active', 'suspended', 'banned')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  -- Under-13s are never stored.
  CONSTRAINT users_min_age CHECK (date_of_birth <= (created_at AT TIME ZONE 'UTC')::date - INTERVAL '13 years')
);
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- One row per sign-in method: email/password lives on users; Google, Apple, Facebook and X live here.
CREATE TABLE auth_identities (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider         text NOT NULL CHECK (provider IN ('google', 'apple', 'facebook', 'x')),
  provider_user_id text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_user_id)
);
CREATE INDEX auth_identities_user_id_idx ON auth_identities (user_id);

CREATE TABLE profiles (
  user_id      uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  username     citext NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_.]{3,30}$'),
  display_name text CHECK (char_length(display_name) <= 60),
  bio          text CHECK (char_length(bio) <= 300),
  avatar_url   text,
  instagram    text,                               -- linked handle, shown on the profile
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Proof that a parent or guardian approved a teen account (NDPA 2023, s.31).
CREATE TABLE guardian_consents (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  guardian_email citext NOT NULL,
  token_hash     bytea NOT NULL UNIQUE,            -- SHA-256 of the emailed token; the token itself is never stored
  status         text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'approved', 'declined', 'expired')),
  expires_at     timestamptz NOT NULL,
  decided_at     timestamptz,
  decided_ip     inet,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guardian_consents_user_id_idx ON guardian_consents (user_id);

-- Refresh-token sessions. Access tokens are short-lived JWTs and are not stored.
CREATE TABLE sessions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  refresh_token_hash bytea NOT NULL UNIQUE,
  user_agent         text,
  ip                 inet,
  expires_at         timestamptz NOT NULL,
  revoked_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);
