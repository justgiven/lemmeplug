-- LemmePlug schema v1. Money is stored as integer US cents (USD is the price of record).
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone         text UNIQUE,
  email         text UNIQUE,
  name          text NOT NULL DEFAULT '',
  role          text NOT NULL DEFAULT 'buyer' CHECK (role IN ('buyer','seller','admin')),
  whatsapp_opt_in boolean NOT NULL DEFAULT true,
  email_opt_in  boolean NOT NULL DEFAULT true,
  theme         text NOT NULL DEFAULT 'light' CHECK (theme IN ('light','dark','system')),
  low_data      boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE otp_codes (
  id         bigserial PRIMARY KEY,
  phone      text NOT NULL,
  code_hash  text NOT NULL,
  attempts   int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used       boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON otp_codes (phone, created_at DESC);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE sellers (
  user_id       uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  shop_name     text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('individual','company')),
  id_number     text NOT NULL,           -- national ID or company reg. number (KYC)
  city          text NOT NULL,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  payout_method text NOT NULL DEFAULT 'ecocash' CHECK (payout_method IN ('ecocash','bank')),
  payout_account text NOT NULL DEFAULT '',
  offers_own_delivery boolean NOT NULL DEFAULT true,
  offers_courier boolean NOT NULL DEFAULT true,
  offers_pickup  boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  slug            text PRIMARY KEY,
  name            text NOT NULL,
  commission_bps  int NOT NULL DEFAULT 800,   -- 8.00% default
  sort            int NOT NULL DEFAULT 0
);

CREATE TABLE listings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id   uuid NOT NULL REFERENCES sellers(user_id),
  category    text NOT NULL REFERENCES categories(slug),
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_cents int NOT NULL CHECK (price_cents > 0),
  was_cents   int,
  stock       int NOT NULL DEFAULT 1 CHECK (stock >= 0),
  condition   text NOT NULL DEFAULT 'new' CHECK (condition IN ('new','used','refurbished')),
  city        text NOT NULL,
  images      text[] NOT NULL DEFAULT '{}',
  variants    jsonb NOT NULL DEFAULT '[]',
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','removed')),
  flagged     boolean NOT NULL DEFAULT false,
  search      tsvector GENERATED ALWAYS AS (to_tsvector('simple', title || ' ' || description)) STORED,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON listings USING gin (search);
CREATE INDEX ON listings (category, status);

CREATE TABLE pickup_points (
  id      serial PRIMARY KEY,
  city    text NOT NULL,
  name    text NOT NULL,
  address text NOT NULL,
  active  boolean NOT NULL DEFAULT true
);

CREATE TABLE addresses (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label      text NOT NULL DEFAULT 'Home',
  recipient  text NOT NULL,
  phone      text NOT NULL,
  city       text NOT NULL,
  line1      text NOT NULL,
  is_family  boolean NOT NULL DEFAULT false   -- diaspora "send to family"
);

CREATE TABLE cart_items (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  qty        int NOT NULL CHECK (qty > 0),
  PRIMARY KEY (user_id, listing_id)
);

CREATE TABLE wishlist (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, listing_id)
);

-- One checkout = one payment, split into one order per seller.
CREATE TABLE checkouts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref          text UNIQUE NOT NULL,
  buyer_id     uuid NOT NULL REFERENCES users(id),
  total_cents  int NOT NULL,
  method       text NOT NULL CHECK (method IN ('ecocash','innbucks','onemoney','card','cod')),
  pay_phone    text,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','cancelled','cod')),
  provider     text NOT NULL DEFAULT 'sandbox',
  provider_ref text,
  poll_url     text,
  redirect_url text,
  paid_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number          text UNIQUE NOT NULL,
  checkout_id     uuid NOT NULL REFERENCES checkouts(id),
  buyer_id        uuid NOT NULL REFERENCES users(id),
  seller_id       uuid NOT NULL REFERENCES sellers(user_id),
  status          text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN
                   ('awaiting_payment','paid','shipped','delivered','completed','disputed','refunded','cancelled')),
  escrow          text NOT NULL DEFAULT 'none' CHECK (escrow IN ('none','held','released','refunded','cod')),
  items_cents     int NOT NULL,
  delivery_cents  int NOT NULL DEFAULT 0,
  commission_cents int NOT NULL DEFAULT 0,
  delivery_method text NOT NULL CHECK (delivery_method IN ('own','courier','pickup')),
  pickup_point_id int REFERENCES pickup_points(id),
  ship_name       text NOT NULL,
  ship_phone      text NOT NULL,
  ship_city       text NOT NULL,
  ship_line1      text NOT NULL DEFAULT '',
  tracking_url    text,
  ship_by         timestamptz,
  shipped_at      timestamptz,
  delivered_at    timestamptz,
  completed_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON orders (buyer_id);
CREATE INDEX ON orders (seller_id, status);

CREATE TABLE order_items (
  id          bigserial PRIMARY KEY,
  order_id    uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  listing_id  uuid NOT NULL REFERENCES listings(id),
  title       text NOT NULL,
  price_cents int NOT NULL,
  qty         int NOT NULL
);

CREATE TABLE order_events (
  id         bigserial PRIMARY KEY,
  order_id   uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind       text NOT NULL,
  note       text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE disputes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL UNIQUE REFERENCES orders(id),
  reason      text NOT NULL,
  details     text NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','refunded','released')),
  resolution  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE TABLE messages (
  id         bigserial PRIMARY KEY,
  listing_id uuid REFERENCES listings(id),
  order_id   uuid REFERENCES orders(id),
  buyer_id   uuid NOT NULL REFERENCES users(id),
  seller_id  uuid NOT NULL REFERENCES sellers(user_id),
  sender_id  uuid NOT NULL REFERENCES users(id),
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON messages (buyer_id, seller_id, created_at);

CREATE TABLE reviews (
  id         bigserial PRIMARY KEY,
  order_id   uuid NOT NULL UNIQUE REFERENCES orders(id),
  seller_id  uuid NOT NULL REFERENCES sellers(user_id),
  buyer_id   uuid NOT NULL REFERENCES users(id),
  rating     int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body       text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Seller money ledger: credits on escrow release, debits on payouts.
CREATE TABLE ledger (
  id          bigserial PRIMARY KEY,
  seller_id   uuid NOT NULL REFERENCES sellers(user_id),
  order_id    uuid REFERENCES orders(id),
  payout_id   uuid,
  kind        text NOT NULL CHECK (kind IN ('sale','payout','adjustment')),
  amount_cents int NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payouts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id    uuid NOT NULL REFERENCES sellers(user_id),
  amount_cents int NOT NULL CHECK (amount_cents > 0),
  method       text NOT NULL,
  account      text NOT NULL,
  status       text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','paid','failed')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  paid_at      timestamptz
);

-- Every WhatsApp / email / SMS message, for audit, retries and the dev outbox.
CREATE TABLE notifications (
  id          bigserial PRIMARY KEY,
  user_id     uuid REFERENCES users(id),
  order_id    uuid REFERENCES orders(id),
  checkout_id uuid REFERENCES checkouts(id),
  event       text NOT NULL,
  channel     text NOT NULL CHECK (channel IN ('whatsapp','email','sms')),
  to_addr     text NOT NULL,
  subject     text,
  body        text NOT NULL,
  status      text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','skipped')),
  provider    text,
  error       text,
  attempts    int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  sent_at     timestamptz,
  UNIQUE (event, channel, to_addr, order_id, checkout_id)
);

CREATE TABLE settings (
  key   text PRIMARY KEY,
  value text NOT NULL
);

CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
