const createModules = require('./modules');
const createEjemplares = require('./ejemplares');
const photoStorage = require('./photoStorage');
const createAuth = require('./auth');
const createSubscriptions = require('./subscriptions');
const createStripe = require('./stripe');
const createAi = require('./ai');
const http = require('node:http');
const fs = require('node:fs');
const pathModule = require('node:path');
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: 5,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000
});

const auth = createAuth(pool);
const ejemplares = createEjemplares(pool);
const modules = createModules(pool);
const subscriptions = createSubscriptions(pool);
const stripe = createStripe(pool, subscriptions.identify);
const ai = createAi({pool});

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/stripe/')) return stripe.handler(req,res);
  if (path.startsWith('/api/subscriptions/')) return subscriptions.handler(req,res);
  // Access is checked on the server for every authenticated module request.
  if (path.startsWith('/api/modules/') || (path === '/api/ai/ask' || path === '/api/ai/photo-focus') || path === '/api/ejemplares' || path.startsWith('/api/ejemplares/')) {
    let uid;
    try { uid = await subscriptions.identify(req); }
    catch { res.writeHead(401); return res.end(JSON.stringify({error:'Sesión inválida o cuenta desactivada'})); }
    const moduleName = path.startsWith('/api/modules/') ? path.split('/').filter(Boolean)[2] : '';
    req.userId = uid;
    // CryAI exige Premium, igual que la ruta 'ai' del frontend.
    const requiredPlan = (path === '/api/ai/ask' || path === '/api/ai/photo-focus') ? 'premium' : moduleName === 'stats' ? 'premium' : path.startsWith('/api/modules/') && !['presence','market_notices','dashboard_notes'].includes(moduleName) ? 'pro' : 'free';
    if (requiredPlan !== 'free') {
      try {
        const sub = await subscriptions.membership(uid);
        const plan = sub?.plan_id || 'free';
        const allowed = plan === 'premium' || (requiredPlan === 'pro' && plan === 'pro');
        if (!allowed) {
          res.writeHead(403);
          return res.end(JSON.stringify({error:requiredPlan === 'premium' ? 'Disponible solo en Premium' : 'Necesitas Intermedio o Premium',code:'PLAN_REQUIRED',requiredPlan}));
        }
      } catch (e) {
        console.error('Error verificando permisos:', e.message);
        res.writeHead(503);
        return res.end(JSON.stringify({error:'No se pudieron verificar los permisos'}));
      }
    }
  }
  if (path.startsWith('/api/auth/')) {
    const handled = await auth(req, res);
    if (handled === false) {
      res.writeHead(404);
      res.end(JSON.stringify({error: 'Ruta no encontrada'}));
    }
    return;
  }



    // Fotos de ejemplares almacenadas en Railway Object Storage (con compatibilidad local).
  if (req.method === 'GET' && /^\/api\/fotos\/(?:fijo\.png|[0-9a-f-]{36}\.(?:jpg|png|webp))$/.test(path)) {
    const filename=path.slice('/api/fotos/'.length);
    try {
      const photo=await photoStorage.readPhoto(filename);
      if (!photo) {res.writeHead(404);return res.end(JSON.stringify({error:'Foto no encontrada'}));}
      const type=photo.contentType|| (filename.endsWith('.png')?'image/png':filename.endsWith('.webp')?'image/webp':'image/jpeg');
      res.writeHead(200,{'Content-Type':type,'Content-Length':photo.body.length,'Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});
      return res.end(photo.body);
    } catch(error) {
      console.error('No se pudo leer una foto:',error.message);
      res.writeHead(503);return res.end(JSON.stringify({error:'Foto temporalmente no disponible'}));
    }
  }

  if ((path === '/api/ai/ask' || path === '/api/ai/photo-focus')) return await ai.handler(req, res);

  if (path.startsWith('/api/modules/')) return await modules(req,res);

  if (path === '/api/ejemplares' || path.startsWith('/api/ejemplares/')) {
    return await ejemplares(req, res);
  }

  if (req.url === '/health') {
    res.writeHead(200);
    return res.end(JSON.stringify({
      status: 'ok',
      app: 'CryApp API',
      version: '2.8.1'
    }));
  }

  if (req.url === '/health/storage') {
    const root = process.env.CRYAPP_UPLOAD_DIR || '/data/cryapp-uploads';
    try {
      await fs.promises.access(root, fs.constants.R_OK | fs.constants.W_OK);
      res.writeHead(200);
      return res.end(JSON.stringify({status:'ok',storage:'writable'}));
    } catch (error) {
      res.writeHead(503);
      return res.end(JSON.stringify({status:'error',storage:'unavailable',code:error.code || 'UNKNOWN'}));
    }
  }

  if (req.url === '/health/db') {
    try {
      await pool.query('SELECT 1');
      res.writeHead(200);
      return res.end(JSON.stringify({
        status: 'ok',
        database: 'connected'
      }));
    } catch (error) {
      console.error('Error de base de datos:', error.message);
      res.writeHead(503);
      return res.end(JSON.stringify({
        status: 'error',
        database: 'unavailable'
      }));
    }
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Ruta no encontrada' }));
});

async function startServer() {
  try {
    await pool.query(`ALTER TABLE ejemplares
      ADD COLUMN IF NOT EXISTS color_placa TEXT,
      ADD COLUMN IF NOT EXISTS criadero TEXT,
      ADD COLUMN IF NOT EXISTS tipo_cresta TEXT,
      ADD COLUMN IF NOT EXISTS color_patas TEXT`);
    await stripe.init().catch(e => console.error('Esquema Stripe pendiente (se reintenta bajo demanda):', e.message));
    server.listen(process.env.PORT || 3000, '0.0.0.0', () => {
      console.log('CryApp API iniciada');
    });
  } catch (error) {
    console.error('No se pudo preparar el esquema de ejemplares:', error.message);
    process.exitCode = 1;
    server.close();
    await pool.end().catch(() => {});
  }
}
startServer();
