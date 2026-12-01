'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const pathModule = require('node:path');

const SCHEMA = fs.readFileSync(pathModule.join(__dirname, 'sql', '005_stripe.sql'), 'utf8');
const ACTIVE = new Set(['active', 'trialing']);
const TOLERANCE_SECONDS = 300;
const MAX_WEBHOOK_BYTES = 1024 * 1024;

const reply = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };

async function readRaw(req, limit) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(Error('too large'), { status: 413 }); chunks.push(c); }
  return Buffer.concat(chunks);
}

// Verifica Stripe-Signature sobre el cuerpo crudo (HMAC-SHA256 de "t.payload").
function verifySignature(raw, header, secret, now = Math.floor(Date.now() / 1000)) {
  if (!secret || !header || !Buffer.isBuffer(raw)) return false;
  let t = null; const sigs = [];
  for (const part of String(header).split(',')) {
    const i = part.indexOf('='); if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = v; else if (k === 'v1') sigs.push(v);
  }
  if (!/^\d+$/.test(t || '') || !sigs.length) return false;
  if (Math.abs(now - Number(t)) > TOLERANCE_SECONDS) return false;
  const expected = crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(t + '.'), raw])).digest();
  return sigs.some(s => { const b = Buffer.from(s, 'hex'); return b.length === expected.length && crypto.timingSafeEqual(b, expected); });
}

