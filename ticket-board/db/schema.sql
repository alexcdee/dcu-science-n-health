CREATE TABLE IF NOT EXISTS posts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type              text NOT NULL CHECK (type IN ('buy', 'sell')),
  contact           text NOT NULL CHECK (char_length(contact) <= 100),
  manage_token_hash text NOT NULL UNIQUE,
  created_at        timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS posts_expires_at_idx ON posts (expires_at);

CREATE TABLE IF NOT EXISTS interests (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  contact    text NOT NULL CHECK (char_length(contact) <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, contact)
);

-- v2: accounts, listings, deals, chat. The v1 tables above are kept only so that old
-- posts can still be deleted by the cron; nothing in v2 reads them.

-- Auth.js (@auth/pg-adapter) tables. Names and quoted columns are what the adapter expects.
CREATE TABLE IF NOT EXISTS users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text CHECK (char_length(name) <= 100),
  email           text NOT NULL UNIQUE,
  "emailVerified" timestamptz,
  image           text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS accounts (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId"            uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type                text NOT NULL,
  provider            text NOT NULL,
  "providerAccountId" text NOT NULL,
  refresh_token       text,
  access_token        text,
  expires_at          bigint,
  token_type          text,
  scope               text,
  id_token            text,
  session_state       text
);

CREATE TABLE IF NOT EXISTS sessions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId"       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires        timestamptz NOT NULL,
  "sessionToken" text NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS verification_token (
  identifier text NOT NULL,
  expires    timestamptz NOT NULL,
  token      text NOT NULL,
  PRIMARY KEY (identifier, token)
);

CREATE TABLE IF NOT EXISTS tickets (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id          uuid NOT NULL REFERENCES users (id),
  event              text NOT NULL CHECK (char_length(event) BETWEEN 1 AND 120),
  event_date         date NOT NULL,
  holder_name        text NOT NULL CHECK (char_length(holder_name) BETWEEN 1 AND 100),
  holder_email       text NOT NULL CHECK (char_length(holder_email) <= 254),
  asking_cents       integer NOT NULL CHECK (asking_cents >= 0),
  -- 'removed' covers rejected by the committee and removed by admin.
  listing_state      text NOT NULL DEFAULT 'active' CHECK (listing_state IN ('active', 'completed', 'removed')),
  verification       text NOT NULL DEFAULT 'unverified' CHECK (verification IN ('unverified', 'verified', 'rejected')),
  decided_by         text,
  decided_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- One live listing per original ticket.
CREATE UNIQUE INDEX IF NOT EXISTS tickets_one_live_per_ticket
  ON tickets (lower(holder_email), lower(event))
  WHERE listing_state IN ('active', 'completed');
CREATE INDEX IF NOT EXISTS tickets_seller_idx ON tickets (seller_id);
-- The face value is no longer collected: sellers set any price.
ALTER TABLE tickets DROP COLUMN IF EXISTS face_value_cents;

CREATE TABLE IF NOT EXISTS deals (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id        uuid NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  buyer_id         uuid NOT NULL REFERENCES users (id),
  status           text NOT NULL DEFAULT 'requested' CHECK (status IN
                     ('requested', 'reserved', 'agreed', 'paid', 'transferred', 'completed', 'cancelled', 'expired')),
  expires_at       timestamptz NOT NULL,
  seller_agreed_at timestamptz,
  buyer_agreed_at  timestamptz,
  reported_at      timestamptz,
  seller_seen_at   timestamptz,
  buyer_seen_at    timestamptz,
  seller_notified_at timestamptz,
  buyer_notified_at  timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  completed_at     timestamptz
);

-- The database itself refuses a second reservation of the same ticket.
CREATE UNIQUE INDEX IF NOT EXISTS deals_one_reservation_per_ticket
  ON deals (ticket_id) WHERE status IN ('reserved', 'agreed', 'paid', 'transferred');
CREATE UNIQUE INDEX IF NOT EXISTS deals_one_open_per_buyer
  ON deals (ticket_id, buyer_id) WHERE status IN ('requested', 'reserved', 'agreed', 'paid', 'transferred');
CREATE INDEX IF NOT EXISTS deals_expiry_idx ON deals (expires_at)
  WHERE status IN ('requested', 'reserved', 'agreed', 'paid', 'transferred');
CREATE INDEX IF NOT EXISTS deals_buyer_idx ON deals (buyer_id);

CREATE TABLE IF NOT EXISTS messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id     uuid NOT NULL REFERENCES deals (id) ON DELETE CASCADE,
  sender_id   uuid NOT NULL REFERENCES users (id),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  reported_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_deal_idx ON messages (deal_id, created_at);

-- Audit log. Never holds message text.
CREATE TABLE IF NOT EXISTS deal_events (
  id          bigserial PRIMARY KEY,
  ticket_id   uuid NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  deal_id     uuid REFERENCES deals (id) ON DELETE CASCADE,
  actor       text NOT NULL,
  type        text NOT NULL,
  from_status text,
  to_status   text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deal_events_ticket_idx ON deal_events (ticket_id, created_at);

-- Tickets whose Google Sheet row still needs writing. One row per ticket: the sheet row is
-- always rebuilt from the database, so retrying never needs an old payload.
CREATE TABLE IF NOT EXISTS sheet_sync_queue (
  ticket_id  uuid PRIMARY KEY REFERENCES tickets (id) ON DELETE CASCADE,
  attempts   integer NOT NULL DEFAULT 0,
  last_error text,
  queued_at  timestamptz NOT NULL DEFAULT now()
);
