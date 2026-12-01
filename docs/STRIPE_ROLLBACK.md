# Stripe (modo test): despliegue y reversión

## Antes de desplegar
- Variables en `refreshing-energy`: STRIPE_SECRET_KEY (sk_test_), STRIPE_PRICE_MONTHLY, STRIPE_PRICE_YEARLY, STRIPE_WEBHOOK_SECRET, APP_BASE_URL.
- Respaldo de Postgres (Railway > Postgres > Backups) antes del primer despliegue.

## Verificación posterior al despliegue
1. `GET /health` y `/health/db` responden ok.
2. `railway-env node backend/scripts/stripe-validate.js` en el servicio: todo OK.
3. Stripe (modo test) > Webhooks > CryApp snapshot webhook > enviar evento de prueba: respuesta 200.
4. Crear suscripción de prueba con tarjeta 4242: el usuario pasa a PRO.
5. Solo entonces desactivar el destino Thin "CryApp Stripe Test".

## Reversión
Todo es aditivo; revertir el código no requiere tocar datos.
1. Railway > refreshing-energy > Deployments > desplegar de nuevo el despliegue anterior (o `git revert` del merge del PR #2 y push por PR).
2. Stripe: desactivar el webhook Snapshot (no borrarlo) y, si se desactivó, reactivar "CryApp Stripe Test".
3. Datos: las tablas `cryapp_stripe_customers`, `cryapp_stripe_subscriptions`, `cryapp_stripe_events` y la columna `cryapp_user_subscriptions.stripe_subscription_id` pueden quedarse (inofensivas). No se borran sin respaldo y aprobación.
4. Usuarios activados por Stripe durante la ventana conservan su PRO hasta `ends_at`; revisar con:
   `SELECT user_id, ends_at FROM cryapp_user_subscriptions WHERE stripe_subscription_id IS NOT NULL;`
5. Eventos no entregados: Stripe reintenta hasta 3 días; tras restaurar, reenviar desde el panel.
