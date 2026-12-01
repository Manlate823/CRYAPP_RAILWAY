'use strict';
// Requiere TEST_DATABASE_URL (Postgres desechable). Nunca llama a Stripe: fetch es simulado.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { Pool } = require('pg');
const createStripe = require('../stripe');

const SECRET = 'whsec_test_local';
const env = { STRIPE_SECRET_KEY: 'sk_test_fake', STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_MONTHLY: 'price_m', STRIPE_PRICE_YEARLY: 'price_y', STRIPE_PRICE_INTERMEDIO_MONTHLY: 'pi_m', STRIPE_PRICE_INTERMEDIO_YEARLY: 'pi_y', STRIPE_PRICE_PREMIUM_MONTHLY: 'pp_m', STRIPE_PRICE_PREMIUM_YEARLY: 'pp_y', APP_BASE_URL: 'https://app.example' };
const U1 = '11111111-1111-1111-1111-111111111111', U2 = '22222222-2222-2222-2222-222222222222', U3 = '33333333-3333-3333-3333-333333333333';
const sign = (body, t = Math.floor(Date.now() / 1000), secret = SECRET) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

if (!process.env.TEST_DATABASE_URL) test('stripe (omitido: sin TEST_DATABASE_URL)', { skip: true }, () => {});
else test('stripe integration', async t => {
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await pool.query(`CREATE TABLE usuarios(id uuid PRIMARY KEY, correo text, activo boolean DEFAULT true);
    CREATE TABLE cryapp_subscription_plans(id text PRIMARY KEY, name text, active boolean DEFAULT true, price_usd numeric(12,2), duration_days int DEFAULT 30);
    INSERT INTO cryapp_subscription_plans VALUES('pro','PRO',true,30,30),('premium','PREMIUM',true,50,30);
    CREATE TABLE cryapp_admin_roles(user_id uuid PRIMARY KEY);
    INSERT INTO cryapp_admin_roles VALUES('${U3}');
    CREATE TABLE cryapp_user_subscriptions(user_id uuid PRIMARY KEY, plan_id text NOT NULL, starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz NOT NULL, payment_id uuid);
    INSERT INTO usuarios VALUES('${U1}','a@x.co'),('${U2}','b@x.co'),('${U3}','c@x.co');
    INSERT INTO cryapp_user_subscriptions(user_id,plan_id,ends_at) VALUES('${U2}','premium', now()+interval '90 days');`);
  const calls = []; let custSeq = 0;
  const subs = {};
  const fakeFetch = async (url, o) => {
    calls.push({ url, method: o.method, body: o.body });
    const mk = j => ({ ok: true, status: 200, json: async () => j });
    if (url.endsWith('/v1/customers')) return mk({ id: 'cus_' + (++custSeq) });
    if (url.endsWith('/v1/checkout/sessions')) return mk({ id: 'cs_1', url: 'https://checkout.stripe.com/c/cs_1' });
    const m = /subscriptions\/(.+)$/.exec(url);
    if (m && o.method === 'POST') { const f = new URLSearchParams(o.body), cur = subs[m[1]]; if (f.get('items[0][price]')) cur.items.data[0].price.id = f.get('items[0][price]'); if (f.has('cancel_at_period_end')) cur.cancel_at_period_end = f.get('cancel_at_period_end') === 'true'; return mk(cur); }
    if (m) return mk(subs[m[1]]);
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
  const sub = (id, uid, status, end, extra = {}) => ({ id, object: 'subscription', customer: 'cus_1', status, current_period_end: end, cancel_at_period_end: false, metadata: { user_id: uid }, items: { data: [{ id: 'si_1', price: { id: 'price_m' } }] }, ...extra });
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
    assert.match(s, /pi_y/); assert.match(s, /mode=subscription/);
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
  const authz = u => ({ authorization: 'Bearer ' + u });
  const T = '44444444-4444-4444-4444-444444444444', T2 = '55555555-5555-5555-5555-555555555555';
  await pool.query(`INSERT INTO usuarios VALUES('${T}','t@x.co'),('${T2}','t2@x.co')`);
  await t.test('tres planes: Intermedio y Premium se activan con su precio', async () => {
    subs.sub_i = sub('sub_i', T, 'active', now + 30 * 86400, { items: { data: [{ id: 'si_i', price: { id: 'pi_m' } }] } });
    await hook(evt('evt_i', 'customer.subscription.created', subs.sub_i, now));
    assert.equal((await row(T)).plan_id, 'pro');
    subs.sub_p = sub('sub_p', T2, 'active', now + 365 * 86400, { items: { data: [{ id: 'si_p', price: { id: 'pp_y' } }] } });
    await hook(evt('evt_p', 'customer.subscription.created', subs.sub_p, now));
    assert.equal((await row(T2)).plan_id, 'premium');
    const sRes = await fetch(base + '/api/stripe/status', { headers: authz(T2) }); const sj = await sRes.json();
    assert.equal(sj.plan, 'premium'); assert.equal(sj.source, 'stripe');
  });
  await t.test('checkout Premium usa el precio Premium', async () => {
    calls.length = 0;
    const U4 = '77777777-7777-7777-7777-777777777777'; await pool.query(`INSERT INTO usuarios VALUES('${U4}','p@x.co')`);
    const r2 = await post('/api/stripe/checkout', '{"tier":"premium","interval":"monthly"}', authz(U4));
    assert.equal(r2.status, 200); assert.match(calls.find(c => c.url.endsWith('/checkout/sessions')).body, /pp_m/);
    assert.equal((await post('/api/stripe/checkout', '{"tier":"oro","interval":"monthly"}', authz(U4))).status, 400);
  });
  await t.test('cambio de plan Intermedio a Premium y de vuelta; cancelar y reanudar', async () => {
    let r = await post('/api/stripe/change-plan', '{"tier":"premium","interval":"yearly"}', authz(T));
    assert.equal(r.status, 200); assert.equal((await row(T)).plan_id, 'premium');
    assert.equal((await post('/api/stripe/change-plan', '{"tier":"premium","interval":"yearly"}', authz(T))).status, 409);
    r = await post('/api/stripe/change-plan', '{"tier":"intermedio","interval":"monthly"}', authz(T));
    assert.equal(r.status, 200); assert.equal((await row(T)).plan_id, 'pro');
    assert.equal((await post('/api/stripe/cancel', '{}', authz(T))).status, 200);
    let st = await (await fetch(base + '/api/stripe/status', { headers: authz(T) })).json();
    assert.equal(st.cancelAtPeriodEnd, true); assert.equal(st.plan, 'pro');
    assert.equal((await post('/api/stripe/resume', '{}', authz(T))).status, 200);
    st = await (await fetch(base + '/api/stripe/status', { headers: authz(T) })).json(); assert.equal(st.cancelAtPeriodEnd, false);
    assert.equal((await post('/api/stripe/change-plan', '{"tier":"premium","interval":"monthly"}')).status, 401); // sin sesión
    assert.equal((await post('/api/stripe/change-plan', '{"tier":"premium","interval":"monthly"}', authz(U1))).status, 404); // sin suscripción Stripe activa
  });
  await t.test('panel admin: solo administradores', async () => {
    assert.equal((await fetch(base + '/api/stripe/admin/overview', { headers: authz(U1) })).status, 403);
    const r = await fetch(base + '/api/stripe/admin/overview', { headers: authz(U3) }); assert.equal(r.status, 200);
    const j = await r.json(); assert.ok(Array.isArray(j.activePlans) && j.trials);
  });
  await t.test('mes gratis: Premium al registrarse, vuelve a Básico al vencer sin borrar datos', async () => {
    const createAuth = require('../auth'), createSubs = require('../subscriptions');
    await pool.query("CREATE TABLE IF NOT EXISTS ejemplares(id serial PRIMARY KEY, usuario_id uuid, nombre text)");
    await pool.query("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS nombre text, ADD COLUMN IF NOT EXISTS password_hash text, ADD COLUMN IF NOT EXISTS rol text DEFAULT 'usuario'");
    await pool.query("ALTER TABLE usuarios ALTER COLUMN id SET DEFAULT gen_random_uuid()");
    await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS usuarios_correo_u ON usuarios(correo)");
    const auth = createAuth(pool), subsApi = createSubs(pool);
    const srv2 = http.createServer((q, r) => auth(q, r)); await new Promise(r => srv2.listen(0, r));
    const b2 = 'http://127.0.0.1:' + srv2.address().port;
    const rr = await fetch(b2 + '/api/auth/register', { method: 'POST', body: JSON.stringify({ nombre: 'Nuevo', correo: 'nuevo@x.co', password: 'una-clave-muy-larga-1' }) });
    assert.equal(rr.status, 201); const uid = (await rr.json()).usuario.id;
    let r = await row(uid); assert.equal(r.plan_id, 'premium');
    const days = (new Date(r.ends_at) - Date.now()) / 86400000; assert.ok(days > 27 && days < 32);
    assert.equal((await subsApi.membership(uid)).plan_id, 'premium');
    await pool.query('INSERT INTO ejemplares(usuario_id,nombre) VALUES($1,$2)', [uid, 'Gallo 1']);
    await pool.query("UPDATE cryapp_user_subscriptions SET ends_at=now()-interval '1 second' WHERE user_id=$1", [uid]);
    assert.equal(await subsApi.membership(uid), null); // vuelve a Básico automáticamente
    assert.equal((await pool.query('SELECT count(*)::int n FROM ejemplares WHERE usuario_id=$1', [uid])).rows[0].n, 1); // datos intactos
    assert.equal((await pool.query('SELECT count(*)::int n FROM cryapp_stripe_subscriptions WHERE user_id=$1', [uid])).rows[0].n, 0); // sin cobros
    // el mes gratis se reemplaza por un plan de pago sin bloqueo; un manual vigente no
    await pool.query("UPDATE cryapp_user_subscriptions SET ends_at=now()+interval '10 days' WHERE user_id=$1", [uid]);
    const cr = await post('/api/stripe/checkout', '{"tier":"intermedio","interval":"monthly"}', authz(uid));
    assert.equal(cr.status, 200);
    const cid = (await pool.query('SELECT stripe_customer_id id FROM cryapp_stripe_customers WHERE user_id=$1', [uid])).rows[0].id;
    subs.sub_t = sub('sub_t', uid, 'active', now + 30 * 86400, { customer: cid, items: { data: [{ id: 'si_t', price: { id: 'pi_m' } }] } });
    await hook(evt('evt_t', 'customer.subscription.created', subs.sub_t, now));
    r = await row(uid); assert.equal(r.plan_id, 'pro'); assert.equal(r.stripe_subscription_id, 'sub_t');
    srv2.close(); srv2.closeAllConnections?.();
  });
  server.close(); server.closeAllConnections?.(); await pool.end();
});
