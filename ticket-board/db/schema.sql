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
