-- Dummy data. Safe to re-run (`npm run db:seed`): truncates and inserts again.
TRUNCATE refunds, refund_accounts, payments, orders, products, users RESTART IDENTITY CASCADE;

-- Chat history lives in the LangGraph checkpoint tables (created by the server at startup).
-- Clear them too, so a re-seed also starts every chat fresh.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['checkpoint_writes','checkpoint_blobs','checkpoints'] LOOP
    IF to_regclass(t) IS NOT NULL THEN EXECUTE format('TRUNCATE %I', t); END IF;
  END LOOP;
END $$;

-- All demo users share the password demo123
INSERT INTO users (email, name, password_hash) VALUES
  ('dana@demo.com',  'Dana Levi',   crypt('demo123', gen_salt('bf'))),  -- has a refund account
  ('omer@demo.com',  'Omer Cohen',  crypt('demo123', gen_salt('bf'))),  -- NO refund account → asked for details
  ('maya@demo.com',  'Maya Katz',   crypt('demo123', gen_salt('bf')));

INSERT INTO products (name, description, price, stock) VALUES
  ('Wireless Headphones', 'Over-ear, noise cancelling, 30h battery',          249.00, 14),
  ('Mechanical Keyboard', 'Hot-swap switches, RGB, USB-C',                     129.00, 32),
  ('4K Monitor 27"',      'IPS panel, 144Hz, HDR400',                          399.00,  6),
  ('USB-C Hub',           '7-in-1: HDMI, SD, 3x USB-A, PD 100W',                49.90, 80),
  ('Ergonomic Mouse',     'Vertical design, Bluetooth + 2.4GHz',                59.00, 25),
  ('Laptop Stand',        'Aluminium, adjustable height',                       39.00,  0),
  ('Webcam 1080p',        'Auto focus, dual microphones',                       79.00, 11),
  ('Desk Lamp',           'LED, 3 colour temperatures, wireless charger base', 45.00, 18);

INSERT INTO orders (user_id, product_id, quantity, total, status, carrier, tracking_number, eta, created_at) VALUES
  -- Dana
  (1, 1, 1, 249.00, 'in_transit', 'DHL',     'DHL-7781-2290', current_date + 2, now() - interval '3 days'),
  (1, 4, 2,  99.80, 'delivered',  'UPS',     'UPS-1Z99-0042', current_date - 5, now() - interval '12 days'),
  -- Omer
  (2, 3, 1, 399.00, 'shipped',    'FedEx',   'FDX-5521-8873', current_date + 4, now() - interval '1 day'),
  (2, 5, 1,  59.00, 'delivered',  'Israel Post', 'IL-RR-200341', current_date - 8, now() - interval '15 days'),
  -- Maya
  (3, 2, 1, 129.00, 'processing', NULL,      NULL,            current_date + 6, now() - interval '2 hours'),
  (3, 7, 1,  79.00, 'delivered',  'UPS',     'UPS-1Z77-3310', current_date - 20, now() - interval '30 days');

INSERT INTO payments (user_id, order_id, amount, method, status, paid_at) VALUES
  (1, 1, 249.00, 'Visa •••• 4242',       'paid',     now() - interval '3 days'),
  (1, 2,  99.80, 'Visa •••• 4242',       'paid',     now() - interval '12 days'),
  (2, 3, 399.00, 'Mastercard •••• 5100', 'paid',     now() - interval '1 day'),
  (2, 4,  59.00, 'PayPal',               'paid',     now() - interval '15 days'),
  (3, 5, 129.00, 'Visa •••• 1881',       'pending',  now() - interval '2 hours'),
  (3, 6,  79.00, 'Visa •••• 1881',       'refunded', now() - interval '30 days');

INSERT INTO refund_accounts (user_id, holder_name, bank_name, account_number) VALUES
  (1, 'Dana Levi', 'Bank Leumi',   'IL62-0108-0000-0009-9999-999'),
  (3, 'Maya Katz', 'Bank Hapoalim','IL31-0126-1000-0000-1234-567');

INSERT INTO refunds (user_id, payment_id, amount, reason, created_at) VALUES
  (3, 6, 79.00, 'Webcam arrived damaged', now() - interval '25 days');
