-- Mirror: database update for checkout (December 2026): orders, delivery settings,
-- payout bank accounts and seller payouts.
-- Run this ONCE in Neon's SQL Editor, AFTER neon-update-007.sql. Select all (Ctrl+A), then Run.
-- It only adds things; nothing existing is removed.
-- If it says 'column "delivery_mode" ... already exists', it has already been run. Don't run it again.

-- Checkout (sandbox first): orders, delivery settings, payout accounts, payouts.
-- Money rule: the buyer pays Mirror; the money is held until the buyer gets the item
-- (delivery code) and 48 hours pass without a problem report, then the seller is paid.

-- Delivery and payout settings on each store.
ALTER TABLE stores
  ADD COLUMN delivery_mode text NOT NULL DEFAULT 'fee' CHECK (delivery_mode IN ('free', 'fee')),
  ADD COLUMN fee_lagos_kobo bigint NOT NULL DEFAULT 250000 CHECK (fee_lagos_kobo BETWEEN 0 AND 10000000),
  ADD COLUMN fee_other_kobo bigint NOT NULL DEFAULT 450000 CHECK (fee_other_kobo BETWEEN 0 AND 10000000),
  ADD COLUMN pickup_available boolean NOT NULL DEFAULT false,
  ADD COLUMN pickup_note text CHECK (char_length(pickup_note) <= 200),
  ADD COLUMN payout_bank_code text,
  ADD COLUMN payout_bank_name text,
  ADD COLUMN payout_account_number text CHECK (payout_account_number ~ '^[0-9]{10}$'),
  ADD COLUMN payout_account_name text,
  -- Mirror's cut in basis points (800 = 8%). Founding sellers pay 5% until founding_until.
  ADD COLUMN fee_bps int NOT NULL DEFAULT 800 CHECK (fee_bps BETWEEN 0 AND 3000),
  ADD COLUMN founding_until timestamptz;

CREATE TABLE orders (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text NOT NULL UNIQUE,                 -- short reference people can read, e.g. MR-8F3K2Q
  buyer_id         uuid REFERENCES users (id) ON DELETE SET NULL,
  store_id         uuid REFERENCES stores (id) ON DELETE SET NULL,
  seller_id        uuid REFERENCES users (id) ON DELETE SET NULL,
  status           text NOT NULL DEFAULT 'pending_payment' CHECK (status IN (
                     'pending_payment', -- waiting for the buyer to pay
                     'paid',            -- paid; the seller should prepare and send it
                     'shipped',         -- on its way (tracking given)
                     'delivered',       -- delivery code entered; 48-hour window running
                     'completed',       -- money released to the seller
                     'disputed',        -- the buyer reported a problem; money frozen
                     'refunded',        -- money sent back to the buyer
                     'cancelled')),     -- never paid, or cancelled before shipping (refunded)

  -- What was bought, copied so the order stays readable if the listing changes.
  product_id       uuid REFERENCES products (id) ON DELETE SET NULL,
  option_label     text,
  title            text NOT NULL,
  image            text,
  unit_price_kobo  bigint NOT NULL CHECK (unit_price_kobo > 0),
  quantity         int NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  made_to_order    boolean NOT NULL DEFAULT false,
  measurements     jsonb NOT NULL DEFAULT '{}',          -- {"bust": "36 in", ...}
  buyer_note       text CHECK (char_length(buyer_note) <= 500),

  -- Delivery.
  delivery_method  text NOT NULL CHECK (delivery_method IN ('delivery', 'pickup')),
  delivery_zone    text CHECK (delivery_zone IN ('lagos', 'other')),
  ship_name        text,
  ship_phone       text,
  ship_address     text,
  ship_city        text,
  ship_state       text,
  courier          text CHECK (char_length(courier) <= 60),
  tracking_number  text CHECK (char_length(tracking_number) <= 80),
  delivery_code    text NOT NULL,                        -- 6 digits; shown only to the buyer
  code_attempts    int NOT NULL DEFAULT 0,
  rider_token      text NOT NULL UNIQUE,                 -- secret link for the rider's code page

  -- Money (kobo).
  subtotal_kobo    bigint NOT NULL,
  delivery_fee_kobo bigint NOT NULL DEFAULT 0,
  total_kobo       bigint NOT NULL,
  fee_bps          int NOT NULL,                         -- Mirror's rate when the order was made
  fee_kobo         bigint NOT NULL,                      -- Mirror's cut of the subtotal
  seller_kobo      bigint NOT NULL,                      -- subtotal - fee + delivery fee
  gateway_fee_kobo bigint,                               -- what Flutterwave charged (Mirror pays it)
  refund_kobo      bigint NOT NULL DEFAULT 0,

  -- Payment.
  tx_ref           text NOT NULL UNIQUE,
  flw_tx_id        bigint,

  -- Timeline.
  paid_at          timestamptz,
  shipped_at       timestamptz,
  delivered_at     timestamptz,
  release_at       timestamptz,                          -- delivered_at + 48 hours
  completed_at     timestamptz,
  disputed_at      timestamptz,
  dispute_reason   text CHECK (char_length(dispute_reason) <= 1000),
  resolution       text CHECK (char_length(resolution) <= 1000),
  cancelled_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),

  CHECK (total_kobo = subtotal_kobo + delivery_fee_kobo),
  CHECK (seller_kobo = subtotal_kobo - fee_kobo + delivery_fee_kobo),
  CHECK (delivery_method = 'pickup' OR (delivery_zone IS NOT NULL AND ship_address IS NOT NULL))
);
CREATE INDEX orders_buyer_idx  ON orders (buyer_id, created_at DESC);
CREATE INDEX orders_seller_idx ON orders (seller_id, created_at DESC) WHERE status <> 'pending_payment';
CREATE INDEX orders_release_idx ON orders (release_at) WHERE status = 'delivered';
CREATE INDEX orders_disputed_idx ON orders (disputed_at) WHERE status = 'disputed';

-- Everything that happens to an order, for both sides and for support.
CREATE TABLE order_events (
  id         bigserial PRIMARY KEY,
  order_id   uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  kind       text NOT NULL,
  actor_id   uuid REFERENCES users (id) ON DELETE SET NULL,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order_idx ON order_events (order_id, id);

-- Money going out to sellers (ledger mode: Mirror pays by Flutterwave transfer).
CREATE TABLE payouts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL UNIQUE REFERENCES orders (id) ON DELETE CASCADE,
  store_id        uuid REFERENCES stores (id) ON DELETE SET NULL,
  amount_kobo     bigint NOT NULL CHECK (amount_kobo >= 0),
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'awaiting_bank', 'sent', 'failed')),
  reference       text NOT NULL UNIQUE,
  flw_transfer_id bigint,
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payouts_status_idx ON payouts (status) WHERE status <> 'sent';

-- Order updates in Activity: 'order' goes to the buyer, 'sale' to the seller.
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'follow', 'like', 'comment', 'reply', 'mention', 'quote',
  'join_request', 'join_approved', 'community', 'strike', 'system',
  'product_question', 'product_reply', 'product', 'order', 'sale'));
ALTER TABLE notifications ADD COLUMN order_id uuid REFERENCES orders (id) ON DELETE CASCADE;

-- Record that step 8 is done.
UPDATE schema_migrations SET version = 8, dirty = false;

-- Should say 8:
SELECT version FROM schema_migrations;
