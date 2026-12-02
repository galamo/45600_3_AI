-- Lab 13 schema. Runs once when the Postgres volume is created (docker-entrypoint-initdb.d).
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL            -- crypt(password, gen_salt('bf')), checked in SQL
);

CREATE TABLE products (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT NOT NULL,
  price       NUMERIC(10,2) NOT NULL,
  stock       INT NOT NULL
);

CREATE TABLE orders (
  id              SERIAL PRIMARY KEY,
  user_id         INT NOT NULL REFERENCES users(id),
  product_id      INT NOT NULL REFERENCES products(id),
  quantity        INT NOT NULL,
  total           NUMERIC(10,2) NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('processing','shipped','in_transit','delivered','cancelled')),
  carrier         TEXT,
  tracking_number TEXT,
  eta             DATE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payments (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id),
  order_id   INT NOT NULL REFERENCES orders(id),
  amount     NUMERIC(10,2) NOT NULL,
  method     TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('paid','pending','refunded')),
  paid_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refund_accounts (
  user_id        INT PRIMARY KEY REFERENCES users(id),
  holder_name    TEXT NOT NULL,
  bank_name      TEXT NOT NULL,
  account_number TEXT NOT NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refunds (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id),
  payment_id INT NOT NULL UNIQUE REFERENCES payments(id),
  amount     NUMERIC(10,2) NOT NULL,
  reason     TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
