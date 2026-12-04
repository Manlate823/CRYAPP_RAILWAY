'use strict';
const jwt=require('jsonwebtoken');
const createPush=require('./push');
const {randomUUID}=require('crypto');
const UUID=/^[0-9a-f-]{36}$/i;
const activeUser="u.activo IS TRUE AND lower(trim(coalesce(u.nombre,''))) <> 'cuenta eliminada' AND lower(coalesce(u.correo,'')) NOT LIKE 'deleted+%' AND lower(coalesce(u.correo,'')) NOT LIKE '%@deleted.invalid'";
const CHAT_ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CHAT_MEDIA_MAX=750000;
function chatMedia(attachment){
 if(!attachment||typeof attachment.base64!=='string'||attachment.base64.length>1000000||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(attachment.base64))return null;
 const mime=attachment.mimeType;
 const bytes=Buffer.from(attachment.base64,'base64');
 if(!bytes.length||bytes.length>CHAT_MEDIA_MAX)return null;
 const starts=value=>bytes.subarray(0,value.length).equals(value);
 const ascii=(a,b)=>bytes.toString('ascii',a,b);
 switch(mime){
  case 'image/jpeg':if(!starts(Buffer.from([0xff,0xd8,0xff])))return null;break;
  case 'image/png':if(!starts(Buffer.from([137,80,78,71,13,10,26,10])))return null;break;
  case 'image/webp':if(ascii(0,4)!=='RIFF'||ascii(8,12)!=='WEBP')return null;break;
  case 'audio/webm':if(!starts(Buffer.from([0x1a,0x45,0xdf,0xa3])))return null;break;
  case 'audio/ogg':if(ascii(0,4)!=='OggS')return null;break;
  case 'audio/mp4':if(ascii(4,8)!=='ftyp')return null;break;
  default:return null;
 }
 return {mime,bytes};
}
module.exports=function(pool){
 const push=createPush(pool);
 let initialized;
 const init=()=>initialized ||= (async()=>{
  await pool.query(`CREATE TABLE IF NOT EXISTS cryapp_module_records (id uuid PRIMARY KEY, owner_id uuid NOT NULL, module text NOT NULL, payload jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS cryapp_chat_media (
   message_id uuid PRIMARY KEY REFERENCES cryapp_module_records(id) ON DELETE CASCADE,
   mime text NOT NULL, data bytea NOT NULL CHECK(octet_length(data)<=750000)
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS cryapp_market_follow (
   user_id uuid NOT NULL, listing_id uuid NOT NULL, title text NOT NULL, followed_at timestamptz NOT NULL DEFAULT now(),
   PRIMARY KEY(user_id,listing_id)
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS cryapp_market_follow_listing ON cryapp_market_follow(listing_id)');
  await pool.query(`CREATE TABLE IF NOT EXISTS cryapp_market_changes (
   id uuid PRIMARY KEY, listing_id uuid NOT NULL, title text NOT NULL,
   before_data jsonb NOT NULL, after_data jsonb NOT NULL, changed_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS cryapp_market_changes_listing ON cryapp_market_changes(listing_id,changed_at DESC)');
  await pool.query(`CREATE INDEX IF NOT EXISTS cryapp_module_records_lookup ON cryapp_module_records(module,created_at DESC)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS cryapp_message_reads (
   reader_id uuid NOT NULL, peer_id uuid NOT NULL, last_at timestamptz NOT NULL, last_id uuid NOT NULL,
   PRIMARY KEY(reader_id,peer_id)
  )`);
  await pool.query(`CREATE INDEX IF NOT EXISTS cryapp_messages_recipient_date ON cryapp_module_records ((payload->>'recipientId'),created_at DESC) WHERE module='messages'`);
  await pool.query(`CREATE TABLE IF NOT EXISTS cryapp_presence (user_id uuid PRIMARY KEY, last_seen timestamptz NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS cryapp_breeding_crosses (id uuid PRIMARY KEY, owner_id uuid NOT NULL, numero_cruce text NOT NULL, padre_id uuid NOT NULL, madre_id uuid NOT NULL, fecha_cruce date NOT NULL, huevos integer NOT NULL DEFAULT 0 CHECK (huevos >= 0), fertiles integer NOT NULL DEFAULT 0 CHECK (fertiles >= 0), nacidos integer NOT NULL DEFAULT 0 CHECK (nacidos >= 0), fecha_registro timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_id, numero_cruce))`);
  await pool.query('ALTER TABLE cryapp_breeding_crosses ADD COLUMN IF NOT EXISTS fecha_incubacion date');
  await pool.query(`CREATE INDEX IF NOT EXISTS cryapp_breeding_crosses_owner_date ON cryapp_breeding_crosses(owner_id, fecha_cruce DESC)`);
  await pool.query(`ALTER TABLE ejemplares ADD COLUMN IF NOT EXISTS numero_cruce text`);
 })().catch(e=>{initialized=null;throw e});
 const send=(r,c,o)=>{r.writeHead(c,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Vary':'Authorization'});r.end(JSON.stringify(o))};
 const body=async (req,limit=200000)=>{let a=[],n=0;for await(const b of req){n+=b.length;if(n>limit)throw Object.assign(Error('Solicitud demasiado grande'),{status:413});a.push(b)}return JSON.parse(Buffer.concat(a).toString()||'{}')};
 return async(req,res)=>{try{
  const m=/^Bearer\s+(.+)$/i.exec(req.headers.authorization||'');if(!m||!process.env.JWT_SECRET)return send(res,401,{error:'Sesión requerida'});
  let user;try{user=jwt.verify(m[1],process.env.JWT_SECRET,{algorithms:['HS256']})}catch{return send(res,401,{error:'Sesión inválida'})}
  const uid=String(user.sub||'').toLowerCase();if(!UUID.test(uid)||String(req.userId||'').toLowerCase()!==uid)return send(res,401,{error:'Usuario inválido'});
  await init();const parts=new URL(req.url,'http://localhost').pathname.split('/').filter(Boolean);const mod=parts[2],id=parts[3];
  if(mod==='chick_marks'&&['GET','PUT'].includes(req.method)){
   if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id||''))return send(res,400,{error:'Identificador de ejemplar inválido'});
   const birdId=id.toLowerCase();
   const owned=await pool.query('SELECT id FROM ejemplares WHERE id=$1 AND usuario_id=$2',[birdId,uid]);
   if(!owned.rowCount)return send(res,404,{error:'Ejemplar no encontrado'});
   const lookup=`SELECT id,payload FROM cryapp_module_records WHERE module='chick_marks' AND owner_id=$1 AND payload->>'birdId'=$2 AND payload->>'recordType'='mark' ORDER BY created_at DESC,id DESC LIMIT 1`;
   if(req.method==='GET'){
    const result=await pool.query(lookup,[uid,birdId]);
    return send(res,200,{ok:true,item:result.rows[0]?.payload||null});
   }
   const {item}=await body(req);
   const fields=['chickPlate','fatherPlate','motherPlate','line','markShape','markColor'];
   const locations=['Pata derecha adentro','Pata derecha afuera','Pata izquierda adentro','Pata izquierda afuera','Nariz derecha','Nariz izquierda'];
   if(!item||!fields.every(key=>typeof item[key]==='string'&&item[key].length<=120)||!Array.isArray(item.locations)||!item.locations.length||item.locations.length>locations.length||!item.locations.every(location=>locations.includes(location))){
    return send(res,400,{error:'Datos de marcación inválidos'});
   }
   const payload=Object.fromEntries(fields.map(key=>[key,item[key].trim()]));
   payload.recordType='mark';
   payload.birdId=birdId;
   payload.locations=[...new Set(item.locations)];
   payload.location=payload.locations[0];
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[uid,birdId]);
    const existing=(await client.query(lookup,[uid,birdId])).rows[0];
    if(existing){
     await client.query("UPDATE cryapp_module_records SET payload=$1 WHERE id=$2 AND owner_id=$3 AND module='chick_marks'",[JSON.stringify(payload),existing.id,uid]);
    }else{
     await client.query("INSERT INTO cryapp_module_records(id,owner_id,module,payload) VALUES($1,$2,'chick_marks',$3)",[randomUUID(),uid,JSON.stringify(payload)]);
    }
    await client.query('COMMIT');
    return send(res,200,{ok:true,item:payload});
   }catch(error){
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
   }finally{client.release()}
  }
  if(mod==='crosses'&&req.method==='GET'){
   const r=await pool.query(`SELECT c.id,c.numero_cruce,c.padre_id,c.madre_id,c.fecha_cruce,c.fecha_incubacion,c.huevos,c.fertiles,c.nacidos,c.fecha_registro,p.nombre AS padre_nombre,p.codigo AS padre_codigo,m.nombre AS madre_nombre,m.codigo AS madre_codigo FROM cryapp_breeding_crosses c JOIN ejemplares p ON p.id=c.padre_id AND p.usuario_id=c.owner_id JOIN ejemplares m ON m.id=c.madre_id AND m.usuario_id=c.owner_id WHERE c.owner_id=$1 ORDER BY c.fecha_cruce DESC,c.fecha_registro DESC`,[uid]);
   return send(res,200,{ok:true,items:r.rows.map(x=>({crossId:x.id,crossNumber:x.numero_cruce,fatherId:x.padre_id,motherId:x.madre_id,fatherName:x.padre_nombre||x.padre_codigo||'Gallo',motherName:x.madre_nombre||x.madre_codigo||'Gallina',crossDate:x.fecha_cruce,incubationDate:x.fecha_incubacion,eggs:x.huevos,fertile:x.fertiles,born:x.nacidos,createdAt:x.fecha_registro}))});
  }
  if(mod==='crosses'&&req.method==='PATCH'){
   if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id||''))return send(res,400,{error:'Cruce inválido'});
   const {incubationDate}=await body(req);
   if(incubationDate!==null&&(typeof incubationDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(incubationDate)||!Number.isFinite(Date.parse(incubationDate+'T00:00:00Z'))||new Date(incubationDate+'T00:00:00Z').toISOString().slice(0,10)!==incubationDate||incubationDate.startsWith('0000-'))){
    return send(res,400,{error:'Fecha de incubación inválida'});
   }
   const saved=await pool.query(`UPDATE cryapp_breeding_crosses SET fecha_incubacion=$1::date
    WHERE id=$2 AND owner_id=$3 AND ($1::date IS NULL OR $1::date>=fecha_cruce)
    RETURNING fecha_incubacion`,[incubationDate,id,uid]);
   if(!saved.rowCount)return send(res,404,{error:'Cruce no disponible o fecha anterior al cruce'});
   return send(res,200,{ok:true,incubationDate:saved.rows[0].fecha_incubacion});
  }
  if(mod==='crosses'&&req.method==='POST'){
   const b=await body(req),item=b.item||{};const fatherId=String(item.fatherId||''),motherId=String(item.motherId||''),crossDate=String(item.crossDate||'');
   if(!UUID.test(fatherId)||!UUID.test(motherId)||fatherId===motherId)return send(res,400,{error:'Selecciona un gallo y una gallina distintos'});
   if(!/^\d{4}-\d{2}-\d{2}$/.test(crossDate)||Number.isNaN(Date.parse(crossDate+'T00:00:00Z'))||new Date(crossDate+'T00:00:00Z').toISOString().slice(0,10)!==crossDate)return send(res,400,{error:'Fecha de cruce inválida'});
   const numeric=(v,label)=>{const n=v===''||v===undefined||v===null?0:Number(v);if(!Number.isInteger(n)||n<0)return {error:`${label} debe ser un número entero igual o mayor que cero`};return {value:n}};
   const eggs=numeric(item.eggs,'Huevos'),fertile=numeric(item.fertile,'Fértiles'),born=numeric(item.born,'Nacidos');if(eggs.error)return send(res,400,{error:eggs.error});if(fertile.error)return send(res,400,{error:fertile.error});if(born.error)return send(res,400,{error:born.error});
   if(fertile.value>eggs.value||born.value>fertile.value)return send(res,400,{error:'Los fértiles no pueden superar los huevos y los nacidos no pueden superar los fértiles'});
   const parents=await pool.query(`SELECT id,lower(sexo) AS sexo FROM ejemplares WHERE usuario_id=$1 AND id=ANY($2::uuid[])`,[uid,[fatherId,motherId]]);
   const byId=new Map(parents.rows.map(x=>[String(x.id),x.sexo]));if(byId.get(fatherId)!=='macho'||byId.get(motherId)!=='hembra')return send(res,400,{error:'Los ejemplares seleccionados deben ser un gallo y una gallina disponibles de tu criadero'});
   const client=await pool.connect();let crossNumber;
   try{await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[uid]);const seq=await client.query("SELECT COALESCE(MAX(NULLIF(substring(numero_cruce from 4), '')::integer),0)+1 AS siguiente FROM cryapp_breeding_crosses WHERE owner_id=$1",[uid]);crossNumber='CR-'+String(seq.rows[0].siguiente).padStart(5,'0');const saved=await client.query(`INSERT INTO cryapp_breeding_crosses(id,owner_id,numero_cruce,padre_id,madre_id,fecha_cruce,huevos,fertiles,nacidos) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,numero_cruce`,[randomUUID(),uid,crossNumber,fatherId,motherId,crossDate,eggs.value,fertile.value,born.value]);await client.query('COMMIT');crossNumber=saved.rows[0].numero_cruce;return send(res,201,{ok:true,crossId:saved.rows[0].id,crossNumber});}catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{client.release()}
  }
  if(mod==='stats'&&req.method==='GET'){
   const r=await pool.query("SELECT payload->>'result' AS result FROM cryapp_module_records WHERE module='events' AND owner_id=$1",[uid]);const results=r.rows.map(x=>x.result||'');const wins=results.filter(x=>/victoria/i.test(x)).length,losses=results.filter(x=>/derrota/i.test(x)).length,draws=results.filter(x=>/empate/i.test(x)).length;
   return send(res,200,{ok:true,wins,losses,draws,total:results.length,effectiveness:results.length?Math.round(wins/results.length*100):0});
  }
  if(mod==='presence'&&req.method==='POST'){await pool.query('INSERT INTO cryapp_presence(user_id,last_seen) VALUES($1,now()) ON CONFLICT(user_id) DO UPDATE SET last_seen=now()',[uid]);return send(res,200,{ok:true});}
  if(mod==='market_follow'&&req.method==='GET'&&!id){
   const result=await pool.query(`SELECT f.listing_id,f.title,f.followed_at,r.owner_id,r.payload,r.created_at,e.foto AS bird_photo_url
    FROM cryapp_market_follow f
    LEFT JOIN cryapp_module_records r ON r.id=f.listing_id AND r.module='market'
    LEFT JOIN ejemplares e ON e.id::text=r.payload->>'birdId' AND e.usuario_id=r.owner_id
    WHERE f.user_id=$1 ORDER BY f.followed_at DESC`,[uid]);
   return send(res,200,{ok:true,items:result.rows.map(row=>({
    title:row.title,...row.payload,listingId:row.listing_id,userId:row.owner_id,createdAt:row.created_at,
    birdPhotoUrl:row.bird_photo_url||'',status:row.owner_id?(row.payload?.status||'ACTIVE'):'REMOVED',following:true
   }))});
  }
  if(mod==='market_follow'&&['PUT','DELETE'].includes(req.method)){
   if(!CHAT_ID.test(id||''))return send(res,400,{error:'Publicación inválida'});
   if(req.method==='DELETE'){
    await pool.query('DELETE FROM cryapp_market_follow WHERE listing_id=$1 AND user_id=$2',[id,uid]);
   }else{
    const result=await pool.query(`INSERT INTO cryapp_market_follow(user_id,listing_id,title)
     SELECT $2,id,coalesce(nullif(payload->>'title',''),'Publicación') FROM cryapp_module_records
     WHERE id=$1 AND module='market' AND owner_id<>$2
     ON CONFLICT(user_id,listing_id) DO UPDATE SET title=excluded.title RETURNING listing_id`,[id,uid]);
    if(!result.rowCount)return send(res,404,{error:'Publicación no disponible para seguimiento'});
   }
   return send(res,200,{ok:true,following:req.method==='PUT'});
  }
  if(mod==='market_changes'&&req.method==='GET'&&!id){
   const result=await pool.query(`SELECT c.* FROM cryapp_market_follow f JOIN cryapp_market_changes c ON c.listing_id=f.listing_id
    WHERE f.user_id=$1 AND c.changed_at>=f.followed_at AND c.changed_at>=now()-interval '30 days'
    ORDER BY c.changed_at DESC,c.id DESC LIMIT 100`,[uid]);
   return send(res,200,{ok:true,items:result.rows.map(row=>({
    id:row.id,listingId:row.listing_id,title:row.title,before:row.before_data,after:row.after_data,createdAt:row.changed_at
   }))});
  }
  if(mod==='market_notices'&&req.method==='GET'){
   const result=await pool.query(`
    SELECT r.id,r.created_at,r.payload->>'title' AS title,u.nombre AS publisher
    FROM cryapp_module_records r JOIN usuarios u ON u.id=r.owner_id
    WHERE r.module='market' AND r.owner_id<>$1 AND ${activeUser}
      AND r.created_at >= $2::timestamptz AND r.created_at >= now()-interval '30 days'
      AND coalesce(upper(r.payload->>'status'),'ACTIVE')='ACTIVE'
      AND (nullif(r.payload->>'birdId','') IS NOT NULL OR upper(r.payload->>'type') IN ('VENTA','REPRODUCCION'))
    ORDER BY r.created_at DESC,r.id DESC LIMIT 100`,[uid,'2026-12-04T03:46:19.862Z']);
   return send(res,200,{ok:true,items:result.rows.map(row=>({listingId:row.id,title:row.title||'Ejemplar',publisher:row.publisher,createdAt:row.created_at}))});
  }
  if(mod==='dashboard_notes'){
   const categories=['General','Reproducción','Salud','Observación'];
   if(req.method==='GET'&&!id){
    const offsetText=new URL(req.url,'http://localhost').searchParams.get('offset')||'0';
    if(!/^\d{1,5}$/.test(offsetText))return send(res,400,{error:'Página inválida'});
    const result=await pool.query(`SELECT id,payload,created_at FROM cryapp_module_records
     WHERE module='dashboard_notes' AND owner_id=$1 ORDER BY created_at DESC,id DESC LIMIT 10 OFFSET $2`,[uid,Number(offsetText)]);
    return send(res,200,{ok:true,items:result.rows.slice(0,9).map(row=>({
     id:row.id,category:row.payload.category,text:row.payload.text,photos:row.payload.photos||[],createdAt:row.created_at
    })),more:result.rows.length>9});
   }
   if(req.method==='POST'&&!id){
    const data=await body(req,430000);
    const note=typeof data.text==='string'?data.text.trim():'';
    const photos=data.photos??[];
    if(!note||note.length>1500||!categories.includes(data.category)||!Array.isArray(photos)||photos.length>3||
     photos.some(photo=>photo?.base64?.length>140000||(typeof photo?.mimeType!=='string'||!photo.mimeType.startsWith('image/'))||!chatMedia(photo))){
     return send(res,400,{error:'Revisa la categoría, el texto y las fotos adjuntas.'});
    }
    const payload={category:data.category,text:note,photos:photos.map(photo=>({mimeType:photo.mimeType,base64:photo.base64}))};
    const noteId=randomUUID();
    await pool.query("INSERT INTO cryapp_module_records(id,owner_id,module,payload) VALUES($1,$2,'dashboard_notes',$3)",[noteId,uid,JSON.stringify(payload)]);
    return send(res,201,{ok:true,id:noteId});
   }
   if(req.method==='DELETE'&&CHAT_ID.test(id||'')){
    const result=await pool.query("DELETE FROM cryapp_module_records WHERE id=$1 AND owner_id=$2 AND module='dashboard_notes'",[id,uid]);
    return send(res,result.rowCount?200:404,result.rowCount?{ok:true}:{error:'Nota no encontrada'});
   }
   return send(res,405,{error:'Método no permitido'});
  }
  if(mod==='push'&&!id)return await push.route(req,res,uid,body,send);
  if(mod==='message_notices'&&req.method==='GET'){
   const result=await pool.query(`
    SELECT * FROM (
     SELECT DISTINCT ON (m.owner_id) m.id,m.owner_id,m.created_at,
      left(m.payload->>'text',150) AS preview,u.nombre AS sender
     FROM cryapp_module_records m JOIN usuarios u ON u.id=m.owner_id
     LEFT JOIN cryapp_message_reads seen ON seen.reader_id=$1::uuid AND seen.peer_id=m.owner_id
     WHERE m.module='messages' AND m.payload->>'recipientId'=$1::uuid::text
      AND m.owner_id<>$1::uuid AND ${activeUser} AND m.created_at >= $2::timestamptz
      AND (seen.last_at IS NULL OR (m.created_at,m.id)>(seen.last_at,seen.last_id))
     ORDER BY m.owner_id,m.created_at DESC,m.id DESC
    ) latest ORDER BY created_at DESC,id DESC LIMIT 50`,[uid,'2026-12-04T04:18:33.484Z']);
   return send(res,200,{ok:true,items:result.rows.map(row=>({
    messageId:row.id,peerId:row.owner_id,sender:row.sender,preview:row.preview,createdAt:row.created_at
   }))});
  }
  if(mod==='contacts'&&req.method==='GET'){
   const r=await pool.query(`
    SELECT u.id,u.nombre,u.correo,u.foto,u.criadero,
     (p.last_seen>now()-interval '45 seconds') AS online, conversation.last_at
    FROM usuarios u LEFT JOIN cryapp_presence p ON p.user_id=u.id
    LEFT JOIN LATERAL (
     SELECT max(m.created_at) AS last_at FROM cryapp_module_records m
     WHERE m.module='messages' AND (
      (m.owner_id=$1 AND m.payload->>'recipientId'=u.id::text) OR
      (m.owner_id=u.id AND m.payload->>'recipientId'=$1::text)
     )
    ) conversation ON true
    WHERE u.id<>$1 AND ${activeUser}
    ORDER BY conversation.last_at DESC NULLS LAST,u.nombre LIMIT 200`,[uid]);
   return send(res,200,{ok:true,items:r.rows.map(x=>({userId:x.id,name:x.nombre,email:x.correo,farmName:x.criadero||'',photoUrl:x.foto||'',online:x.online===true,lastAt:x.last_at,unread:0}))});
  }
  const canChatWith=async peer=>{
   const result=await pool.query(`SELECT 1 FROM usuarios u WHERE u.id=$1 AND ${activeUser}`,[peer]);
   return result.rowCount>0;
  };
  if(mod==='message_media'&&req.method==='GET'&&CHAT_ID.test(id||'')){
   const result=await pool.query(`SELECT a.mime,a.data FROM cryapp_chat_media a
    JOIN cryapp_module_records m ON m.id=a.message_id
    WHERE m.id=$1 AND m.module='messages'
      AND (m.owner_id=$2::uuid OR m.payload->>'recipientId'=$2::uuid::text)`,[id,uid]);
   const media=result.rows[0];
   if(!media)return send(res,404,{error:'Adjunto no disponible'});
   res.writeHead(200,{'Content-Type':media.mime,'Content-Length':media.data.length,'Cache-Control':'private, no-store',
    'Vary':'Authorization','X-Content-Type-Options':'nosniff','Content-Disposition':'attachment'});
   return res.end(media.data);
  }
  if(mod==='thread'&&req.method==='GET'&&UUID.test(id||'')){
   if(!await canChatWith(id))return send(res,404,{error:'Esta cuenta ya no está disponible para chatear'});
   const peerId=id.toLowerCase();
   if(peerId===uid)return send(res,400,{error:'Selecciona otra cuenta para chatear'});
   const result=await pool.query(`
    SELECT id,owner_id,payload->>'recipientId' AS recipient_id,payload->>'text' AS text,created_at,
      (SELECT a.mime FROM cryapp_chat_media a WHERE a.message_id=cryapp_module_records.id) AS attachment_mime
    FROM cryapp_module_records
    WHERE module='messages' AND (
     (owner_id=$1::uuid AND payload->>'recipientId'=$2::uuid::text) OR
     (owner_id=$2::uuid AND payload->>'recipientId'=$1::uuid::text)
    ) ORDER BY created_at DESC,id DESC LIMIT 500`,[uid,peerId]);
   const items=result.rows.reverse().filter(row=>(row.owner_id===uid&&row.recipient_id===peerId)||(row.owner_id===peerId&&row.recipient_id===uid))
    .map(row=>({messageId:row.id,senderId:row.owner_id,recipientId:row.recipient_id,text:row.text,attachmentType:row.attachment_mime?.startsWith('image/')?'image':row.attachment_mime?'audio':null,createdAt:row.created_at,status:'SENT'}));
   return send(res,200,{ok:true,viewerId:uid,peerId,items});
  }
  if(mod==='read'&&req.method==='POST'){
   const {messageId}=await body(req);
   if(!UUID.test(id||'')||!UUID.test(messageId||''))return send(res,400,{error:'Identificador de mensaje inválido'});
   await pool.query(`
    INSERT INTO cryapp_message_reads(reader_id,peer_id,last_at,last_id)
    SELECT $1::uuid,$2::uuid,created_at,id FROM cryapp_module_records
    WHERE id=$3::uuid AND owner_id=$2::uuid AND module='messages' AND payload->>'recipientId'=$1::uuid::text
    ON CONFLICT(reader_id,peer_id) DO UPDATE SET last_at=excluded.last_at,last_id=excluded.last_id
    WHERE (excluded.last_at,excluded.last_id)>(cryapp_message_reads.last_at,cryapp_message_reads.last_id)
   `,[uid,id,messageId]);
   return send(res,200,{ok:true});
  }
  const allowed=['events','market','messages'];if(!allowed.includes(mod))return send(res,404,{error:'Módulo no implementado'});
  if(req.method==='GET'&&!id){
   if(mod==='messages')return send(res,405,{error:'Selecciona una conversación para ver tus mensajes'});
   if(mod==='market'){
    const r=await pool.query("SELECT r.id,r.owner_id,r.payload,r.created_at,e.foto AS bird_photo_url FROM cryapp_module_records r LEFT JOIN ejemplares e ON e.id::text=r.payload->>'birdId' AND e.usuario_id=r.owner_id WHERE r.module=$1 ORDER BY r.created_at DESC LIMIT 500",['market']);
    return send(res,200,{ok:true,items:r.rows.map(x=>Object.assign({},x.payload,{listingId:x.id,userId:x.owner_id,createdAt:x.created_at,birdPhotoUrl:x.bird_photo_url||''}))});
   }
   const r=await pool.query('SELECT id,owner_id,payload,created_at FROM cryapp_module_records WHERE module=$1 AND ($1=$2 OR owner_id=$3) ORDER BY created_at DESC LIMIT 500',[mod,'market',uid]);return send(res,200,{ok:true,items:r.rows.map(x=>({...x.payload,[mod==='events'?'eventId':mod==='market'?'listingId':'messageId']:x.id,userId:x.owner_id,createdAt:x.created_at}))})
  }
  if(mod==='messages'&&req.method==='POST'&&!id){
   const input=await body(req,1010000);
   const recipientId=String(input.recipientId||'').toLowerCase();
   const message=typeof input.text==='string'?input.text.trim():'';
   if(!CHAT_ID.test(recipientId)||message.length>4000)return send(res,400,{error:'Destinatario o texto inválido'});
   const attachment=input.attachment?chatMedia(input.attachment):null;
   if(input.attachment&&!attachment)return send(res,400,{error:'Adjunto inválido o superior a 750 KB'});
   if(!message&&!attachment)return send(res,400,{error:'Escribe un mensaje o añade un adjunto'});
   if(!await canChatWith(recipientId))return send(res,404,{error:'Esta cuenta ya no está disponible para chatear'});
   const messageId=randomUUID(),payload=JSON.stringify({recipientId,text:message});
   if(attachment){
    await pool.query(`WITH message AS (
     INSERT INTO cryapp_module_records(id,owner_id,module,payload) VALUES($1,$2,'messages',$3) RETURNING id
    ) INSERT INTO cryapp_chat_media(message_id,mime,data) SELECT id,$4,$5 FROM message`,[messageId,uid,payload,attachment.mime,attachment.bytes]);
   }else{
    await pool.query("INSERT INTO cryapp_module_records(id,owner_id,module,payload) VALUES($1,$2,'messages',$3)",[messageId,uid,payload]);
   }
   if(recipientId!==uid)push.notify(recipientId).catch(()=>{});
   return send(res,201,{ok:true,id:messageId});
  }
  if(req.method==='POST'&&!id){
   const {item}=await body(req);
   if(!item||typeof item!=='object'||Array.isArray(item))return send(res,400,{error:'Datos inválidos'});
   const savedItem=mod==='market'?{...item,status:['ACTIVE','RESERVED','SOLD'].includes(String(item.status||'').toUpperCase())?String(item.status).toUpperCase():'ACTIVE'}:item;
   const r=await pool.query('INSERT INTO cryapp_module_records(id,owner_id,module,payload) VALUES($1,$2,$3,$4) RETURNING id',[randomUUID(),uid,mod,JSON.stringify(savedItem)]);
   return send(res,201,{ok:true,id:r.rows[0].id});
  }
  if(id&&!UUID.test(id))return send(res,400,{error:'Identificador inválido'});
  if(req.method==='DELETE'&&id&&mod==='market'){
   const result=await pool.query(`WITH removed AS (
     DELETE FROM cryapp_module_records WHERE id=$1 AND owner_id=$2 AND module='market' RETURNING id,payload
    ), notice AS (
     INSERT INTO cryapp_market_changes(id,listing_id,title,before_data,after_data)
     SELECT $3,id,coalesce(payload->>'title','Publicación'),
      jsonb_build_object('status',coalesce(upper(payload->>'status'),'ACTIVE')),
      jsonb_build_object('status','REMOVED') FROM removed
    ) SELECT id FROM removed`,[id,uid,randomUUID()]);
   return send(res,result.rowCount?200:404,result.rowCount?{ok:true}:{error:'Publicación no encontrada'});
  }
  if(req.method==='DELETE'&&id){const r=await pool.query('DELETE FROM cryapp_module_records WHERE id=$1 AND owner_id=$2 AND module=$3',[id,uid,mod]);return send(res,r.rowCount?200:404,r.rowCount?{ok:true}:{error:'Registro no encontrado'})}
  async function updateMarket(patch){
   return pool.query(`WITH previous AS MATERIALIZED (
      SELECT id,payload FROM cryapp_module_records WHERE id=$2 AND owner_id=$3 AND module='market' FOR UPDATE
    ), updated AS (
      UPDATE cryapp_module_records m SET payload=p.payload||$1::jsonb FROM previous p WHERE m.id=p.id
      RETURNING m.id,p.payload AS old_payload,m.payload AS new_payload
    ), data AS (
      SELECT id,coalesce(new_payload->>'title','Publicación') AS title,
       jsonb_build_object('status',coalesce(upper(old_payload->>'status'),'ACTIVE'),
        'price',CASE WHEN (old_payload->>'price') ~ '^[0-9]+([.][0-9]+)?$' THEN nullif((old_payload->>'price')::numeric,0) END,
        'currency',coalesce(old_payload->>'currency','DOP')) AS before_data,
       jsonb_build_object('status',coalesce(upper(new_payload->>'status'),'ACTIVE'),
        'price',CASE WHEN (new_payload->>'price') ~ '^[0-9]+([.][0-9]+)?$' THEN nullif((new_payload->>'price')::numeric,0) END,
        'currency',coalesce(new_payload->>'currency','DOP')) AS after_data
      FROM updated
    ), notice AS (
      INSERT INTO cryapp_market_changes(id,listing_id,title,before_data,after_data)
      SELECT $4,id,title,before_data,after_data FROM data
      WHERE before_data->'status' IS DISTINCT FROM after_data->'status'
       OR before_data->'price' IS DISTINCT FROM after_data->'price'
       OR (after_data->>'price' IS NOT NULL AND before_data->'currency' IS DISTINCT FROM after_data->'currency')
    ) SELECT id FROM updated`,[JSON.stringify(patch),id,uid,randomUUID()]);
  }
  if(req.method==='PATCH'&&id&&mod==='market'){
   const b=await body(req);
   if(Object.prototype.hasOwnProperty.call(b,'status')){
    if(!['ACTIVE','RESERVED','SOLD'].includes(b.status))return send(res,400,{error:'Estado inválido'});
    const r=await updateMarket({status:b.status});return send(res,r.rowCount?200:404,r.rowCount?{ok:true}:{error:'Publicación no encontrada'});
   }
   const item=b.item,types=['VENTA','REPRODUCCION','HUEVOS','ALIMENTOS','ACCESORIOS','EQUIPOS'];
   if(!item||typeof item!=='object'||Array.isArray(item))return send(res,400,{error:'Datos inválidos'});
   if(Object.keys(item).some(k=>!['title','type','price','location','description','birdId','currency'].includes(k)))return send(res,400,{error:'Campo no permitido'});
   if(typeof item.title!=='string'||!item.title.trim()||item.title.length>150)return send(res,400,{error:'Título inválido'});
   if(!types.includes(item.type))return send(res,400,{error:'Categoría inválida'});
   if(item.description!==undefined&&(typeof item.description!=='string'||item.description.length>5000))return send(res,400,{error:'Descripción inválida'});
   if(item.location!==undefined&&(typeof item.location!=='string'||item.location.length>200))return send(res,400,{error:'Ubicación inválida'});
   const price=item.price===''||item.price===null||item.price===undefined?null:Number(item.price);
   if(price!==null&&(!Number.isFinite(price)||price<0))return send(res,400,{error:'Precio inválido'});
   const birdId=item.birdId||'';
   if(birdId&&!UUID.test(birdId))return send(res,400,{error:'Ejemplar inválido'});
   const saved={...item,title:item.title.trim(),price,birdId,currency:'USD'};
   const r=await updateMarket(saved);
   return send(res,r.rowCount?200:404,r.rowCount?{ok:true,id:r.rows[0].id}:{error:'Publicación no encontrada'});
  }
  return send(res,405,{error:'Método no permitido'});
 }catch(e){if(e.status===413)return send(res,413,{error:e.message});if(e instanceof SyntaxError)return send(res,400,{error:'Datos inválidos'});console.error('Modules:',e.message);return send(res,500,{error:'No se pudo completar la operación. Revisa los permisos y las tablas de PostgreSQL.'})}};
};
