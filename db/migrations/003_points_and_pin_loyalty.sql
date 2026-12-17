ALTER TABLE guests ADD COLUMN IF NOT EXISTS phone_e164 text;
ALTER TABLE guests ADD COLUMN IF NOT EXISTS pin_hash text;
ALTER TABLE guests ADD COLUMN IF NOT EXISTS pin_failed_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE guests ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz;
ALTER TABLE guests ADD COLUMN IF NOT EXISTS points_balance integer NOT NULL DEFAULT 0;
ALTER TABLE guests ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Existing API writes already normalize phone values to E.164.
UPDATE guests SET phone_e164 = phone WHERE phone_e164 IS NULL;
ALTER TABLE guests ALTER COLUMN name DROP NOT NULL;
ALTER TABLE guests ALTER COLUMN email DROP NOT NULL;
ALTER TABLE guests ALTER COLUMN phone_e164 SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS guests_phone_e164_uidx ON guests (phone_e164);
CREATE INDEX IF NOT EXISTS guests_phone_e164_idx ON guests (phone_e164);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'guests_points_balance_nonnegative') THEN
    ALTER TABLE guests ADD CONSTRAINT guests_points_balance_nonnegative CHECK (points_balance >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'guests_pin_failed_attempts_nonnegative') THEN
    ALTER TABLE guests ADD CONSTRAINT guests_pin_failed_attempts_nonnegative CHECK (pin_failed_attempts >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'guests_phone_e164_format') THEN
    ALTER TABLE guests ADD CONSTRAINT guests_phone_e164_format CHECK (phone_e164 ~ '^\+91[6-9][0-9]{9}$');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS point_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 text NOT NULL REFERENCES guests(phone_e164) ON DELETE RESTRICT,
  type text NOT NULL CHECK (type IN ('EARN', 'REDEEM', 'ADJUST')),
  bill_amount_inr integer CHECK (bill_amount_inr IS NULL OR bill_amount_inr >= 0),
  points_delta integer NOT NULL,
  balance_after integer NOT NULL CHECK (balance_after >= 0),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((type = 'EARN' AND points_delta > 0) OR (type = 'REDEEM' AND points_delta < 0) OR type = 'ADJUST')
);
CREATE INDEX IF NOT EXISTS point_transactions_phone_time_idx
  ON point_transactions (phone_e164, created_at DESC);

CREATE TABLE IF NOT EXISTS pin_reset_otps (
  phone_e164 text PRIMARY KEY REFERENCES guests(phone_e164) ON DELETE CASCADE,
  otp_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS loyalty_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  earn_percentage numeric(5,2) NOT NULL DEFAULT 10 CHECK (earn_percentage >= 0 AND earn_percentage <= 100),
  point_value_inr numeric(8,2) NOT NULL DEFAULT 1 CHECK (point_value_inr > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO loyalty_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
