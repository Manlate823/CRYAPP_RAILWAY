'use strict';
// Valida clave de prueba y precios (4.99 mensual / 49.99 anual) sin imprimir secretos.
// Uso: railway-env node scripts/stripe-validate.js
const key = process.env.STRIPE_SECRET_KEY;
const want = [['STRIPE_PRICE_INTERMEDIO_MONTHLY', 1599, 'month'], ['STRIPE_PRICE_INTERMEDIO_YEARLY', 15990, 'year'], ['STRIPE_PRICE_PREMIUM_MONTHLY', 2599, 'month'], ['STRIPE_PRICE_PREMIUM_YEARLY', 25990, 'year']];
const get = async p => { const r = await fetch('https://api.stripe.com' + p, { headers: { Authorization: 'Bearer ' + key } }); return [r.status, await r.json()]; };
(async () => {
  let bad = false; const out = s => console.log(s);
  if (!key) { out('FAIL STRIPE_SECRET_KEY ausente'); process.exit(1); }
  out(key.startsWith('sk_test_') ? 'OK clave en modo test' : 'FAIL la clave no es sk_test_'); bad ||= !key.startsWith('sk_test_');
  const [st, acc] = await get('/v1/balance'); out((st === 200 && acc.livemode === false ? 'OK' : 'FAIL') + ' balance livemode=' + acc.livemode); bad ||= !(st === 200 && acc.livemode === false);
  for (const [name, amount, interval] of want) {
    const id = process.env[name]; if (!id) { out('FAIL ' + name + ' ausente'); bad = true; continue; }
    const [s, p] = await get('/v1/prices/' + encodeURIComponent(id));
    const ok = s === 200 && p.active && p.currency === 'usd' && p.unit_amount === amount && p.recurring?.interval === interval && !p.livemode;
    out((ok ? 'OK ' : 'FAIL ') + name + ' ' + (s === 200 ? `${p.currency} ${p.unit_amount / 100}/${p.recurring?.interval} active=${p.active}` : 'HTTP ' + s)); bad ||= !ok;
  }
  for (const [name, amount] of [['STRIPE_PRICE_MONTHLY', 499], ['STRIPE_PRICE_YEARLY', 4999]]) { const id = process.env[name]; if (!id) continue; const [s2, p] = await get('/v1/prices/' + encodeURIComponent(id)); out((s2 === 200 && !p.active ? 'OK ' : 'FAIL ') + name + ' (anterior ' + amount / 100 + ') archivado=' + (s2 === 200 && !p.active)); bad ||= !(s2 === 200 && !p.active); }
  const wh = process.env.STRIPE_WEBHOOK_SECRET ? 'configurado' : 'ausente'; out('STRIPE_WEBHOOK_SECRET ' + wh);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
