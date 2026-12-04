'use strict';

const {generateKeyPairSync,createPrivateKey}=require('node:crypto');
const jwt=require('jsonwebtoken');

function endpointUrl(value){
 if(typeof value!=='string'||value.length>2048)return null;
 try{
  const url=new URL(value);
  const allowed=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'];
  if(url.protocol!=='https:'||url.port||url.username||url.password||url.hash||url.pathname==='/'||
     (!allowed.includes(url.hostname)&&!url.hostname.endsWith('.web.push.apple.com')))return null;
  return url;
 }catch{return null}
}

module.exports=function createPush(pool){
 let initialization,keyPromise;
 const init=()=>initialization||=(async()=>{
  await pool.query('CREATE TABLE IF NOT EXISTS cryapp_push_key (id integer PRIMARY KEY CHECK (id=1), private_jwk jsonb NOT NULL)');
  await pool.query('CREATE TABLE IF NOT EXISTS cryapp_push_devices (endpoint text PRIMARY KEY, user_id uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), last_test_at timestamptz)');
  await pool.query('CREATE INDEX IF NOT EXISTS cryapp_push_devices_user ON cryapp_push_devices(user_id)');
 })().catch(error=>{initialization=null;throw error});
 const key=()=>keyPromise||=(async()=>{
  await init();
  let result=await pool.query('SELECT private_jwk FROM cryapp_push_key WHERE id=1');
  if(!result.rowCount){
   const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
   const jwk=pair.privateKey.export({format:'jwk'});
   await pool.query('INSERT INTO cryapp_push_key(id,private_jwk) VALUES(1,$1) ON CONFLICT(id) DO NOTHING',[JSON.stringify(jwk)]);
   result=await pool.query('SELECT private_jwk FROM cryapp_push_key WHERE id=1');
  }
  const jwk=result.rows[0].private_jwk;
  const publicKey=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]).toString('base64url');
  return {publicKey,privateKey:createPrivateKey({key:jwk,format:'jwk'})};
 })().catch(error=>{keyPromise=null;throw error});

 async function sendOne(endpoint,userId){
  const url=endpointUrl(endpoint);
  if(!url)return false;
  const pair=await key();
  const token=jwt.sign({aud:url.origin,sub:'https://cryapp-web-production.up.railway.app/',exp:Math.floor(Date.now()/1000)+3600},pair.privateKey,{algorithm:'ES256',noTimestamp:true});
  const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),headers:{
   Authorization:'vapid t='+token+', k='+pair.publicKey,TTL:'120',Urgency:'normal','Content-Length':'0'
  }});
  await response.body?.cancel().catch(()=>{});
  if([404,410].includes(response.status))await pool.query('DELETE FROM cryapp_push_devices WHERE endpoint=$1 AND user_id=$2',[endpoint,userId]);
  return response.ok;
 }

 return {
  async route(req,res,uid,body,send){
   if(req.method==='GET')return send(res,200,{ok:true,publicKey:(await key()).publicKey});
   if(!['PUT','DELETE','POST'].includes(req.method))return send(res,405,{error:'Método no permitido'});
   const data=await body(req);
   const endpoint=endpointUrl(data.endpoint)?.href;
   if(!endpoint)return send(res,400,{error:'Este proveedor de notificaciones no es compatible.'});
   await init();
   if(req.method==='PUT'){
    await pool.query(`INSERT INTO cryapp_push_devices(endpoint,user_id) VALUES($1,$2)
      ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,updated_at=now()`,[endpoint,uid]);
   }else if(req.method==='DELETE'){
    await pool.query('DELETE FROM cryapp_push_devices WHERE endpoint=$1 AND user_id=$2',[endpoint,uid]);
   }else{
    const own=await pool.query(`UPDATE cryapp_push_devices SET last_test_at=now() WHERE endpoint=$1 AND user_id=$2
     AND (last_test_at IS NULL OR last_test_at<now()-interval '30 seconds') RETURNING endpoint`,[endpoint,uid]);
    if(!own.rowCount)return send(res,429,{error:'Activa este dispositivo o espera 30 segundos entre pruebas.'});
    const delivered=await sendOne(endpoint,uid).catch(()=>false);
    if(!delivered)return send(res,502,{error:'El navegador no aceptó el aviso. Desactiva y vuelve a activar las notificaciones.'});
   }
   return send(res,200,{ok:true});
  },
  async notify(uid){
   await init();
   const result=await pool.query(`SELECT d.endpoint FROM cryapp_push_devices d JOIN usuarios u ON u.id=d.user_id
      WHERE d.user_id=$1 AND u.activo IS TRUE ORDER BY d.updated_at DESC LIMIT 12`,[uid]);
   await Promise.allSettled(result.rows.map(row=>sendOne(row.endpoint,uid)));
  }
 };
};
