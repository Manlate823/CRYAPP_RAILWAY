'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const pathModule = require('node:path');

const SCHEMA = ['005_stripe.sql', '006_tiers.sql'].map(f => fs.readFileSync(pathModule.join(__dirname, 'sql', f), 'utf8')).join('\n');
const TIER_PLAN = { intermedio: 'pro', premium: 'premium' }; // Intermedio conserva el id interno 'pro'
const INTERVALS = { monthly: 'MONTHLY', yearly: 'YEARLY' };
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

  const priceFor = (tier, interval) => (TIER_PLAN[tier] && INTERVALS[interval]) ? env[`STRIPE_PRICE_${tier.toUpperCase()}_${INTERVALS[interval]}`] : null;
  const planForPrice = priceId => {
    if (!priceId) return null;
    for (const tier of Object.keys(TIER_PLAN)) for (const iv of Object.values(INTERVALS)) if (env[`STRIPE_PRICE_${tier.toUpperCase()}_${iv}`] === priceId) return TIER_PLAN[tier];
    // Precios anteriores (4.99 / 49.99, archivados): las suscripciones existentes siguen siendo Intermedio.
    if (priceId === env.STRIPE_PRICE_MONTHLY || priceId === env.STRIPE_PRICE_YEARLY) return 'pro';
    return null;
  };
  const readJson = async req => { try { return JSON.parse((await readRaw(req, 4096)).toString('utf8') || '{}'); } catch { return null; } };
  const liveSub = async (db, uid) => (await db.query("SELECT stripe_subscription_id,status,plan_id,price_id,cancel_at_period_end FROM cryapp_stripe_subscriptions WHERE user_id=$1 AND status IN ('active','trialing','past_due') ORDER BY updated_at DESC LIMIT 1", [uid])).rows[0];

  async function checkout(req, res) {
    const uid = await identify(req);
    const data = await readJson(req);
    if (!data) return reply(res, 400, { error: 'Solicitud inválida' });
    const tier = data.tier || 'intermedio';
    const price = priceFor(tier, data.interval);
    if (!price) return reply(res, 400, { error: 'tier debe ser intermedio o premium e interval monthly o yearly' });
    await init();
    // Preservar suscripciones manuales vigentes (el mes gratis sí puede reemplazarse por un plan de pago).
    const cur = await pool.query('SELECT plan_id,ends_at,stripe_subscription_id,is_trial FROM cryapp_user_subscriptions WHERE user_id=$1 AND ends_at>now()', [uid]);
    if (cur.rowCount && !cur.rows[0].stripe_subscription_id && !cur.rows[0].is_trial) return reply(res, 409, { error: 'Ya tienes una suscripción activa', plan: cur.rows[0].plan_id });
    if (await liveSub(pool, uid)) return reply(res, 409, { error: 'Ya tienes una suscripción Stripe activa; usa cambio de plan' });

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
      'metadata[user_id]': uid, 'subscription_data[metadata][user_id]': uid, 'subscription_data[metadata][tier]': tier,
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
      ON CONFLICT (stripe_subscription_id) DO UPDATE SET status=EXCLUDED.status,price_id=EXCLUDED.price_id,plan_id=EXCLUDED.plan_id,current_period_end=EXCLUDED.current_period_end,
        cancel_at_period_end=EXCLUDED.cancel_at_period_end,stripe_customer_id=EXCLUDED.stripe_customer_id,last_event_created=EXCLUDED.last_event_created,updated_at=now()`,
      [sub.id, uid, typeof sub.customer === 'string' ? sub.customer : sub.customer?.id || null, priceId, plan, sub.status, endsAt, !!sub.cancel_at_period_end, eventCreated]);
    if (sub.customer && typeof sub.customer === 'string') await c.query('INSERT INTO cryapp_stripe_customers(user_id,stripe_customer_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [uid, sub.customer]);

    const row = await c.query('SELECT plan_id,ends_at,stripe_subscription_id,is_trial FROM cryapp_user_subscriptions WHERE user_id=$1 FOR UPDATE', [uid]);
    const cur = row.rows[0];
    const stripeOwned = cur && cur.stripe_subscription_id === sub.id;
    const manualActive = cur && !cur.stripe_subscription_id && !cur.is_trial && new Date(cur.ends_at) > new Date();
    if (ACTIVE.has(sub.status) && endsAt) {
      if (manualActive) return 'suscripción manual vigente conservada';
      if (!cur) await c.query("INSERT INTO cryapp_user_subscriptions(user_id,plan_id,starts_at,ends_at,stripe_subscription_id,is_trial) VALUES($1,$4,now(),$2,$3,false)", [uid, endsAt, sub.id, plan]);
      else await c.query("UPDATE cryapp_user_subscriptions SET plan_id=$4,ends_at=$2,stripe_subscription_id=$3,is_trial=false,starts_at=CASE WHEN ends_at>now() AND stripe_subscription_id=$3 THEN starts_at ELSE now() END WHERE user_id=$1", [uid, endsAt, sub.id, plan]);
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

  // Cambio de plan / cancelación / reanudación sobre la suscripción Stripe existente del usuario.
  async function mutateSubscription(req, res, kind) {
    const uid = await identify(req);
    const data = await readJson(req);
    if (!data) return reply(res, 400, { error: 'Solicitud inválida' });
    await init();
    const row = await liveSub(pool, uid);
    if (!row) return reply(res, 404, { error: 'No tienes una suscripción Stripe activa' });
    const cur = await api('GET', '/v1/subscriptions/' + encodeURIComponent(row.stripe_subscription_id));
    if (cur.metadata?.user_id !== uid) return reply(res, 403, { error: 'Suscripción no pertenece a tu cuenta' });
    let form;
    if (kind === 'change') {
      const price = priceFor(data.tier, data.interval);
      if (!price) return reply(res, 400, { error: 'tier o interval inválido' });
      if (cur.items?.data?.[0]?.price?.id === price) return reply(res, 409, { error: 'Ya estás en ese plan' });
      form = { 'items[0][id]': cur.items.data[0].id, 'items[0][price]': price, proration_behavior: 'create_prorations', cancel_at_period_end: 'false' };
    } else form = { cancel_at_period_end: kind === 'cancel' ? 'true' : 'false' };
    const updated = await api('POST', '/v1/subscriptions/' + encodeURIComponent(cur.id), form);
    const c = await pool.connect();
    try { await c.query('BEGIN'); const outcome = await applySubscription(c, updated, Math.floor(Date.now() / 1000)); await c.query('COMMIT'); return reply(res, 200, { ok: true, outcome }); }
    catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
  }

  async function status(req, res) {
    const uid = await identify(req);
    await init();
    const m = (await pool.query("SELECT s.plan_id,s.ends_at,s.is_trial,s.stripe_subscription_id FROM cryapp_user_subscriptions s JOIN cryapp_subscription_plans p ON p.id=s.plan_id WHERE s.user_id=$1 AND s.ends_at>now() AND p.active=TRUE", [uid])).rows[0];
    const sub = await liveSub(pool, uid);
    return reply(res, 200, { ok: true, plan: m?.plan_id || 'free', endsAt: m?.ends_at || null,
      source: !m ? 'none' : m.is_trial ? 'trial' : m.stripe_subscription_id ? 'stripe' : 'manual',
      cancelAtPeriodEnd: !!sub?.cancel_at_period_end, stripeStatus: sub?.status || null });
  }

  async function adminOverview(req, res) {
    const uid = await identify(req);
    if (!(await pool.query('SELECT 1 FROM cryapp_admin_roles WHERE user_id=$1', [uid])).rowCount) return reply(res, 403, { error: 'Solo administradores' });
    await init();
    const [byPlan, trials, bySt, recent] = await Promise.all([
      pool.query("SELECT plan_id, count(*)::int n FROM cryapp_user_subscriptions WHERE ends_at>now() GROUP BY plan_id ORDER BY plan_id"),
      pool.query("SELECT count(*) FILTER (WHERE ends_at>now())::int activos, count(*) FILTER (WHERE ends_at<=now())::int vencidos FROM cryapp_user_subscriptions WHERE is_trial"),
      pool.query("SELECT status, count(*)::int n FROM cryapp_stripe_subscriptions GROUP BY status ORDER BY status"),
      pool.query("SELECT u.correo, s.plan_id, s.status, s.current_period_end, s.cancel_at_period_end FROM cryapp_stripe_subscriptions s JOIN usuarios u ON u.id=s.user_id ORDER BY s.updated_at DESC LIMIT 50")]);
    return reply(res, 200, { ok: true, activePlans: byPlan.rows, trials: trials.rows[0], stripeStatuses: bySt.rows, recent: recent.rows });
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
      if (path === '/api/stripe/change-plan' && req.method === 'POST') return await mutateSubscription(req, res, 'change');
      if (path === '/api/stripe/cancel' && req.method === 'POST') return await mutateSubscription(req, res, 'cancel');
      if (path === '/api/stripe/resume' && req.method === 'POST') return await mutateSubscription(req, res, 'resume');
      if (path === '/api/stripe/status' && req.method === 'GET') return await status(req, res);
      if (path === '/api/stripe/admin/overview' && req.method === 'GET') return await adminOverview(req, res);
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
