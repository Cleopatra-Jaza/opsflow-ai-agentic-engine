-- OpsFlow initial database bootstrap
-- Mounted into /docker-entrypoint-initdb.d and executed once on first Postgres init.
-- Safe to re-run manually (idempotent where possible).

-- Enable pgvector for embedding storage and similarity search.
CREATE EXTENSION IF NOT EXISTS vector;

-- ---------------------------------------------------------------------------
-- CRM reference tables
-- These tables provide live business data the agent can query during workflows.
-- Schema aligns with backend ORM models (core.database).
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS customers (
    id             BIGSERIAL PRIMARY KEY,
    name           VARCHAR(255) NOT NULL,
    email          VARCHAR(255) NOT NULL UNIQUE,
    tier           VARCHAR(50) NOT NULL DEFAULT 'starter',   -- starter, growth, enterprise
    account_status VARCHAR(50) NOT NULL DEFAULT 'active',    -- active, churn_risk, suspended
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
    id              BIGSERIAL PRIMARY KEY,
    customer_id     BIGINT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    product_name    VARCHAR(255) NOT NULL,
    amount_usd      NUMERIC(12, 2) NOT NULL,
    status          VARCHAR(50) NOT NULL DEFAULT 'pending',  -- pending, processing, shipped, delivered, cancelled, refunded
    refund_eligible BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_customers_account_status ON customers(account_status);

-- ---------------------------------------------------------------------------
-- Seed data: 5 realistic B2B/SaaS customers
-- ---------------------------------------------------------------------------

INSERT INTO customers (id, name, email, tier, account_status, created_at) VALUES
    (1001, 'Acme Logistics GmbH',    'lena.fischer@acmelogistics.example', 'enterprise', 'active',     '2024-02-15 09:30:00+00'),
    (1002, 'Nimbus Analytics Inc.',   'marcus.reed@nimbusanalytics.example', 'growth',     'active',     '2024-06-03 16:45:00+00'),
    (1003, 'GreenLeaf Retail Ltd',    'priya.shah@greenleafretail.example',  'starter',    'churn_risk', '2025-01-12 11:00:00+00'),
    (1004, 'Helios Manufacturing SA','carlos.mendes@heliosmfg.example',     'enterprise', 'active',     '2023-09-28 08:15:00+00'),
    (1005, 'Asteria Health Partners', 'naomi.okafor@asteriahealth.example',  'growth',     'suspended',  '2024-11-05 13:20:00+00')
ON CONFLICT (id) DO NOTHING;

-- Keep sequence in sync with explicit IDs.
SELECT setval(pg_get_serial_sequence('customers', 'id'), (SELECT MAX(id) FROM customers));

-- ---------------------------------------------------------------------------
-- Seed data: 8 realistic orders linked to customers
-- ---------------------------------------------------------------------------

INSERT INTO orders (id, customer_id, product_name, amount_usd, status, refund_eligible, created_at) VALUES
    (2001, 1001, 'Enterprise Annual Renewal (FY2026)',           25000.00, 'delivered',  FALSE, '2026-01-10 10:00:00+00'),
    (2002, 1001, 'Premium Support Package (Q1 Add-on)',          7500.00, 'processing', TRUE,  '2026-12-15 09:30:00+00'),
    (2003, 1002, 'Growth Plan Annual Subscription',              12000.00, 'delivered',  FALSE, '2026-06-03 16:50:00+00'),
    (2004, 1002, 'Analytics Seats Expansion (+25)',               3500.00, 'pending',    TRUE,  '2026-12-20 14:00:00+00'),
    (2005, 1003, 'Starter Onboarding Package',                     800.00, 'cancelled',  FALSE, '2026-11-02 08:00:00+00'),
    (2006, 1004, 'Enterprise Renewal + Integration Services',    45000.00, 'delivered',  FALSE, '2026-09-28 09:00:00+00'),
    (2007, 1004, 'On-Prem Connector Appliance (3 units)',       15000.00, 'shipped',    FALSE, '2026-12-18 07:45:00+00'),
    (2008, 1005, 'Growth Plan Renewal',                           9000.00, 'delivered',  TRUE,  '2026-11-05 13:30:00+00')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('orders', 'id'), (SELECT MAX(id) FROM orders));
