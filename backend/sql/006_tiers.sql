-- Tres niveles: Basico (gratis) / Intermedio (plan 'pro') / Premium. Solo aditivo.
BEGIN;
ALTER TABLE cryapp_user_subscriptions ADD COLUMN IF NOT EXISTS is_trial boolean NOT NULL DEFAULT false;
ALTER TABLE cryapp_subscription_plans ADD COLUMN IF NOT EXISTS price_usd_yearly numeric(12,2);
-- Se aplica una sola vez (mientras price_usd_yearly sea NULL); no pisa ediciones posteriores del admin.
UPDATE cryapp_subscription_plans SET
  name = CASE id WHEN 'pro' THEN 'Intermedio' WHEN 'premium' THEN 'Premium' END,
  price_usd = CASE id WHEN 'pro' THEN 15.99 WHEN 'premium' THEN 25.99 END,
  price_usd_yearly = CASE id WHEN 'pro' THEN 159.90 WHEN 'premium' THEN 259.90 END
WHERE id IN ('pro','premium') AND price_usd_yearly IS NULL;
COMMIT;
