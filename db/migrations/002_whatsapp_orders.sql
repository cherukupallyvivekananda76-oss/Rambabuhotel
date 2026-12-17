CREATE SEQUENCE IF NOT EXISTS whatsapp_order_code_seq START WITH 1001;

CREATE TABLE IF NOT EXISTS whatsapp_sessions (
  phone_e164 text PRIMARY KEY CHECK (phone_e164 ~ '^[+]91[6-9][0-9]{9}$'),
  step text NOT NULL DEFAULT 'menu'
    CHECK (step IN ('menu', 'items', 'fulfillment_type', 'fulfillment_location', 'notes')),
  cart_json jsonb NOT NULL DEFAULT '{"items":{}}'::jsonb
    CHECK (jsonb_typeof(cart_json) = 'object'),
  fulfillment_note text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS whatsapp_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code text NOT NULL UNIQUE DEFAULT ('RB-' || nextval('whatsapp_order_code_seq')::text),
  phone_e164 text NOT NULL CHECK (phone_e164 ~ '^[+]91[6-9][0-9]{9}$'),
  items_json jsonb NOT NULL CHECK (jsonb_typeof(items_json) = 'array'),
  total_amount_inr integer NOT NULL CHECK (total_amount_inr >= 0),
  fulfillment_note text NOT NULL,
  payment_status text NOT NULL DEFAULT 'PENDING_PAYMENT'
    CHECK (payment_status IN ('PENDING_PAYMENT', 'PAID', 'FAILED', 'REFUNDED')),
  order_status text NOT NULL DEFAULT 'AWAITING_PAYMENT'
    CHECK (order_status IN ('DRAFT', 'AWAITING_PAYMENT', 'CONFIRMED_TEST', 'CONFIRMED', 'CANCELLED', 'COMPLETED')),
  last_wamid text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_orders_phone_created_idx
  ON whatsapp_orders (phone_e164, created_at DESC);

CREATE TABLE IF NOT EXISTS whatsapp_inbound_messages (
  wamid text PRIMARY KEY,
  phone_e164 text NOT NULL CHECK (phone_e164 ~ '^[+]91[6-9][0-9]{9}$'),
  reply_json jsonb,
  delivery_status text NOT NULL DEFAULT 'processing'
    CHECK (delivery_status IN ('processing', 'pending', 'sent')),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
