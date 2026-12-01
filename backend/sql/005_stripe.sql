-- CryApp Stripe (modo test). Solo aditivo: no modifica ni borra datos existentes.
BEGIN;
CREATE TABLE IF NOT EXISTS cryapp_stripe_customers (
  user_id uuid PRIMARY KEY,
  stripe_customer_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS cryapp_stripe_subscriptions (
  stripe_subscription_id text PRIMARY KEY,
  user_id uuid NOT NULL,
  stripe_customer_id text,
  price_id text,
  plan_id text NOT NULL DEFAULT 'pro',
  status text NOT NULL,
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  last_event_created bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cryapp_stripe_subscriptions_user ON cryapp_stripe_subscriptions(user_id);
CREATE TABLE IF NOT EXISTS cryapp_stripe_events (
  event_id text PRIMARY KEY,
  type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cryapp_user_subscriptions ADD COLUMN IF NOT EXISTS stripe_subscription_id text;
COMMIT;
