'use strict';
// Requiere TEST_DATABASE_URL (Postgres desechable). Nunca llama a Stripe: fetch es simulado.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { Pool } = require('pg');
const createStripe = require('../stripe');

const SECRET = 'whsec_test_local';
const env = { STRIPE_SECRET_KEY: 'sk_test_fake', STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_MONTHLY: 'price_m', STRIPE_PRICE_YEARLY: 'price_y', APP_BASE_URL: 'https://app.example' };
const U1 = '11111111-1111-1111-1111-111111111111', U2 = '22222222-2222-2222-2222-222222222222', U3 = '33333333-3333-3333-3333-333333333333';
const sign = (body, t = Math.floor(Date.now() / 1000), secret = SECRET) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

if (!process.env.TEST_DATABASE_URL) test('stripe (omitido: sin TEST_DATABASE_URL)', { skip: true }, () => {});
else test('stripe integration', async t => {
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await pool.query(`CREATE TABLE usuarios(id uuid PRIMARY KEY, correo text, activo boolean DEFAULT true);
    CREATE TABLE cryapp_user_subscriptions(user_id uuid PRIMARY KEY, plan_id text NOT NULL, starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz NOT NULL, payment_id uuid);
    INSERT INTO usuarios VALUES('${U1}','a@x.co'),('${U2}','b@x.co'),('${U3}','c@x.co');
    INSERT INTO cryapp_user_subscriptions(user_id,plan_id,ends_at) VALUES('${U2}','premium', now()+interval '90 days');`);
  const calls = [];
  const subs = {};
  const fakeFetch = async (url, o) => {
    calls.push({ url, method: o.method, body: o.body });
    const mk = j => ({ ok: true, status: 200, json: async () => j });
    if (url.endsWith('/v1/customers')) return mk({ id: 'cus_1' });
    if (url.endsWith('/v1/checkout/sessions')) return mk({ id: 'cs_1', url: 'https://checkout.stripe.com/c/cs_1' });
    const m = /subscriptions\/(.+)$/.exec(url); if (m) return mk(subs[m[1]]);
    return { ok: false, status: 404, json: async () => ({ error: { type: 'x' } }) };
  };
  const stripe = createStripe(pool, async req => { const u = req.headers.authorization; if (!u) throw Error('Sesión requerida'); return u.replace('Bearer ', ''); }, { env, fetch: fakeFetch });
  await stripe.init();
  const server = http.createServer((q, r) => stripe.handler(q, r));
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', body, headers });
  const hook = (ev, o = {}) => { const b = JSON.stringify(ev); return post('/api/stripe/webhook', b, { 'stripe-signature': o.sig || sign(b) }); };
  const now = Math.floor(Date.now() / 1000);
  const sub = (id, uid, status, end, extra = {}) => ({ id, object: 'subscription', customer: 'cus_1', status, current_period_end: end, cancel_at_period_end: false, metadata: { user_id: uid }, items: { data: [{ price: { id: 'price_m' } }] }, ...extra });
  const evt = (id, type, object, created = now) => ({ id, object: 'event', type, created, data: { object } });
  const row = uid => pool.query('SELECT plan_id,ends_at,stripe_subscription_id FROM cryapp_user_subscriptions WHERE user_id=$1', [uid]).then(r => r.rows[0]);

  await t.test('verifySignature', () => {
    const raw = Buffer.from('{"a":1}');
    assert.ok(createStripe.verifySignature(raw, sign(raw.toString()), SECRET));
    assert.ok(!createStripe.verifySignature(raw, sign(raw.toString(), now - 4000), SECRET));
    assert.ok(!createStripe.verifySignature(Buffer.from('{"a":2}'), sign(raw.toString()), SECRET));
    assert.ok(!createStripe.verifySignature(raw, 'garbage', SECRET));
  });
  await t.test('webhook rechaza firma inválida y thin events', async () => {
    const b = JSON.stringify(evt('evt_bad', 'customer.subscription.created', sub('sub_x', U1, 'active', now + 1000)));
    assert.equal((await post('/api/stripe/webhook', b, { 'stripe-signature': sign(b, now, 'otro') })).status, 400);
    assert.equal((await post('/api/stripe/webhook', b)).status, 400);
    const thin = JSON.stringify({ id: 'evt_thin', object: 'v2.core.event', type: 'x', related_object: { id: 'sub_x' } });
    assert.equal((await post('/api/stripe/webhook', thin, { 'stripe-signature': sign(thin) })).status, 400);
    assert.equal((await pool.query('SELECT 1 FROM cryapp_stripe_events')).rowCount, 0);
  });
  await t.test('checkout exige sesión y plan válido', async () => {
    assert.equal((await post('/api/stripe/checkout', '{"interval":"monthly"}')).status, 401);
    assert.equal((await post('/api/stripe/checkout', '{"interval":"weekly"}', { authorization: 'Bearer ' + U1 })).status, 400);
    const r = await post('/api/stripe/checkout', '{"interval":"yearly"}', { authorization: 'Bearer ' + U1 });
    assert.equal(r.status, 200); assert.match((await r.json()).url, /^https:\/\/checkout\.stripe\.com/);
    const s = calls.find(c => c.url.endsWith('/checkout/sessions')).body;
    assert.match(s, /price_y/); assert.match(s, /mode=subscription/);
  });
  await t.test('checkout no pisa premium manual', async () => {
    const r = await post('/api/stripe/checkout', '{"interval":"monthly"}', { authorization: 'Bearer ' + U2 });
    assert.equal(r.status, 409);
  });
  await t.test('activa PRO, es idempotente y renueva', async () => {
    const end1 = now + 30 * 86400;
    subs.sub_1 = sub('sub_1', U1, 'active', end1);
    const e = evt('evt_1', 'checkout.session.completed', { mode: 'subscription', subscription: 'sub_1' });
    assert.equal((await (await hook(e)).json()).outcome, 'activada');
    let r = await row(U1); assert.equal(r.plan_id, 'pro'); assert.equal(Math.round(r.ends_at / 1000), end1);
    assert.equal((await (await hook(e)).json()).duplicate, true);
    const end2 = end1 + 30 * 86400;
    await hook(evt('evt_2', 'customer.subscription.updated', sub('sub_1', U1, 'active', end2), now + 5));
    r = await row(U1); assert.equal(Math.round(r.ends_at / 1000), end2);
    // evento antiguo no retrocede
    await hook(evt('evt_3', 'customer.subscription.updated', sub('sub_1', U1, 'active', end1), now - 100));
    assert.equal(Math.round((await row(U1)).ends_at / 1000), end2);
    // renovación por invoice.paid
    const end3 = end2 + 30 * 86400; subs.sub_1 = sub('sub_1', U1, 'active', end3);
    await hook(evt('evt_4', 'invoice.paid', { subscription: 'sub_1' }, now + 10));
    assert.equal(Math.round((await row(U1)).ends_at / 1000), end3);
  });
  await t.test('cancelar al final del periodo mantiene acceso; borrar lo termina', async () => {
    const r0 = await row(U1);
    await hook(evt('evt_5', 'customer.subscription.updated', sub('sub_1', U1, 'active', Math.round(r0.ends_at / 1000), { cancel_at_period_end: true }), now + 20));
    assert.ok(new Date((await row(U1)).ends_at) > new Date());
    assert.equal((await pool.query("SELECT cancel_at_period_end c FROM cryapp_stripe_subscriptions WHERE stripe_subscription_id='sub_1'")).rows[0].c, true);
    await hook(evt('evt_6', 'customer.subscription.deleted', sub('sub_1', U1, 'canceled', Math.round(r0.ends_at / 1000)), now + 30));
    assert.ok(new Date((await row(U1)).ends_at) <= new Date());
  });
  await t.test('premium manual vigente se conserva', async () => {
    const before = await row(U2);
    await hook(evt('evt_7', 'customer.subscription.created', sub('sub_2', U2, 'active', now + 99999)));
    await hook(evt('evt_8', 'customer.subscription.deleted', sub('sub_2', U2, 'canceled', now + 99999), now + 5));
    const after = await row(U2);
    assert.equal(after.plan_id, 'premium'); assert.equal(+after.ends_at, +before.ends_at); assert.equal(after.stripe_subscription_id, null);
  });
  await t.test('precio desconocido o sin user_id no activa; fallo no marca evento', async () => {
    const s = sub('sub_3', U3, 'active', now + 9999); s.items.data[0].price.id = 'price_otro';
    assert.equal((await (await hook(evt('evt_9', 'customer.subscription.created', s))).json()).outcome, 'precio desconocido');
    assert.equal(await row(U3), undefined);
    subs.sub_4 = undefined;
    const orig = fakeFetch; // checkout.session.completed con fallo de API => 500 y reintentable
    const r = await hook(evt('evt_10', 'checkout.session.completed', { mode: 'subscription', subscription: 'sub_missing' }));
    assert.equal(r.status, 500);
    assert.equal((await pool.query("SELECT 1 FROM cryapp_stripe_events WHERE event_id='evt_10'")).rowCount, 0);
  });
  await t.test('pago fallido: past_due conserva el periodo pagado, no extiende', async () => {
    const end = now + 20 * 86400; subs.sub_5 = sub('sub_5', U3, 'active', end);
    await hook(evt('evt_11', 'customer.subscription.created', subs.sub_5, now));
    const before = await row(U3);
    subs.sub_5 = sub('sub_5', U3, 'past_due', end + 30 * 86400);
    const r = await (await hook(evt('evt_12', 'invoice.payment_failed', { subscription: 'sub_5' }, now + 5))).json();
    assert.equal(r.outcome, 'sin cambios');
    assert.equal(+(await row(U3)).ends_at, +before.ends_at);
    assert.equal((await pool.query("SELECT status FROM cryapp_stripe_subscriptions WHERE stripe_subscription_id='sub_5'")).rows[0].status, 'past_due');
    subs.sub_5 = sub('sub_5', U3, 'unpaid', end);
    await hook(evt('evt_13', 'customer.subscription.updated', subs.sub_5, now + 6));
    assert.ok(new Date((await row(U3)).ends_at) <= new Date());
  });
  await t.test('rechaza eventos live y clientes que no coinciden', async () => {
    const live = evt('evt_14', 'customer.subscription.created', sub('sub_6', U1, 'active', now + 9999)); live.livemode = true;
    assert.equal((await hook(live)).status, 400);
    const s7 = sub('sub_7', U1, 'active', now + 99999999, { customer: 'cus_otro' });
    assert.equal((await (await hook(evt('evt_15', 'customer.subscription.created', s7))).json()).outcome, 'cliente no coincide');
  });
  server.close(); await pool.end();
});