module.exports = function createStripe(pool, identify, opts = {}) {
  const env = opts.env || process.env;
  const fetchFn = opts.fetch || globalThis.fetch;
  let initialized;
  const init = () => initialized ||= pool.query(SCHEMA).catch(e => { initialized = null; throw e; });

  async function api(method, path, form, idemKey) {
    const key = env.STRIPE_SECRET_KEY;
    if (!key) throw Object.assign(new Error('STRIPE_SECRET_KEY no configurada'), { status: 503 });
    if (!key.startsWith('sk_test_') && env.STRIPE_ALLOW_LIVE !== '1') throw Object.assign(new Error('Solo se permiten claves de prueba'), { status: 503 });
    const headers = { Authorization: 'Bearer ' + key };
    if (idemKey) headers['Idempotency-Key'] = idemKey;
    let body;
    if (form) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    const r = await fetchFn('https://api.stripe.com' + path, { method, headers, body });
    const j = await r.json();
    if (!r.ok) throw Object.assign(new Error('Stripe API ' + r.status + ': ' + (j.error?.type || 'error')), { status: 502 });
    return j;
  }

  const priceFor = interval => interval === 'monthly' ? env.STRIPE_PRICE_MONTHLY : interval === 'yearly' ? env.STRIPE_PRICE_YEARLY : null;
  const planForPrice = priceId => (priceId && (priceId === env.STRIPE_PRICE_MONTHLY || priceId === env.STRIPE_PRICE_YEARLY)) ? 'pro' : null;

  async function checkout(req, res) {
    const uid = await identify(req);
    let data = {};
    try { data = JSON.parse((await readRaw(req, 4096)).toString('utf8') || '{}'); } catch { return reply(res, 400, { error: 'Solicitud inválida' }); }
    const price = priceFor(data.interval);
    if (!price) return reply(res, 400, { error: 'interval debe ser monthly o yearly' });
    await init();
    // Preservar suscripciones manuales/premium vigentes: no se vende encima.
    const cur = await pool.query('SELECT plan_id,ends_at,stripe_subscription_id FROM cryapp_user_subscriptions WHERE user_id=$1 AND ends_at>now()', [uid]);
    if (cur.rowCount && !cur.rows[0].stripe_subscription_id) return reply(res, 409, { error: 'Ya tienes una suscripción activa', plan: cur.rows[0].plan_id });
    const live = await pool.query("SELECT 1 FROM cryapp_stripe_subscriptions WHERE user_id=$1 AND status IN ('active','trialing','past_due') AND NOT cancel_at_period_end LIMIT 1", [uid]);
    if (live.rowCount) return reply(res, 409, { error: 'Ya tienes una suscripción Stripe activa' });

    let cust = (await pool.query('SELECT stripe_customer_id FROM cryapp_stripe_customers WHERE user_id=$1', [uid])).rows[0]?.stripe_customer_id;
    if (!cust) {
      const u = await pool.query('SELECT correo FROM usuarios WHERE id=$1', [uid]);
      const c = await api('POST', '/v1/customers', { email: u.rows[0]?.correo || '', 'metadata[user_id]': uid }, 'cryapp-cust-' + uid);
      await pool.query('INSERT INTO cryapp_stripe_customers(user_id,stripe_customer_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [uid, c.id]);
      cust = (await pool.query('SELECT stripe_customer_id FROM cryapp_stripe_customers WHERE user_id=$1', [uid])).rows[0].stripe_customer_id;
    }
    const base = (env.APP_BASE_URL || '').replace(/\/+$/, '');
    if (!base) return reply(res, 503, { error: 'APP_BASE_URL no configurada' });
    const s = await api('POST', '/v1/checkout/sessions', {
      mode: 'subscription', customer: cust, client_reference_id: uid,
      'line_items[0][price]': price, 'line_items[0][quantity]': '1',
      'metadata[user_id]': uid, 'subscription_data[metadata][user_id]': uid,
      success_url: base + '/?checkout=success', cancel_url: base + '/?checkout=cancel'
    });
    return reply(res, 200, { ok: true, url: s.url, id: s.id });
  }

  // Aplica el estado de una suscripción Stripe dentro de la transacción `c`.
  async function applySubscription(c, sub, eventCreated) {
    const uid = sub.metadata?.user_id;
    if (!/^[0-9a-f-]{36}$/i.test(uid || '')) return 'sin user_id';
    if (sub.livemode === true && env.STRIPE_ALLOW_LIVE !== '1') return 'live rechazado';
    const custId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id || null;
    const known = await c.query('SELECT stripe_customer_id FROM cryapp_stripe_customers WHERE user_id=$1', [uid]);
    if (known.rowCount && custId && known.rows[0].stripe_customer_id !== custId) return 'cliente no coincide';
    const priceId = sub.items?.data?.[0]?.price?.id;
    const plan = planForPrice(priceId);
    if (!plan) return 'precio desconocido';
    const periodEnd = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
    const endsAt = periodEnd ? new Date(periodEnd * 1000) : null;
    const prev = await c.query('SELECT last_event_created FROM cryapp_stripe_subscriptions WHERE stripe_subscription_id=$1 FOR UPDATE', [sub.id]);
    if (prev.rowCount && Number(prev.rows[0].last_event_created) > eventCreated) return 'evento antiguo';
    await c.query(`INSERT INTO cryapp_stripe_subscriptions(stripe_subscription_id,user_id,stripe_customer_id,price_id,plan_id,status,current_period_end,cancel_at_period_end,last_event_created)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (stripe_subscription_id) DO UPDATE SET status=EXCLUDED.status,price_id=EXCLUDED.price_id,current_period_end=EXCLUDED.current_period_end,
        cancel_at_period_end=EXCLUDED.cancel_at_period_end,stripe_customer_id=EXCLUDED.stripe_customer_id,last_event_created=EXCLUDED.last_event_created,updated_at=now()`,
      [sub.id, uid, typeof sub.customer === 'string' ? sub.customer : sub.customer?.id || null, priceId, plan, sub.status, endsAt, !!sub.cancel_at_period_end, eventCreated]);
    if (sub.customer && typeof sub.customer === 'string') await c.query('INSERT INTO cryapp_stripe_customers(user_id,stripe_customer_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [uid, sub.customer]);

    const row = await c.query('SELECT plan_id,ends_at,stripe_subscription_id FROM cryapp_user_subscriptions WHERE user_id=$1 FOR UPDATE', [uid]);
    const cur = row.rows[0];
    const stripeOwned = cur && cur.stripe_subscription_id === sub.id;
    const manualActive = cur && !cur.stripe_subscription_id && new Date(cur.ends_at) > new Date();
    if (ACTIVE.has(sub.status) && endsAt) {
      if (manualActive) return 'suscripción manual vigente conservada';
      if (!cur) await c.query("INSERT INTO cryapp_user_subscriptions(user_id,plan_id,starts_at,ends_at,stripe_subscription_id) VALUES($1,'pro',now(),$2,$3)", [uid, endsAt, sub.id]);
      else await c.query("UPDATE cryapp_user_subscriptions SET plan_id='pro',ends_at=$2,stripe_subscription_id=$3,starts_at=CASE WHEN ends_at>now() AND stripe_subscription_id=$3 THEN starts_at ELSE now() END WHERE user_id=$1", [uid, endsAt, sub.id]);
      return 'activada';
    }
    // canceled / unpaid / incomplete_expired: solo acorta filas que originó esta suscripción Stripe.
    if (stripeOwned && ['canceled', 'unpaid', 'incomplete_expired'].includes(sub.status)) {
      await c.query('UPDATE cryapp_user_subscriptions SET ends_at=LEAST(ends_at,now()) WHERE user_id=$1', [uid]);
      return 'finalizada';
    }
    return 'sin cambios'; // past_due: se mantiene hasta fin del periodo pagado
  }

  async function handleEvent(c, ev) {
    const o = ev.data?.object || {};
    switch (ev.type) {
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        return applySubscription(c, o, ev.created);
      case 'checkout.session.completed':
        if (o.mode !== 'subscription' || !o.subscription) return 'ignorado';
        return applySubscription(c, await api('GET', '/v1/subscriptions/' + encodeURIComponent(typeof o.subscription === 'string' ? o.subscription : o.subscription.id)), ev.created);
      case 'invoice.paid':
      case 'invoice.payment_succeeded':
      case 'invoice.payment_failed': {
        const sid = o.subscription || o.parent?.subscription_details?.subscription;
        if (!sid) return 'ignorado';
        return applySubscription(c, await api('GET', '/v1/subscriptions/' + encodeURIComponent(sid)), ev.created);
      }
      default: return 'ignorado';
    }
  }

  async function webhook(req, res) {
    if (req.method !== 'POST') return reply(res, 405, { error: 'Método no permitido' });
    const secret = env.STRIPE_WEBHOOK_SECRET;
    if (!secret) return reply(res, 503, { error: 'Webhook no configurado' });
    let raw;
    try { raw = await readRaw(req, MAX_WEBHOOK_BYTES); } catch { return reply(res, 413, { error: 'Cuerpo demasiado grande' }); }
    if (!verifySignature(raw, req.headers['stripe-signature'], secret)) return reply(res, 400, { error: 'Firma inválida' });
    let ev;
    try { ev = JSON.parse(raw.toString('utf8')); } catch { return reply(res, 400, { error: 'JSON inválido' }); }
    if (!ev?.id || !ev.type || ev.object !== 'event') return reply(res, 400, { error: 'Evento inválido' }); // rechaza thin events
    if (!ev.data?.object) return reply(res, 400, { error: 'Se requiere payload snapshot' });
    if (ev.livemode === true && env.STRIPE_ALLOW_LIVE !== '1') return reply(res, 400, { error: 'Eventos live no permitidos (solo modo test)' });
    const c = await pool.connect();
    try {
      await init();
      await c.query('BEGIN');
      const ins = await c.query('INSERT INTO cryapp_stripe_events(event_id,type) VALUES($1,$2) ON CONFLICT DO NOTHING', [ev.id, ev.type]);
      if (!ins.rowCount) { await c.query('ROLLBACK'); return reply(res, 200, { received: true, duplicate: true }); }
      const outcome = await handleEvent(c, ev);
      await c.query('COMMIT');
      return reply(res, 200, { received: true, outcome });
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      console.error('Stripe webhook:', e.message);
      return reply(res, 500, { error: 'Error procesando evento' }); // Stripe reintenta; el evento no quedó marcado
    } finally { c.release(); }
  }

  async function handler(req, res) {
    const path = new URL(req.url, 'http://localhost').pathname;
    try {
      if (path === '/api/stripe/webhook') return await webhook(req, res);
      if (path === '/api/stripe/checkout' && req.method === 'POST') return await checkout(req, res);
      return reply(res, 404, { error: 'Ruta no encontrada' });
    } catch (e) {
      if (/Sesión|jwt|token|Cuenta desactivada/i.test(e.message)) return reply(res, 401, { error: 'Sesión inválida o cuenta desactivada' });
      console.error('Stripe:', e.message);
      return reply(res, e.status || 500, { error: e.status === 503 ? e.message : 'No se pudo completar la solicitud' });
    }
  }
  return { handler, verifySignature, init };
};
module.exports.verifySignature = verifySignature;
