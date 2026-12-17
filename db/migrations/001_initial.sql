CREATE TABLE IF NOT EXISTS guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 100),
  phone text NOT NULL UNIQUE,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guests_email_normalized_idx ON guests (lower(email));

CREATE TABLE IF NOT EXISTS stamp_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_id uuid NOT NULL REFERENCES guests(id) ON DELETE RESTRICT,
  card_number integer NOT NULL CHECK (card_number > 0),
  stamps_count integer NOT NULL DEFAULT 0 CHECK (stamps_count BETWEEN 0 AND 10),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (guest_id, card_number),
  CHECK ((status = 'completed' AND stamps_count = 10 AND completed_at IS NOT NULL)
      OR (status = 'active' AND stamps_count < 10 AND completed_at IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS stamp_cards_one_active_per_guest_idx
  ON stamp_cards (guest_id) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS qr_tokens (
  token text PRIMARY KEY,
  max_uses integer NOT NULL CHECK (max_uses BETWEEN 1 AND 20),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count BETWEEN 0 AND max_uses),
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'expired', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'completed' AND used_count = max_uses) OR status <> 'completed')
);

CREATE INDEX IF NOT EXISTS qr_tokens_active_expiry_idx ON qr_tokens (expires_at) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS stamp_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_token text NOT NULL REFERENCES qr_tokens(token) ON DELETE RESTRICT,
  guest_id uuid NOT NULL REFERENCES guests(id) ON DELETE RESTRICT,
  card_id uuid NOT NULL REFERENCES stamp_cards(id) ON DELETE RESTRICT,
  stamped_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stamp_events_guest_time_idx ON stamp_events (guest_id, stamped_at DESC);
CREATE INDEX IF NOT EXISTS stamp_events_time_idx ON stamp_events (stamped_at DESC);

CREATE TABLE IF NOT EXISTS cashier_login_attempts (
  ip_hash text PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  blocked_until timestamptz
);
