'use strict';
// Crea (idempotente) productos y precios de Intermedio/Premium en Stripe MODO TEST y archiva los precios 4.99/49.99.
// Archivar un precio no afecta a las suscripciones que ya lo usan. Uso: railway-env node scripts/stripe-setup-prices.js
const key = process.env.STRIPE_SECRET_KEY;
if (!key || !key.startsWith('sk_test_')) { console.log('FAIL se requiere STRIPE_SECRET_KEY sk_test_'); process.exit(1); }
const call = async (m, p, f) => { const r = await fetch('https://api.stripe.com' + p, { method: m, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/x-www-form-urlencoded' }, body: f ? new URLSearchParams(f).toString() : undefined }); const j = await r.json(); if (!r.ok) throw Error(p + ' ' + r.status + ' ' + j.error?.type); return j; };
const TIERS = { intermedio: { name: 'CryApp Intermedio', monthly: 1599, yearly: 15990 }, premium: { name: 'CryApp Premium', monthly: 2599, yearly: 25990 } };
(async () => {
  const out = {};
  for (const [tier, t] of Object.entries(TIERS)) {
    let product;
    const found = await call('GET', '/v1/products/search?query=' + encodeURIComponent(`metadata['cryapp_tier']:'${tier}' AND active:'true'`));
    product = found.data[0] || await call('POST', '/v1/products', { name: t.name, 'metadata[cryapp_tier]': tier });
    for (const iv of ['monthly', 'yearly']) {
      const lookup = `cryapp_${tier}_${iv}`;
      const ex = (await call('GET', '/v1/prices?active=true&limit=100&lookup_keys[]=' + lookup)).data[0];
      const price = ex || await call('POST', '/v1/prices', { product: product.id, currency: 'usd', unit_amount: String(t[iv]), 'recurring[interval]': iv === 'monthly' ? 'month' : 'year', lookup_key: lookup, 'metadata[cryapp_tier]': tier });
      if (price.unit_amount !== t[iv] || price.currency !== 'usd' || price.livemode) throw Error('precio inesperado ' + lookup);
      out[`STRIPE_PRICE_${tier.toUpperCase()}_${iv.toUpperCase()}`] = price.id;
      console.log((ex ? 'existente ' : 'creado    ') + lookup + ' ' + price.id + ' usd ' + t[iv] / 100);
    }
  }
  for (const name of ['STRIPE_PRICE_MONTHLY', 'STRIPE_PRICE_YEARLY']) {
    const id = process.env[name]; if (!id) continue;
    const cur = await call('GET', '/v1/prices/' + encodeURIComponent(id));
    const prod = await call('GET', '/v1/products/' + cur.product);
    if (prod.default_price === id) await call('POST', '/v1/products/' + cur.product, { default_price: '' }); // Stripe no archiva el precio por defecto
    const p = await call('POST', '/v1/prices/' + encodeURIComponent(id), { active: 'false' });
    console.log('archivado ' + name + ' ' + id + ' ' + p.unit_amount / 100 + ' active=' + p.active);
  }
  console.log(JSON.stringify(out));
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
