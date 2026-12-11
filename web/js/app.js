const C=window.CRYAPP_CONFIG; let session=JSON.parse(localStorage.getItem('cryapp_truenas_session')||'null'), current='dashboard', cache={birds:[],crosses:[]};
// V2.0.7 Mensajería: estado global seguro del polling.
let cryMsgTimer=null, cryMsgPeer=null;
function stopMsgPolling(){if(cryMsgTimer){clearInterval(cryMsgTimer);cryMsgTimer=null;}}
let cryBellTimer=null;
function avatarMarkup(u,cls='msg-avatar'){const src=u?.photoUrl?String(u.photoUrl):'';const initial=esc((u?.name||u?.email||'C').charAt(0).toUpperCase());return src?`<span class="${cls} has-photo"><img src="${esc(src)}" alt="Foto de ${esc(u?.name||'usuario')}" onerror="this.parentElement.classList.remove('has-photo');this.remove();this.parentElement.textContent='${initial}'"></span>`:`<span class="${cls}">${initial}</span>`}
function safeDateValue(v){if(!v)return '';let x=String(v).trim();if(/^\d{4}-\d{2}-\d{2}$/.test(x))return x;let d=new Date(x);if(Number.isNaN(d.getTime()))return '';return d.toISOString().slice(0,10)}
function formatDateDO(v){let x=safeDateValue(v);if(!x)return '—';let [y,m,d]=x.split('-');return `${d}/${m}/${y}`}
let notificationItems=[];
let crySubscription={plan:'free',endsAt:null};
const cryPlanRank={free:0,pro:1,premium:2};
const cryPremiumRoutes=new Set(['stats','ai','reports']);
function cryRequiredPlan(r){if(['dashboard','profile','settings','subscriptions','birds','familytree'].includes(r))return 'free';return cryPremiumRoutes.has(r)?'premium':'pro'}
async function cryRefreshPlan(){const s=await tnRequest('/api/subscriptions/status');crySubscription=s;return s}
function cryLocked(r){const need=cryRequiredPlan(r),have=crySubscription.plan||'free';return (cryPlanRank[have]||0)<(cryPlanRank[need]||0)}
function cryLockScreen(r){const need={pro:'INTERMEDIO',premium:'PREMIUM'}[cryRequiredPlan(r)]||'INTERMEDIO';contentEl.innerHTML=`<div class="panel cry-paywall"><span class="eyebrow">🔒 ACCESO RESTRINGIDO</span><h2>${esc(modules.find(m=>m[0]===r)?.[2]||r)}</h2><p>Esta herramienta necesita una suscripción ${need} activa. Tu cuenta y tus datos permanecen guardados.</p><button id="cryUnlock">Ver planes y desbloquear</button></div>`;document.getElementById('cryUnlock').onclick=()=>route('subscriptions')}

let cryDensity=localStorage.getItem('cryapp_density')||'comfortable';
function applyCryDensity(){document.body.classList.toggle('cry-compact',cryDensity==='compact')}
function toggleCryDensity(){cryDensity=cryDensity==='compact'?'comfortable':'compact';localStorage.setItem('cryapp_density',cryDensity);applyCryDensity();toast(cryDensity==='compact'?'Vista compacta activada':'Vista cómoda activada')}
function skeletonCards(n=4){return `<div class="cry-skeleton-grid">${Array.from({length:n},()=>'<div class="cry-skeleton-card"><i></i><b></b><span></span><span></span></div>').join('')}</div>`}
function notificationKey(n){return n.id||[n.type,n.title,n.text,n.time].join('|')}
function notificationStorageKey(){return 'cryapp_seen_notices_'+(session?.user?.userId||'guest')}
function seenNotificationKeys(){try{return new Set(JSON.parse(localStorage.getItem(notificationStorageKey())||'[]'))}catch{return new Set()}}
function rememberNotifications(items){
 const seen=seenNotificationKeys();
 items.forEach(item=>seen.add(notificationKey(item)));
 try{localStorage.setItem(notificationStorageKey(),JSON.stringify([...seen].slice(-500)))}catch{}
}
function markAllNotificationsRead(){rememberNotifications(notificationItems);notificationItems=[];document.getElementById('notificationCenter')?.remove();const c=document.getElementById('messageBellCount');if(c){c.textContent='0';c.classList.add('hidden')}document.getElementById('messageBell')?.classList.remove('has-unread');toast('Notificaciones marcadas como leídas')}

let messageRingSession='',deliveredMessageNotices=new Set(),messageRingTimer;
function ringForNewMessages(token,incoming){
 const seen=seenNotificationKeys();
 const sameSession=messageRingSession===token;
 if(!sameSession)deliveredMessageNotices.clear();
 const fresh=sameSession?incoming.filter(item=>!deliveredMessageNotices.has(item.id)&&!seen.has(item.id)):[];
 messageRingSession=token;
 incoming.forEach(item=>deliveredMessageNotices.add(item.id));
 const alert=fresh.find(item=>!(current==='messages'&&cryMsgPeer===item.peerId));
 if(!alert||document.hidden)return;
 const bell=document.getElementById('messageBell');
 if(bell){
  bell.classList.remove('cry-bell-ringing');
  void bell.offsetWidth;
  bell.classList.add('cry-bell-ringing');
  clearTimeout(messageRingTimer);
  messageRingTimer=setTimeout(()=>bell.classList.remove('cry-bell-ringing'),850);
 }
 if(typeof navigator.vibrate==='function')navigator.vibrate([90,45,90]);
 toast(alert.title+' · '+alert.text);
}
async function refreshMessageBell(){if(!session?.token)return [];const activeToken=session.token,paid=crySubscription.plan!=='free';let notices=[];try{const [messages,ev,br,published,incubation,marketChanges]=await Promise.all([paid?api('messages.notices').catch(()=>null):null,paid?api('events.list').catch(()=>({items:[]})):null,api('birds.list').catch(()=>({items:[]})),api('market.notices').catch(()=>({items:[]})),paid?upcomingIncubationNotices().catch(()=>[]):[],paid?api('market.changes').catch(()=>null):null]);if(session?.token!==activeToken)return [];for(const item of published.items||[])notices.push({id:'market:'+item.listingId,type:'market',icon:'🐓',title:'Nuevo ejemplar en Marketplace',text:item.title+(item.publisher?' · '+item.publisher:''),route:paid?'market':null,time:item.createdAt});const incoming=(messages?.items||[]).map(item=>({id:'message:'+item.messageId,type:'message',icon:'💬',title:'Mensaje de '+(item.sender||'un criador'),text:item.preview||'Nuevo mensaje',route:'messages',peerId:item.peerId,time:item.createdAt}));notices.push(...incoming,...incubation);for(const change of marketChanges?.items||[])notices.push({id:'market-change:'+change.id,type:'market',icon:'🔔',title:change.title,text:describeMarketChange(change),listingId:change.listingId,route:'market',time:change.createdAt});if(messages)ringForNewMessages(activeToken,incoming);let today=new Date();today.setHours(0,0,0,0);(ev?.items||[]).forEach(x=>{let d=safeDateValue(x.date);if(!d)return;let dt=new Date(d+'T00:00:00'),days=Math.round((dt-today)/86400000);if(days>=0&&days<=7)notices.push({type:'event',icon:'📅',title:days===0?'Evento hoy':`Evento en ${days} día(s)`,text:x.place||x.result||'Evento programado',route:'events',time:d})});(br.items||[]).filter(x=>!safeDateValue(x.birthDate)).slice(0,5).forEach(x=>notices.push({type:'bird',icon:'🐓',title:'Ficha por completar',text:`${x.name||x.plate||'Ejemplar'} no tiene fecha de nacimiento válida`,route:'birds',time:x.updatedAt||''}));const seen=seenNotificationKeys();notificationItems=notices.filter(n=>!seen.has(notificationKey(n))).sort((a,b)=>String(b.time||'').localeCompare(String(a.time||'')));const bell=document.getElementById('messageBell'),count=document.getElementById('messageBellCount');if(bell)bell.classList.toggle('has-unread',notificationItems.length>0);if(count){count.textContent=notificationItems.length>99?'99+':String(notificationItems.length);count.classList.toggle('hidden',notificationItems.length<1)}return notificationItems}catch(e){return []}}
function toggleNotificationCenter(){let old=document.getElementById('notificationCenter');if(old){old.remove();return}const snapshot=notificationItems.slice();let box=document.createElement('div');box.id='notificationCenter';box.className='notification-center';box.innerHTML=`<div class="notification-head"><div><b>Notificaciones</b><small>Publicaciones y actividad de tu cuenta</small></div><div class="notification-head-actions"><button id="markNotificationsRead" class="notification-read-all">Marcar leídas</button><button id="closeNotifications">×</button></div></div><div class="notification-list">${snapshot.length?snapshot.map((n,i)=>`<button class="notification-item" data-kind="${esc(n.type)}" data-notice="${i}"><span>${n.icon}</span><div><b>${esc(n.title)}</b><small>${esc(n.text)}</small>${Number.isFinite(Date.parse(n.time))?`<time datetime="${esc(n.time)}">${esc(new Date(n.time).toLocaleString('es-DO'))}</time>`:''}</div></button>`).join(''):'<div class="empty">No hay notificaciones pendientes.</div>'}</div>`;document.body.appendChild(box);box.querySelector('#closeNotifications').onclick=()=>box.remove();box.querySelector('#markNotificationsRead')?.addEventListener('click',markAllNotificationsRead);box.onclick=e=>{let b=e.target.closest('[data-notice]');if(!b)return;const n=snapshot[Number(b.dataset.notice)];if(!n)return;rememberNotifications([n]);box.remove();if(n.peerId)localStorage.setItem('cryapp_open_peer',n.peerId);if(n.listingId)marketFollowTarget=n.listingId;if(n.route)route(n.route);refreshMessageBell()}}
function startMessageBell(){if(cryBellTimer)clearInterval(cryBellTimer);if(!document.hidden){api('messages.presence').catch(()=>{});refreshMessageBell()}cryBellTimer=setInterval(()=>{if(!document.hidden){api('messages.presence').catch(()=>{});refreshMessageBell()}},15000)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session?.token)refreshMessageBell()});
// V2.0.5 CORE RECOVERY: referencias DOM explícitas. Evita colisiones con window.content y otros nombres globales del navegador.
const contentEl=document.getElementById('content'), titleEl=document.getElementById('title'), subtitleEl=document.getElementById('subtitle');
const authEl=document.getElementById('auth'), appEl=document.getElementById('app'), navEl=document.getElementById('nav');
const ICON={dashboard:'assets/icons/pro/dashboard.svg',birds:'assets/icons/pro/birds.svg',genealogy:'assets/icons/pro/genealogy.svg',familytree:'assets/icons/pro/genealogy.svg',events:'assets/icons/pro/events.svg',stats:'assets/icons/pro/stats.svg',breeding:'assets/icons/pro/breeding.svg',inbreeding:'assets/icons/pro/inbreeding.svg',ai:'assets/icons/pro/ai.svg',reports:'assets/icons/pro/reports.svg',messages:'assets/icons/pro/messages.svg',market:'assets/icons/pro/market.svg',subscriptions:'assets/icons/pro/subscriptions.svg',prohub:'assets/icons/pro/prohub.svg',settings:'assets/icons/pro/settings.svg'};
const modules=[['dashboard',ICON.dashboard,'Dashboard'],['birds',ICON.birds,'Ejemplares'],['genealogy',ICON.genealogy,'Pedigree'],['familytree',ICON.familytree,'Árbol Genealógico'],['events',ICON.events,'Eventos'],['stats',ICON.stats,'Estadísticas'],['breeding',ICON.breeding,'Reproducción'],['inbreeding',ICON.inbreeding,'Consanguinidad'],['ai',ICON.ai,'CryAI'],['reports',ICON.reports,'Reportes'],['messages',ICON.messages,'Mensajes'],['market',ICON.market,'Marketplace'],['subscriptions',ICON.subscriptions,'Suscripciones'],['prohub',ICON.prohub,'Centro PRO'],['settings',ICON.settings,'Configuración']];
function toast(s){let t=document.querySelector('#toast');if(!t)return;t.textContent=s;t.style.display='block';setTimeout(()=>{if(t)t.style.display='none'},4200)}
function clearDataCache(){['birds.list','dashboard','stats.summary','events.list'].forEach(k=>localStorage.removeItem('crycache_'+k))}
async function serverHealth(){
 const r=await fetch('/health/db',{cache:'no-store'});
 const j=await r.json();
 if(!r.ok||j.database!=='connected')throw Error('Base de datos sin conexión');
 return {ok:true,product:'CryApp API',version:'2.8.0'};
}
function paintServerHealth(h){const b=document.getElementById('serverBadge');if(!b)return;let match=String(h?.version||'')===String(C.WEB_VERSION||'');b.textContent=match?`● API v${h.version}`:`⚠ Web ${C.WEB_VERSION} / API ${h?.version||'desconocida'}`;b.classList.toggle('server-mismatch',!match);b.title=match?'Servidor actualizado':'La API TrueNAS no coincide con la versión web '+C.WEB_VERSION;}
const CRY_READ_CACHE=new Set(['birds.list','dashboard','stats.summary','events.list']);
const cryInflight=new Map();
function cryCached(action,maxAge=45000){try{const x=JSON.parse(localStorage.getItem('crycache_'+action)||'null');return x&&Date.now()-x.t<maxAge?x.v:null}catch{return null}}
// Adaptador web/API: normaliza las fotos para que siempre usen el proxy del mismo dominio.
function tnPhotoUrl(value){
 if(!value)return '';
 const raw=String(value).trim();
 if(/^data:image\/(?:jpeg|png|webp);base64,/i.test(raw))return raw;
 const path=raw.replace(/\\/g,'/').split(/[?#]/)[0];
 const match=path.match(/(?:^|\/)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp))$/i);
 return match?'/api/fotos/'+match[1]:raw;
}
function birdIdentity(b){
 const plate=String(b?.plate||'').trim(),color=String(b?.plateColor||'').trim(),name=String(b?.name||'').trim();
 return plate?['#'+plate,color,name].filter(Boolean).join(' · '):[name||'Sin placa',color].filter(Boolean).join(' · ');
}
const BIRD_STATUS_LABELS = Object.freeze({
  activo: 'Activo',
  vendido: 'Vendido',
  recria: 'Recría',
  fallecido: 'Fallecido',
  descarte: 'Descarte'
});
function birdStatusLabel(value){
  return Object.hasOwn(BIRD_STATUS_LABELS,value) ? BIRD_STATUS_LABELS[value] : value || BIRD_STATUS_LABELS.activo;
}
function tnBird(b){return {birdId:b.id,plate:b.codigo||'',name:b.nombre||'',isMale:/^(macho|gallo)$/i.test(String(b.sexo||'').trim()),sex:(b.sexo||'').toLowerCase()==='hembra'?'Gallina':'Gallo',breed:b.raza||'',plumage:b.color||'',plateColor:b.color_placa||'',farm:b.criadero||'',comb:b.tipo_cresta||'',legColor:b.color_patas||'',birthDate:b.fecha_nacimiento||'',photoUrl:tnPhotoUrl(b.foto),photoFocus:b.foto_encuadre||null,fatherId:b.padre_id||'',motherId:b.madre_id||'',crossNumber:b.numero_cruce||'',status:b.estado||'activo',notes:b.observaciones||'',createdAt:b.fecha_registro||'',updatedAt:b.fecha_registro||''}}
function tnUser(u){if(!u)return {};return {userId:u.id||u.userId,name:u.nombre||u.name||'',email:u.correo||u.email||'',role:u.rol||u.role||'usuario',farmName:u.criadero??u.farmName??'',phone:u.telefono??u.phone??'',photoUrl:u.foto||u.photoUrl||''}}
async function tnRequest(path,method='GET',body,options={}){
 const headers={'Accept':'application/json'};
 if(body!==undefined)headers['Content-Type']='application/json';
 if(session?.token)headers.Authorization='Bearer '+session.token;
 const timeoutMs=Number(options.timeoutMs)>0?Number(options.timeoutMs):15000;
 const controller=new AbortController();
 const request={method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:controller.signal};
 let res,j;
 const timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
   res=await fetch(path,request);
   j=await res.json().catch(()=>({}));
 }catch(e){
   if(controller.signal.aborted)throw Error(`La API no respondió en ${Math.ceil(timeoutMs/1000)} segundos. Comprueba tu conexión e inténtalo de nuevo.`);
   throw Error('No se pudo conectar con la API. Comprueba la conexión al servidor.');
 }finally{clearTimeout(timer)}
 if(!res.ok)throw Error(j.error||j.message||('Error HTTP '+res.status));
 return j;
}
async function api(action,data={}){
 switch(action){
 case 'subscriptions.status':return await tnRequest('/api/subscriptions/status');
 case 'subscriptions.plans':return await tnRequest('/api/subscriptions/plans');
 case 'subscriptions.requests':return await tnRequest('/api/subscriptions/requests');
 case 'subscriptions.request':return await tnRequest('/api/subscriptions/requests','POST',data);
 case 'auth.reset.request':return await tnRequest('/api/auth/reset/request','POST',{correo:data.email},{timeoutMs:20000});
 case 'auth.reset.confirm':return await tnRequest('/api/auth/reset/confirm','POST',{correo:data.email,codigo:data.code,password:data.newPassword},{timeoutMs:20000});
 case 'auth.login':{
   const x=await tnRequest('/api/auth/login','POST',{correo:data.email,password:data.password},{timeoutMs:20000});
   if(!x.token)throw Error('La API no devolvió token');
   return {ok:true,token:x.token,user:tnUser(x.user||x.usuario)};
 }
 case 'auth.register':{
   const x=await tnRequest('/api/auth/register','POST',{nombre:data.name,correo:data.email,password:data.password});
   return {ok:true,...x};
 }
 case 'auth.me':{
   const x=await tnRequest('/api/auth/me');
   return {ok:true,user:tnUser(x.user||x.usuario)};
 }
case 'auth.backup':return await tnRequest('/api/auth/backup');
 case 'auth.delete':return await tnRequest('/api/auth/delete-account','POST',data);
  case 'profile.save':{
   const profile={...(data.profile||{})};
   if(profile.photo){
     const photo=profile.photo;
     if(typeof photo==='object' && typeof photo.base64==='string' && /^image\/(jpeg|png|webp)$/.test(photo.mimeType||'')){
       profile.photo='data:'+photo.mimeType+';base64,'+photo.base64;
     }else if(typeof photo!=='string')throw Error('Formato de fotografía no compatible');
   }
   const x=await tnRequest('/api/auth/profile','PATCH',{profile});
   return {ok:true,user:tnUser(x.usuario||x.user)};
 }
 case 'auth.logout':return {ok:true};
 case 'birds.get':{const result=await tnRequest('/api/ejemplares/'+encodeURIComponent(data.birdId));return tnBird(result.ejemplar);}
 case 'birds.list':{
   const x=await tnRequest('/api/ejemplares');
   return {ok:true,items:(x.ejemplares||[]).map(tnBird)};
 }
 case 'birds.save':{
   const b=data.bird||{};
   const fields={codigo:b.plate?.trim()||null,nombre:b.name?.trim()||'',sexo:/gallina|hembra/i.test(b.sex||'')?'hembra':'macho',raza:b.breed||null,color:b.plumage||null,color_placa:b.plateColor?.trim()||null,criadero:b.farm||null,tipo_cresta:b.comb||null,color_patas:b.legColor||null,fecha_nacimiento:b.birthDate||null,padre_id:b.fatherId||null,madre_id:b.motherId||null,numero_cruce:b.crossNumber||null};
   if(Object.hasOwn(b,'status'))fields.estado=b.status;
   if(Object.hasOwn(b,'photoFocus'))fields.foto_encuadre=b.photoFocus;
   const id=b.birdId;
   const x=await tnRequest(id?'/api/ejemplares/'+encodeURIComponent(id):'/api/ejemplares',id?'PATCH':'POST',fields);
   return {ok:true,birdId:x.ejemplar?.id,bird:tnBird(x.ejemplar||{})};
 }
 case 'birds.photo':{
   const x=await tnRequest('/api/ejemplares/'+encodeURIComponent(data.birdId)+'/foto','POST',{photo:data.photo,photoFocus:data.photoFocus});
   return {ok:true,photoSaved:x.photoSaved===true,photoUrl:x.photoUrl};
 }
 case 'birds.delete':return await tnRequest('/api/ejemplares/'+encodeURIComponent(data.birdId),'DELETE');
 case 'events.list':return await tnRequest('/api/modules/events');
 case 'events.save':return await tnRequest('/api/modules/events','POST',{item:data.event});
 case 'pedigree.marks.get':return await tnRequest('/api/modules/chick_marks/'+encodeURIComponent(data.birdId));
 case 'pedigree.marks.save':return await tnRequest('/api/modules/chick_marks/'+encodeURIComponent(data.birdId),'PUT',{item:data.item});
 case 'events.delete':return await tnRequest('/api/modules/events/'+encodeURIComponent(data.eventId),'DELETE');
 case 'crosses.list':return await tnRequest('/api/modules/crosses');
 case 'crosses.incubation':return await tnRequest('/api/modules/crosses/'+encodeURIComponent(data.crossId),'PATCH',{incubationDate:data.date});
 case 'crosses.save':return await tnRequest('/api/modules/crosses','POST',{item:data.cross});
 case 'stats.summary':return await tnRequest('/api/modules/stats');
 case 'dashboard':{const [b,e,m]=await Promise.all([api('birds.list'),api('events.list'),api('market.feed')]);return {ok:true,counts:{birds:b.items.length,events:e.items.length,market:m.items.length}};}
 case 'market.feed':return await tnRequest('/api/modules/market');
 case 'market.follows':return await tnRequest('/api/modules/market_follow');
 case 'market.follow':return await tnRequest('/api/modules/market_follow/'+encodeURIComponent(data.listingId),data.follow?'PUT':'DELETE');
 case 'market.changes':return await tnRequest('/api/modules/market_changes');
 case 'market.save':{const r=await tnRequest('/api/modules/market','POST',{item:data.listing});return {...r,listingId:r.id};}
 case 'market.update':return await tnRequest('/api/modules/market/'+encodeURIComponent(data.listingId),'PATCH',{item:data.listing});
 case 'market.delete':return await tnRequest('/api/modules/market/'+encodeURIComponent(data.listingId),'DELETE');
 case 'market.status':return await tnRequest('/api/modules/market/'+encodeURIComponent(data.listingId),'PATCH',{status:data.status});
 case 'breeding.rankings':{const b=(await api('birds.list')).items;return {ok:true,items:b.map(x=>({...x,children:b.filter(y=>y.fatherId===x.birdId||y.motherId===x.birdId).length,wins:0,effectiveness:0})).filter(x=>x.children).map(x=>({name:x.name,children:x.children,wins:x.wins,effectiveness:x.effectiveness}))};}
 case 'genealogy.tree':{const b=(await api('birds.list')).items;return {ok:true,tree:buildPedigreeTree(b,data.birdId)};}
 case 'market.notices':return await tnRequest('/api/modules/market_notices');
 case 'messages.presence':return await tnRequest('/api/modules/presence','POST',{});
 case 'messages.contacts':return await tnRequest('/api/modules/contacts');
 case 'messages.thread':return await tnRequest('/api/modules/thread/'+encodeURIComponent(data.peerId));
 case 'dashboard.notes':return await tnRequest('/api/modules/dashboard_notes?offset='+encodeURIComponent(data.offset||0));
 case 'dashboard.note.save':return await tnRequest('/api/modules/dashboard_notes','POST',data.note);
 case 'dashboard.note.delete':return await tnRequest('/api/modules/dashboard_notes/'+encodeURIComponent(data.id),'DELETE');
 case 'messages.send':return await tnRequest('/api/modules/messages','POST',{recipientId:data.recipientId,text:data.text,attachment:data.attachment},{timeoutMs:30000});
 case 'messages.notices':return await tnRequest('/api/modules/message_notices');
 case 'messages.read':return await tnRequest('/api/modules/read/'+encodeURIComponent(data.peerId),'POST',{messageId:data.messageId});
 case 'ai.photoFocus':return await tnRequest('/api/ai/photo-focus','POST',data);
 case 'ai.ask':return await tnRequest('/api/ai/ask','POST',data);
 case 'messages.delete':return await tnRequest('/api/modules/messages/'+encodeURIComponent(data.messageId),'DELETE');
 default:throw Error('El módulo «'+action+'» todavía no tiene endpoint en la API TrueNAS. No se guardó ningún cambio.');
 }
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// V1.7.6 FIX — convierte/optimiza archivos de imagen antes de enviarlos al GS.
// Devuelve el formato que CryApp_API.gs espera: {base64,mimeType,fileName}.
async function file64(file,max=1280,quality=0.82){
  if(!file)return null;
  if(!file.type||!file.type.startsWith('image/'))throw Error('Selecciona una imagen JPG, PNG o WebP.');
  const MAX_INPUT=15*1024*1024;
  if(file.size>MAX_INPUT)throw Error('La fotografía es demasiado grande. Máximo 15 MB.');
  const readDataURL=f=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result||''));r.onerror=()=>no(Error('No se pudo leer la fotografía.'));r.readAsDataURL(f)});
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(Error('No se pudo abrir la fotografía.'));i.src=url});
    const scale=Math.min(1,max/Math.max(img.naturalWidth||img.width,img.naturalHeight||img.height));
    const w=Math.max(1,Math.round((img.naturalWidth||img.width)*scale)),h=Math.max(1,Math.round((img.naturalHeight||img.height)*scale));
    const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.drawImage(img,0,0,w,h);
    const mime='image/jpeg';
    const data=c.toDataURL(mime,quality);
    return {base64:data.split(',')[1]||'',mimeType:mime,fileName:(file.name||'foto').replace(/\.[^.]+$/,'')+'.jpg'};
  }catch(err){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('No se pudo convertir la foto. Selecciona una imagen JPG, PNG o WebP.');
    if(file.size>2500000)throw Error('No se pudo comprimir la foto. Selecciona una de 2.5 MB o menos.');
    const data=await readDataURL(file);
    return {base64:data.split(',')[1]||'',mimeType:file.type,fileName:file.name||'foto.jpg'};
  }finally{URL.revokeObjectURL(url)}
}
function showServerSetup(){auth.classList.add('hidden');app.classList.add('hidden');let box=document.querySelector('#serverSetup');if(!box){box=document.createElement('section');box.id='serverSetup';box.className='auth';box.innerHTML=`<div class="auth-card server-card"><img src="assets/CryApp_Logo_transparente.png" class="logo"><h1>Conectar CryApp</h1><p>Conecta el servidor central para sincronizar toda la plataforma.</p><form id="serverForm"><input id="serverUrl" type="url" placeholder="https://script.google.com/macros/s/.../exec" required><button>Conectar servidor</button></form><small id="serverStatus"></small></div>`;document.body.appendChild(box)}serverForm.onsubmit=async e=>{e.preventDefault();let u=serverUrl.value.trim();serverStatus.textContent='Comprobando…';try{let j=await(await fetch(u)).json();if(!j.ok||j.product!=='CryApp API')throw 0;localStorage.setItem('cryapp_api_url',u);C.API_URL=u;location.reload()}catch{serverStatus.textContent='URL no válida o implementación no disponible.'}}}
async function boot(){if(session){try{await enter()}catch(e){console.error('CryApp startup',e);document.getElementById('app')?.classList.add('hidden');document.getElementById('auth')?.classList.remove('hidden');document.getElementById('authStatus').textContent='No se pudo abrir la sesión. Intenta iniciar sesión nuevamente.'}}serverHealth().then(paintServerHealth).catch(()=>paintServerHealth({version:'sin conexión'}))}
async function enter(){applyCryDensity();auth.classList.add('hidden');app.classList.remove('hidden');renderNav();if(localStorage.getItem(pushDeviceKey)&&localStorage.getItem(pushDeviceKey)!==session?.user?.userId)disconnectPushDevice(false).catch(()=>{});profileQuick.onclick=()=>route('profile');const bell=document.getElementById('messageBell');if(bell)bell.onclick=async()=>{await refreshMessageBell();toggleNotificationCenter()};if(window.serverBadge)serverBadge.onclick=()=>route('settings');document.getElementById('globalSearchBtn')?.addEventListener('click',openGlobalSearch);document.getElementById('densityBtn')?.addEventListener('click',toggleCryDensity);try{await cryRefreshPlan()}catch(e){console.warn('Estado de suscripción no disponible',e.message)}startMessageBell();try{let x=await api('auth.me');session.user=x.user;localStorage.setItem('cryapp_truenas_session',JSON.stringify(session));paintUser()}catch(e){}if(!openPushMessages()&&!openBirdFromQr())route('dashboard')}
function paintUser(){let u=session?.user||{};const emailEl=document.getElementById('userEmail'),nameEl=document.getElementById('userName'),roleEl=document.getElementById('userRole'),avatarEl=document.getElementById('userAvatar');if(emailEl)emailEl.textContent=u.email||'';if(nameEl)nameEl.textContent=u.name||'Mi cuenta';if(roleEl)roleEl.textContent=u.role||'';if(avatarEl)avatarEl.src=u.photoUrl||'assets/CryApp_Logo_transparente.png'}
function renderNav(){if(!navEl)return;const groups=[['CRIADERO',['dashboard','birds','events','stats','breeding']],['GENEALOGÍA',['genealogy','familytree','inbreeding']],['COMUNIDAD',['messages','market']],['HERRAMIENTAS',['ai','reports','subscriptions','prohub']],['SISTEMA',['settings']]];navEl.innerHTML=groups.map(g=>`<div class="nav-group"><small>${g[0]}</small>${g[1].map(id=>{let m=modules.find(x=>x[0]===id);return m?`<button class="navbtn" data-route="${m[0]}"><span class="nav-icon-wrap"><img class="nav-icon" src="${m[1]}" alt=""></span><span>${m[2]}${cryLocked(id)?' 🔒':''}</span></button>`:''}).join('')}</div>`).join('');navEl.onclick=e=>{let b=e.target.closest('[data-route]');if(b)route(b.dataset.route)}}
function setHead(t,s){if(titleEl)titleEl.textContent=t;if(subtitleEl)subtitleEl.textContent=s;document.querySelectorAll('.navbtn').forEach(x=>x.classList.toggle('active',x.dataset.route===current))}
let cleanupChatMedia;
async function route(r){
  cleanupChatMedia?.();cleanupChatMedia=null;
  try{
    if(r!=='messages'&&typeof stopMsgPolling==='function')stopMsgPolling();
    current=r;
    const cryQuick=document.getElementById('cryAIQuick');if(cryQuick)cryQuick.hidden=(r==='ai'||document.getElementById('app')?.classList.contains('hidden'));
    const m=modules.find(x=>x[0]===r);
    setHead(r==='profile'?'Mi perfil':m?.[2]||r,'CryApp • '+(r==='profile'?'Cuenta y criadero':m?.[2]||''));
    if(!contentEl)throw Error('No se encontró el contenedor principal de CryApp');
    contentEl.innerHTML='<div class="route-loading"><span></span><b>Abriendo '+esc(r==='profile'?'Mi perfil':m?.[2]||r)+'…</b></div>';
    await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
    try{await cryRefreshPlan()}catch{crySubscription={plan:'free',endsAt:null}};renderNav();setHead(r==='profile'?'Mi perfil':m?.[2]||r,'CryApp • '+(m?.[2]||r));if(current!==r)return;
    if(r!=='subscriptions'&&cryLocked(r)){cryLockScreen(r);return;}
    const registry={dashboard,birds,genealogy,familytree,events,stats,breeding,inbreeding,reports,messages,market,prohub,settings,ai:cryAIRender};
    if(typeof profile==='function')registry.profile=profile;
    const fn=registry[r];
    if(r==='subscriptions')await crySubscriptionsPage(); else if(fn)await fn(); else externalModule(r,m?.[2]);
  }catch(e){
    console.error('CryApp route error',r,e);
    if(contentEl)contentEl.innerHTML='<div class="panel module-error"><span class="eyebrow">CRYAPP RECOVERY</span><h3>No se pudo abrir el módulo</h3><p>'+esc(e?.message||'Error inesperado')+'</p><button id="retryModule">Reintentar</button></div>';
    document.getElementById('retryModule')?.addEventListener('click',()=>route(r));
    toast(e?.message||'Error al abrir el módulo');
  }
}

function renderDashboardHistory(node,birds,events,failed=false){
 const recent=[
  ...birds.filter(Boolean).map(b=>({label:'Ejemplar · '+birdIdentity(b),date:b.updatedAt||b.createdAt})),
  ...events.filter(Boolean).map(e=>({label:'Evento · '+(e.result||'Registro'),date:e.updatedAt||e.createdAt||e.date}))
 ].map(item=>({...item,time:Date.parse(item.date)})).sort((a,b)=>(b.time||0)-(a.time||0)).slice(0,7);
 node.innerHTML=recent.length?recent.map(item=>`<div class="activity"><span>${esc(item.label)}</span><small>${Number.isFinite(item.time)?new Date(item.time).toLocaleString('es-DO'):'Sin fecha'}</small></div>`).join(''):`<div class="empty">${failed?'No se pudo cargar la actividad.':'Aún no hay actividad.'}</div>`;
}
function bindDashboardBirdActions(){
 document.getElementById('dashNewBird').onclick=async()=>{
  await route('birds');
  if(current==='birds')document.getElementById('newBird')?.click();
 };
}

// Genera un PNG derivado localmente; no modifica la fotografía original.
let cryCutoutModule;
const cryCutoutCache=new Map();
async function cryHeadCutout(bird){
 const key=bird.photoUrl+'|'+(bird.photoFocus||'');
 if(cryCutoutCache.has(key))return cryCutoutCache.get(key);
 const task=(async()=>{
  const response=await fetch(bird.photoUrl);
  if(!response.ok)throw new Error('Foto no disponible');
  const source=await response.blob();
  const bitmap=await createImageBitmap(source);
  let box=null;
  if(crySubscription.plan==='premium'){try{const photo=await file64(new File([source],'ejemplar.jpg',{type:source.type||'image/jpeg'}),640,.65);box=(await api('ai.photoFocus',{photo}))?.box||null;}catch{}}

  if(!box){bitmap.close();throw Error('No se detectó la cabeza y el cuello');}
  const canvas=document.createElement('canvas');
  let left=box.left*bitmap.width/100,top=box.top*bitmap.height/100,w=(box.right-box.left)*bitmap.width/100,h=(box.bottom-box.top)*bitmap.height/100;
  if(w<8||h<8){bitmap.close();throw Error('Recorte inválido');}
  const scale=512/Math.max(w,h);canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  canvas.getContext('2d').drawImage(bitmap,left,top,w,h,0,0,canvas.width,canvas.height);bitmap.close();
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  cryCutoutModule ||= import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm');
  const {removeBackground}=await cryCutoutModule;
  const png=await removeBackground(blob,{output:{format:'image/png'}});
  const cut=await createImageBitmap(png);
  const c=document.createElement('canvas');c.width=cut.width;c.height=cut.height;
  const ctx=c.getContext('2d');ctx.drawImage(cut,0,0);cut.close();
  const pixels=ctx.getImageData(0,0,c.width,c.height).data;
  let l=c.width,t=c.height,r=-1,b=-1;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(pixels[(y*c.width+x)*4+3]>32){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);}
  if(r<l||b<t)throw Error('Segmentación vacía');
  const out=document.createElement('canvas');out.width=r-l+1;out.height=b-t+1;
  out.getContext('2d').drawImage(c,l,t,out.width,out.height,0,0,out.width,out.height);
  return URL.createObjectURL(await new Promise(resolve=>out.toBlob(resolve,'image/png')));
 })();
 cryCutoutCache.set(key,task);
 task.catch(()=>cryCutoutCache.delete(key));
 return task;
}
function renderDashboardCover(birds,failed=false){
 const featured=document.querySelector('[data-dash-feature]'),image=document.querySelector('[data-dash-image]');
 const grid=document.getElementById('dashBirdCards'),summary=document.getElementById('birdSummary');
 if(!featured||!image||!grid||!summary)return;
 if(!failed)cache.birds=birds;
 const recent=birds.filter(b=>b?.birdId).slice().sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0));
 const initial=recent.find(b=>b.photoUrl)||recent[0],logo='assets/CryApp_Logo_transparente.png';
 const picture=(bird,eager=false)=>`<img src="${esc(bird?.photoUrl||logo)}" alt="${esc(bird?.photoUrl?birdIdentity(bird):'CryApp')}" loading="${eager?'eager':'lazy'}" decoding="async" onerror="this.onerror=null;this.src='assets/CryApp_Logo_transparente.png'">`;
 function show(bird){
  image.innerHTML='<img src="/api/fotos/fijo.png" alt="Imagen decorativa CryApp" decoding="async">';
  image.querySelector('img').addEventListener('error',function(){this.src='assets/CryApp_Logo_transparente.png'},{once:true});
  image.classList.remove('cry-dash-focussed','cry-dash-cutout','cry-dash-logo');
  image.classList.add('cry-dash-fixed');
  featured.innerHTML=bird?`<span class="cry-dash-kicker">Ejemplar destacado</span><h1>${esc(bird.name||birdIdentity(bird))}</h1><p>${[bird.plate?'#'+bird.plate:'',bird.plateColor,bird.sex,bird.farm].filter(Boolean).map(esc).join(' · ')}</p><button type="button" class="secondary cry-dash-open">Ver ficha</button>`:`<h1>${esc(session?.user?.farmName||'Mi criadero')}</h1><p>${failed?'No se pudieron cargar los ejemplares.':'Registra un ejemplar para destacarlo aquí.'}</p>`;
  const open=featured.querySelector('.cry-dash-open');
  if(open)open.onclick=()=>openBirdProfile(bird);
  for(const button of grid.querySelectorAll('[data-dash-bird]'))button.setAttribute('aria-pressed',String(button.dataset.dashBird===bird?.birdId));
 }
 const photos=recent.filter(b=>b.photoUrl);
 const gallery=photos.length?photos:recent;
 let offset=0;
 function renderGallery(){
  const visible=gallery.length<=3?gallery:Array.from({length:3},(_,i)=>gallery[(offset+i)%gallery.length]);
 grid.innerHTML=visible.length?visible.map(b=>`<button type="button" class="cry-dash-bird" data-dash-bird="${esc(b.birdId)}"><span class="cry-dash-thumb">${picture(b)}</span><span class="cry-dash-bird-meta"><strong>${esc(b.plate?'#'+b.plate:'Sin placa')}</strong><span>${esc(b.name||b.plumage||b.sex||'Ejemplar')}</span></span></button>`).join(''):`<p class="empty">${failed?'El listado no está disponible.':'Aún no hay ejemplares registrados.'}</p>`;
 }
 renderGallery();
 if(grid._rotation)clearInterval(grid._rotation);
 if(gallery.length>3)grid._rotation=setInterval(()=>{
  if(!grid.isConnected){clearInterval(grid._rotation);return}
  if(document.hidden||grid.matches(':hover')||grid.contains(document.activeElement))return;
  offset=(offset+1)%gallery.length;renderGallery();
 },5000);
 grid.onclick=event=>{
  const item=event.target.closest('[data-dash-bird]');
  const bird=item&&recent.find(b=>b.birdId===item.dataset.dashBird);
  if(bird)show(bird);
 };
 const males=recent.filter(b=>b.sex==='Gallo').length;
 const females=recent.filter(b=>b.sex==='Gallina').length;
 const counts=[['Gallos',males],['Gallinas',females],['Con fotografía',recent.filter(b=>b.photoUrl).length]];
 summary.innerHTML=counts.map(([label,value])=>`<div><span>${label}</span><b>${failed?'—':value}</b></div>`).join('');
 show(initial);
}
function dashboardNotesPanel(){
 return `<section class="panel cry-dash-notes" id="dashboardNotes">
  <div class="toolbar"><div><h3>Bitácora del criadero</h3><p class="muted">Privadas para tu cuenta</p></div><div class="cry-note-controls"><select data-note-filter aria-label="Filtrar categoría"><option value="">Todas las categorías</option><option>General</option><option>Reproducción</option><option>Salud</option><option>Observación</option></select><button type="button" data-note-new>＋ Nueva nota</button></div></div>
  <form data-note-form hidden>
   <div class="field"><label>Categoría<select name="category"><option>General</option><option>Reproducción</option><option>Salud</option><option>Observación</option></select></label></div>
   <div class="field"><label>Nota<textarea name="text" rows="3" maxlength="1500" required></textarea></label></div>
   <div class="field"><label>Fotos opcionales (hasta 3)<input type="file" name="photos" accept="image/*" multiple></label></div>
   <div data-note-preview class="cry-note-thumbs"></div>
   <div class="actions"><button type="submit">Guardar nota</button><button type="button" data-note-close class="secondary">Cancelar</button></div>
  </form>
  <div data-note-grid class="cry-note-grid" aria-live="polite"><p class="muted">Cargando notas…</p></div>
  <button type="button" data-note-more class="secondary" hidden>Ver más notas</button>
 </section>`;
}
function wireDashboardNotes(){
 const panel=document.getElementById('dashboardNotes');
 if(!panel)return;
 const token=session?.token,form=panel.querySelector('[data-note-form]'),grid=panel.querySelector('[data-note-grid]');
 const more=panel.querySelector('[data-note-more]'),preview=panel.querySelector('[data-note-preview]');
 const input=form.elements.namedItem('photos'),submit=form.querySelector('[type="submit"]');
 const live=()=>panel.isConnected&&token===session?.token;
 let notes=[],busy=false,loadVersion=0,prepared=Promise.resolve([]);
 const photoUrl=photo=>['image/jpeg','image/png','image/webp'].includes(photo?.mimeType)&&/^[A-Za-z0-9+/]+={0,2}$/.test(photo?.base64||'')?'data:'+photo.mimeType+';base64,'+photo.base64:'';
 const card=note=>`<article class="cry-note-card"><header>${avatarMarkup(session?.user||{})}<div><span class="cry-note-category">${esc(note.category)}</span><strong>${esc(session?.user?.name||'Mi cuenta')}</strong><small>${esc(formatDateDO(note.createdAt)||'')}</small></div></header>
  <p>${esc(note.text)}</p><div class="cry-note-thumbs">${(note.photos||[]).map(photoUrl).filter(Boolean).map(url=>`<button type="button" class="secondary" data-note-photo aria-label="Abrir foto de la nota"><img loading="lazy" alt="" src="${url}"></button>`).join('')}</div>
  <button type="button" class="secondary cry-note-delete" data-note-delete="${esc(note.id)}">Eliminar nota</button></article>`;
 const filter=panel.querySelector("[data-note-filter]");
 const renderNotes=()=>{const visible=notes.filter(n=>!filter.value||n.category===filter.value);grid.innerHTML=visible.length?visible.map(card).join(""):"<p class=\"muted\">No hay notas en esta categoría entre las notas cargadas.</p>"};
 filter.onchange=renderNotes;
 const load=async(reset=true)=>{
  if(busy&&!reset)return;
  const version=++loadVersion;
  busy=true;more.disabled=true;
  try{
   const result=await api('dashboard.notes',{offset:reset?0:notes.length});
   if(!live()||version!==loadVersion)return;
   if(!Array.isArray(result.items))throw Error('No se pudieron leer las notas.');
   notes=reset?result.items:[...notes,...result.items];
   renderNotes();
   more.hidden=!result.more;
  }catch(error){if(live()&&version===loadVersion)grid.textContent=error.message}
  finally{if(version===loadVersion){busy=false;more.disabled=false}}
 };
 const close=()=>{form.reset();form.hidden=true;preview.replaceChildren();prepared=Promise.resolve([]);submit.disabled=false};
 panel.querySelector('[data-note-new]').onclick=()=>{form.hidden=false;form.elements.namedItem('category').focus()};
 panel.querySelector('[data-note-close]').onclick=close;
 more.onclick=()=>load(false);
 input.onchange=()=>{
  const files=[...input.files];
  preview.replaceChildren();
  if(files.length>3){input.value='';prepared=Promise.resolve([]);submit.disabled=false;toast('Selecciona hasta tres fotos.');return}
  submit.disabled=true;
  const conversion=Promise.all(files.map(async file=>{
   const photo=await file64(file,520,0.68);
   if(!photo?.base64||photo.base64.length>140000)throw Error('Una foto sigue siendo demasiado grande. Prueba con una más pequeña.');
   return photo;
  }));
  prepared=conversion;
  conversion.then(photos=>{
   if(prepared!==conversion||!live())return;
   preview.innerHTML=photos.map(photoUrl).filter(Boolean).map(url=>`<img src="${url}" alt="Vista previa">`).join('');
  }).catch(error=>{
   if(prepared!==conversion||!live())return;
   toast(error.message);input.value='';prepared=Promise.resolve([]);submit.disabled=false;
  }).finally(()=>{if(live()&&prepared===conversion)submit.disabled=false});
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  submit.disabled=true;
  try{
   const data=new FormData(form),photos=await prepared;
   if(!live())return;
   await api('dashboard.note.save',{note:{text:String(data.get('text')||''),category:data.get('category'),photos}});
   if(live()){close();await load()}
  }catch(error){if(live())toast(error.message)}
  finally{submit.disabled=false}
 };
 grid.onclick=async event=>{
  const photo=event.target.closest('[data-note-photo]')?.querySelector('img');
  if(photo){openPhoto(photo.src);return}
  const button=event.target.closest('[data-note-delete]');
  if(!button||!confirm('¿Eliminar esta nota?'))return;
  button.disabled=true;
  try{await api('dashboard.note.delete',{id:button.dataset.noteDelete});await load()}
  catch(error){if(live())toast(error.message)}
  finally{button.disabled=false}
 };
 load();
}
function dashboardWelcome(){
 const u=session?.user||{},name=u.name||u.farmName||'Mi cuenta',farm=u.farmName||name;
 return `<section class="cry-welcome"><div><span class="eyebrow">CRYAPP · CENTRO DE CONTROL</span><h1>Bienvenido, ${esc(name)}</h1><p>Todo tu criadero, rendimiento y genealogía en un solo lugar.</p><div class="cry-welcome-actions"><button type="button" onclick="document.getElementById('dashNewBird')?.click()">＋ Nuevo ejemplar</button><button type="button" class="secondary" onclick="document.getElementById('dashRegisterEvent')?.click()||(!document.getElementById('dashRegisterEvent')&&route('events'))">Registrar evento</button></div></div><div class="cry-welcome-farm"><img src="assets/CryApp_Logo_transparente.png" alt="CryApp"><div><span class="eyebrow">MI CRIADERO</span><strong>${esc(farm)}</strong><small>● Sesión activa</small></div></div></section>`;
}
async function dashboard(){
  if(crySubscription.plan==='free'){contentEl.innerHTML=`${dashboardWelcome()}<div class="cry-brand-ribbon" aria-label="Hecho por Galleros para Galleros"><div class="cry-brand-track" aria-hidden="true">${Array.from({length:4},()=>`<span>Hecho por Galleros para Galleros</span>`).join("")}</div></div><section class="cry-dash-cover"><div class="cry-dash-image" data-dash-image></div><div class="cry-dash-copy"><div data-dash-feature aria-live="polite"><h1>Mi criadero</h1><p class="muted">Cargando ejemplares…</p></div><div class="hero-actions"><button type="button" id="dashNewBird">＋ Nuevo ejemplar</button><button type="button" class="secondary" onclick="route('profile')">Mi perfil</button></div><div class="cry-dash-bird-row"><section class="panel cry-dash-gallery"><div class="toolbar"><h3>Fotos recientes</h3><button type="button" class="secondary" onclick="route('birds')">Ver todas →</button></div><div id="dashBirdCards" class="cry-dash-gallery-grid" aria-live="polite"></div></section><section class="panel cry-dash-summary"><h3>Estado del criadero</h3><div id="birdSummary" class="summary-list"><p class="muted">Cargando ejemplares…</p></div></section></div></div></section>${dashboardNotesPanel()}<div class="panel"><div class="toolbar"><div><span class="eyebrow">HISTORIAL</span><h3>Actividad reciente</h3></div></div><div id="recentActivity" aria-live="polite"><div class="empty">Cargando actividad…</div></div></div>`;
   bindDashboardBirdActions();wireDashboardNotes();
   const recent=document.getElementById('recentActivity');
   try{
    const result=await api('birds.list');
    if(recent.isConnected){const birds=Array.isArray(result?.items)?result.items:[];renderDashboardHistory(recent,birds,[]);renderDashboardCover(birds)}
   }catch(error){if(recent.isConnected){renderDashboardHistory(recent,[],[],true);renderDashboardCover([],true)}}
   return;
  }

  contentEl.innerHTML=`${dashboardWelcome()}<div class="cry-brand-ribbon" aria-label="Hecho por Galleros para Galleros"><div class="cry-brand-track" aria-hidden="true">${Array.from({length:4},()=>`<span>Hecho por Galleros para Galleros</span>`).join("")}</div></div><section class="cry-dash-cover"><div class="cry-dash-image" data-dash-image></div><div class="cry-dash-copy"><div data-dash-feature aria-live="polite"><h1>Mi criadero</h1><p class="muted">Cargando ejemplares…</p></div><div class="hero-actions"><button type="button" id="dashNewBird">＋ Nuevo ejemplar</button><button type="button" class="secondary" id="dashRegisterEvent">Registrar evento</button></div><div id="dashCoverPerformance" class="cry-cover-performance" hidden></div><div class="cry-dash-bird-row"><section class="panel cry-dash-gallery"><div class="toolbar"><h3>Fotos recientes</h3><button type="button" class="secondary" onclick="route('birds')">Ver todas →</button></div><div id="dashBirdCards" class="cry-dash-gallery-grid" aria-live="polite"></div></section><section class="panel cry-dash-summary"><h3>Estado del criadero</h3><div id="birdSummary" class="summary-list"><p class="muted">Cargando ejemplares…</p></div></section></div></div></section><div class="grid dash-kpis premium-kpis cry31-kpis"><div class="card kpi-card"><span class="kpi-icon"><img src="${ICON.birds}"></span><div><small>Ejemplares</small><strong id="kBirds">…</strong><em>registrados</em></div></div><div class="card kpi-card"><span class="kpi-icon"><img src="${ICON.events}"></span><div><small>Eventos</small><strong id="kEvents">…</strong><em>historial</em></div></div><div class="card kpi-card"><span class="kpi-icon"><img src="${ICON.stats}"></span><div><small>Efectividad</small><strong id="kEff">…</strong><em>rendimiento</em></div></div><div class="card kpi-card"><span class="kpi-icon"><img src="${ICON.market}"></span><div><small>Marketplace</small><strong id="kMarket">…</strong><em>publicaciones</em></div></div></div><div class="cry-lux-analytics">
  <div id="dashNotice" class="dash-notice hidden"></div>
  
  <div class="panel cry31-trend-panel"><div class="toolbar"><div><span class="eyebrow">EVOLUCIÓN DEL CRIADERO</span><h3>Actividad de los últimos 6 meses</h3></div><span class="pill">Registros reales</span></div><div id="cry31Monthly" class="cry31-monthly"><div class="empty">Cargando actividad…</div></div></div>
  <section class="panel cry-lux-composition"><h3>Composición del plantel</h3><div id="cryComposition"></div></section><section class="panel cry-lux-upcoming"><h3>Próximos eventos</h3><div id="cryUpcoming"></div></section></div>${dashboardNotesPanel()}<div class="dash-two"><div class="panel"><div class="toolbar"><div><span class="eyebrow">RENDIMIENTO</span><h3>Actividad</h3></div><span class="pill">CryApp</span></div><div id="performance" class="performance"><div class="empty">Los datos aparecerán al sincronizar.</div></div></div><div class="panel"><span class="eyebrow">ACCESOS RÁPIDOS</span><h3>Trabaja más rápido</h3><div class="quick-grid"><button onclick="route('familytree')">Árbol Genealógico</button><button onclick="route('breeding')">Reproducción</button><button onclick="route('messages')">Mensajes</button><button onclick="route('market')">Marketplace</button></div></div></div>
  <div class="panel"><div class="toolbar"><div><span class="eyebrow">HISTORIAL</span><h3>Actividad reciente</h3></div><span class="muted">Últimos movimientos</span></div><div id="recentActivity" aria-live="polite"><div class="empty">Cargando actividad…</div></div></div>`;
  bindDashboardBirdActions();wireDashboardNotes();
  document.getElementById('dashRegisterEvent').onclick=async()=>{
   await route('events');
   if(current==='events')document.getElementById('addEvent')?.click();
  };
  const $=id=>document.getElementById(id),setTxt=(id,v)=>{const e=$(id);if(e)e.textContent=v};
  const safeItems=result=>Array.isArray(result?.items)?result.items:[];
  const recent=$('recentActivity');
  const premium=crySubscription.plan==='premium';
  const failures=[];
  const loadMetric=async(action,id,format)=>{
   try{
    const result=await api(action);
    const value=format(result);
    if(value===null)throw Error('Respuesta incompleta');
    if(recent.isConnected)setTxt(id,value);
    return result;
   }catch(error){
    failures.push(action);
    if(recent.isConnected)setTxt(id,'—');
    return null;
   }
  };
  const itemCount=result=>Array.isArray(result?.items)?result.items.length:null;
  const birdsRequest=loadMetric('birds.list','kBirds',itemCount);
  birdsRequest.then(result=>{if(recent.isConnected)renderDashboardCover(safeItems(result),!result)});
  const eventsRequest=loadMetric('events.list','kEvents',itemCount);
  const marketRequest=loadMetric('market.feed','kMarket',itemCount);
  const statsRequest=premium?loadMetric('stats.summary','kEff',result=>Number.isFinite(result?.effectiveness)?result.effectiveness+'%':null):Promise.resolve(null);
  if(!premium)setTxt('kEff','—');
  const historyRequest=Promise.all([birdsRequest,eventsRequest]).then(([birds,events])=>{
   if(recent.isConnected)renderDashboardHistory(recent,safeItems(birds),safeItems(events),!birds||!events);
  });
  const [bs,ev,st]=await Promise.all([birdsRequest,eventsRequest,statsRequest,marketRequest,historyRequest]);
  if(!recent.isConnected)return;
  const birdsList=safeItems(bs), eventsList=safeItems(ev);
  const male=birdsList.filter(x=>x.sex==='Gallo').length,female=birdsList.filter(x=>x.sex==='Gallina').length,other=birdsList.length-male-female,n=birdsList.length;
  const comp=$('cryComposition');if(comp)comp.innerHTML=bs?`<div class="cry-lux-donut" style="--male:${n?male/n*100:0}%;--female:${n?(male+female)/n*100:0}%"><div><strong>${n}</strong><small>Ejemplares</small></div></div><div class="cry-lux-legend"><span>Gallos · ${male}</span><span>Gallinas · ${female}</span>${other?`<span>Otros · ${other}</span>`:''}</div>`:'Sin datos';
  const upcoming=$('cryUpcoming');if(upcoming){const future=eventsList.filter(e=>e.date&&Date.parse(e.date)>=Date.now()).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,3);upcoming.innerHTML=!ev?'Sin datos':future.length?future.map(e=>`<div class="cry-lux-event"><b>${esc(new Date(e.date).toLocaleDateString('es-DO',{day:'numeric',month:'short'}))}</b><span>${esc(e.title||e.name||e.type||'Evento')}</span></div>`).join(''):'<p class="muted">No hay eventos próximos registrados.</p>';}

  if(bs)cache.birds=birdsList;
  const wins=Number(st?.wins)||0, losses=Number(st?.losses)||0, draws=Number(st?.draws)||0,total=Math.max(Number(st?.total)||wins+losses+draws,1);
  if(st){
   const cover=$('dashCoverPerformance');
   cover.innerHTML=`<span>Victorias <b>${wins}</b></span><span>Derrotas <b>${losses}</b></span><span>Empates <b>${draws}</b></span><span>Efectividad <b>${esc(String(st.effectiveness??"—"))}%</b></span>`;
   cover.hidden=false;
  }
  $('performance').innerHTML=!st?'<div class="empty">'+(premium?'No se pudo cargar el rendimiento.':'Disponible en Premium.')+'</div>':[['Victorias',wins],['Derrotas',losses],['Empates',draws]].map(x=>`<div class="statline"><span>${x[0]} <b>${x[1]}</b></span><div class="bar"><i style="width:${Math.max(0,Math.min(100,x[1]/total*100))}%"></i></div></div>`).join('');
  const monthlyNode=$('cry31Monthly');
  if(monthlyNode){
    const now=new Date(), months=[];
    for(let offset=5;offset>=0;offset--){const start=new Date(now.getFullYear(),now.getMonth()-offset,1);months.push({year:start.getFullYear(),month:start.getMonth(),label:start.toLocaleDateString('es-DO',{month:'short'}),birds:0,events:0})}
    const countMonth=(date,key)=>{if(!date)return;const parsed=new Date(date);if(Number.isNaN(parsed.getTime()))return;const item=months.find(x=>x.year===parsed.getFullYear()&&x.month===parsed.getMonth());if(item)item[key]++};
    birdsList.forEach(x=>countMonth(x.createdAt||x.updatedAt,'birds'));
    eventsList.forEach(x=>countMonth(x.createdAt||x.date||x.updatedAt,'events'));
    const max=Math.max(1,...months.map(x=>x.birds+x.events));
    const spark=(key,color)=>{const pts=months.map((m,i)=>`${8+i*36},${54-46*m[key]/max}`).join(" ");return `<svg viewBox="0 0 196 62" role="img" aria-label="${key==="birds"?"Ejemplares":"Eventos"} por mes"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`};
    const cover=document.querySelector(".cry-dash-copy");if(cover){const trends=document.createElement("div");trends.className="cry-dash-sparks";trends.innerHTML=`<div>Ejemplares · 6 meses ${bs?spark("birds","#d66d7b"):"Sin datos"}</div><div>Eventos · 6 meses ${ev?spark("events","#e5c17e"):"Sin datos"}</div>`;cover.append(trends)}
    monthlyNode.innerHTML=`<div class="cry31-legend"><span><i class="cry31-dot birds"></i>Ejemplares</span><span><i class="cry31-dot events"></i>Eventos</span></div><div class="cry31-chart">${months.map(x=>`<div class="cry31-month"><div class="cry31-bars" title="${x.birds} ejemplares y ${x.events} eventos"><span class="cry31-bird-bar" style="height:${Math.max(x.birds?6:0,x.birds/max*100)}%"></span><span class="cry31-event-bar" style="height:${Math.max(x.events?6:0,x.events/max*100)}%"></span></div><b>${esc(x.label)}</b><small>${x.birds+x.events}</small></div>`).join('')}</div><p class="cry31-chart-foot">Se muestran registros con fecha disponible. Los meses sin registros aparecen en cero.</p>`;
  }

  if(failures.length){const n=$('dashNotice');n.classList.remove('hidden');n.innerHTML='<b>Algunos datos no están disponibles.</b> Vuelve a intentar la sincronización. <button id="dashRetry" class="secondary">Reintentar sincronización</button>';$('dashRetry').onclick=()=>route('dashboard')}
}
async function birds(){
  contentEl.innerHTML=`<div class="panel"><div class="toolbar"><div><h3 class="section-title">Mis ejemplares</h3><span class="muted">Fotos, identidad y genealogía.</span></div><button id="newBird">+ Nuevo ejemplar</button></div><section class="bird-bulk panel"><div class="bird-bulk-head"><div><h3>Registro por Excel</h3><p class="muted">Descarga la plantilla Excel, complétala y guárdala como CSV UTF-8 para subir hasta 10 ejemplares a la vez.</p></div><button type="button" id="downloadBirdTemplate" class="secondary">Descargar plantilla Excel</button></div><div class="bird-bulk-fields"><label class="field"><span>Hoja completada (CSV UTF-8)</span><input id="birdCsvFile" type="file" accept=".csv,text/csv"></label><label class="field"><span>Fotografías (opcional)</span><input id="birdBulkPhotos" type="file" accept="image/jpeg,image/png,image/webp" multiple><small class="muted">Opcional para archivos CSV que incluyan la columna foto_archivo.</small></label></div><div id="birdBulkStatus" class="muted" role="status">La plantilla ofrece 10 filas. Usa Gallo o Gallina en Sexo; las fotos son opcionales si tu CSV incluye foto_archivo.</div><div id="birdBulkPreview"></div><button type="button" id="importBirdsBtn" disabled>Registrar ejemplares</button></section><div id="birdForm"></div><section class="bird-search-pro"><div class="bird-search-heading"><div><span>CRYAPP • INVENTARIO</span><h4>Encuentra tus ejemplares</h4></div><small id="birdSearchCount" role="status"></small></div><div class="bird-search-controls"><label class="bird-search-input"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input id="birdSearch" type="search" aria-label="Buscar por placa o nombre" placeholder="Nombre o número de placa"></label><select id="birdSearchSex" aria-label="Sexo"><option value="">Todos los sexos</option><option value="male">Gallos</option><option value="female">Gallinas</option></select><select id="birdSearchStatus" aria-label="Estado"><option value="">Todos los estados</option><option>Activo</option><option>Recría</option><option>Vendido</option><option>Fallecido</option><option>Descarte</option></select><select id="birdSearchSort" aria-label="Orden"><option value="">Más recientes</option><option value="name">Nombre A–Z</option><option value="plate">Número de placa</option></select><button type="button" class="secondary" id="birdSearchClear">Limpiar</button></div></section><div id="birdList">${skeletonCards(4)}</div></div>`;
  const btn=document.getElementById('newBird');
  if(btn)btn.onclick=()=>birdEditor();
  setupBirdBulkImport();
  await loadBirds();
  try{cache.crosses=(await api('crosses.list')).items||[]}catch{cache.crosses=[]}
}
const BIRD_CSV_COLUMNS=['nombre','numero_placa','color_placa','traba_criadero','fecha_nacimiento','color_plumaje','tipo_cresta','color_patas','sexo','padre_placa','madre_placa','foto_archivo'];
const BIRD_ENUMS={
 plumage:['Josco','Rubio/indio','Giro','Cenizo','Colorado','Negro','Blanco','Pinto','Jabao/bulico','Marañón','Otro'],
 comb:['Serrucho/peine','Pava','Rosa / Rozón','Guisante','Nuez','Doble','Otro'],
 legColor:['Amarillas','Blancas','Negras','Verdes','Azules / Pizarra','Rosadas','Otro']
};
function parseBirdCsv(text){
 text=String(text||'').replace(/^\uFEFF/,'');
 const probe=text.split(/\r?\n/).slice(0,12),separators=[';',',','\t'];
 const count=d=>Math.max(...probe.map(line=>line.split(d).length-1));
 const delim=separators.sort((a,b)=>count(b)-count(a))[0];
 const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];
   if(quoted){if(c==='"'&&text[i+1]==='"'){field+='"';i++}else if(c==='"')quoted=false;else field+=c;continue}
   if(c==='"'&&field===''){quoted=true;continue}
   if(c===delim){row.push(field.trim());field='';continue}
   if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field.trim());if(row.some(x=>x!==''))rows.push(row);row=[];field='';continue}
   field+=c;
 }
 row.push(field.trim());if(row.some(x=>x!==''))rows.push(row);
 if(!rows.length)throw Error('El archivo está vacío.');
 const norm=x=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');
 const headerIndex=rows.findIndex(r=>{const h=r.map(norm);return h.includes('nombre')&&h.includes('fecha')&&(h.includes('placa')||h.includes('numero_placa'))});
 if(headerIndex<0)throw Error('No se encontró la fila de encabezados. Usa la plantilla de CryApp.');
 const aliases={nombre:'name',numero_placa:'plate',placa:'plate',color_placa:'plateColor',color_de_placa:'plateColor',traba_criadero:'farm',criadero:'farm',fecha:'birthDate',fecha_nacimiento:'birthDate',color_plumaje:'plumage',plumaje:'plumage',tipo_cresta:'comb',cresta:'comb',color_patas:'legColor',patas:'legColor',sexo:'sex',padre_placa:'fatherPlate',placa_del_padre:'fatherPlate',madre_placa:'motherPlate',placa_de_la_madre:'motherPlate',foto_archivo:'photoFile',fotografia:'photoFile'};
 const headers=rows[headerIndex].map(x=>aliases[norm(x)]||'');
 const required=['name','plate','plateColor','farm','birthDate','plumage','comb','legColor','sex','fatherPlate','motherPlate'];
 if(required.some(k=>!headers.includes(k)))throw Error('Usa la plantilla de CryApp; faltan columnas requeridas.');
 const body=rows.slice(headerIndex+1).filter(r=>r.some(x=>x!=='' )).filter(r=>!(r.some(x=>/^CRIADERO:/i.test(x.trim()))&&r.some(x=>/^CORREO:/i.test(x.trim()))));
 if(body.length>10)throw Error('La hoja admite hasta 10 ejemplares por página. Sube un CSV de 10 filas o menos.');
 const value=(r,key)=>{const i=headers.indexOf(key);return i<0?'':(r[i]||'')};
 return body.map((r,i)=>({line:headerIndex+i+2,name:value(r,'name'),plate:value(r,'plate'),plateColor:value(r,'plateColor'),farm:value(r,'farm'),birthDate:value(r,'birthDate'),plumage:value(r,'plumage'),comb:value(r,'comb'),legColor:value(r,'legColor'),sex:value(r,'sex'),fatherPlate:value(r,'fatherPlate'),motherPlate:value(r,'motherPlate'),photoFile:value(r,'photoFile'),errors:[]}));
}
function birdCsvDate(raw){
 if(!raw)return '';
 let s=String(raw).trim(),m;
 if(/^\d+(?:\.\d+)?$/.test(s)){const n=Number(s);if(n>0&&n<100000){const d=new Date(Date.UTC(1899,11,30)+Math.floor(n)*86400000);s=d.toISOString().slice(0,10)}}
 if((m=/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s)))s=`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('usa fecha DD/MM/AAAA o AAAA-MM-DD');
 const d=new Date(s+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)throw Error('fecha inválida');
 if(s>new Date().toISOString().slice(0,10))throw Error('la fecha no puede ser futura');return s;
}
function birdPlumageAlias(value){
 const text=String(value||'').trim();
 return ({rubio:'Rubio/indio',jabao:'Jabao/bulico'})[text.toLowerCase()]||text;
}
function birdEditorOptions(choices,current){
 const value=String(current||'').trim();
 const selected=choices.find(option=>option.toLowerCase()===value.toLowerCase())||value;
 const options=selected&&!choices.includes(selected)?[...choices,selected]:choices;
 return ['',...options].map(option=>`<option value="${esc(option)}"${option===selected?' selected':''}>${esc(option||'Seleccionar')}</option>`).join('');
}
function birdEnumValue(value,choices,label){
 if(!value)return '';const found=choices.find(x=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()===value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
 if(!found)throw Error(label+' no coincide con las opciones de la ficha');return found;
}
function validateBirdCsvRows(rows){
 const existing=new Map((cache.birds||[]).filter(x=>x.plate).map(x=>[x.plate.trim().toLowerCase(),x]));
 const batch=new Map();
 for(const r of rows){
  try{
   if(!r.plate.trim())throw Error('falta el número de placa');
   if(!r.plateColor.trim())throw Error('falta el color de placa');
   if(!r.sex||!/^(gallo|gallina)$/i.test(r.sex.trim()))throw Error('sexo debe ser Gallo o Gallina');
   r.sex=/^gallina$/i.test(r.sex.trim())?'Gallina':'Gallo';
   r.plumage=birdEnumValue(birdPlumageAlias(r.plumage),BIRD_ENUMS.plumage,'Color de plumaje');
   r.comb=birdEnumValue(r.comb,[...BIRD_ENUMS.comb,'Recta','Sin cresta'],'Tipo de cresta');
   r.legColor=birdEnumValue(r.legColor,BIRD_ENUMS.legColor,'Color de patas');
   r.birthDate=birdCsvDate(r.birthDate);
   const key=r.plate.trim().toLowerCase();
   if(key){if(existing.has(key))throw Error('el número de placa ya está registrado');if(batch.has(key))throw Error('el número de placa está repetido en la hoja');batch.set(key,r)}
  }catch(e){r.errors.push(e.message)}
 }
 const refs=new Map([...existing].map(([k,b])=>[k,b]));
 for(const [k,r] of batch)refs.set(k,{sex:r.sex,name:r.name,plate:r.plate,isBatch:true});
 for(const r of rows){
  for(const [ref,expected,label] of [[r.fatherPlate,'Gallo','padre_placa'],[r.motherPlate,'Gallina','madre_placa']]){
   if(!ref.trim())continue;const b=refs.get(ref.trim().toLowerCase());
   if(!b)r.errors.push(label+' no corresponde a una placa registrada o incluida en la hoja');
   else if(b.sex!==expected)r.errors.push(label+' debe ser '+expected);
  }
 }
 return rows;
}
function renderBirdCsvPreview(rows){
 const el=document.getElementById('birdBulkPreview');if(!el)return;
 const bad=rows.flatMap(r=>r.errors.map(e=>`Fila ${r.line}: ${e}`));
 el.innerHTML=`<p><b>${rows.length}</b> ejemplar(es) detectados · <b>${bad.length?bad.length+' error(es)':'sin errores'}</b></p><div class="bird-bulk-table-wrap"><table class="bird-bulk-table"><thead><tr><th>Fila</th><th>Nombre</th><th>Placa</th><th>Sexo</th><th>Validación</th></tr></thead><tbody>${rows.slice(0,8).map(r=>`<tr><td>${r.line}</td><td>${esc(r.name)}</td><td>${esc(r.plate||'—')}</td><td>${esc(r.sex||'')}</td><td class="${r.errors.length?'error':'ready'}">${esc(r.errors.join('; ')||'Lista')}</td></tr>`).join('')}</tbody></table></div>${bad.length?`<ul class="bird-bulk-errors">${bad.slice(0,15).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}${rows.length>8?'<small class="muted">Vista previa de las primeras 8 filas; se procesarán todas.</small>':''}`;
}
function setupBirdBulkImport(){
 const download=document.getElementById('downloadBirdTemplate'),csv=document.getElementById('birdCsvFile'),photos=document.getElementById('birdBulkPhotos'),go=document.getElementById('importBirdsBtn'),status=document.getElementById('birdBulkStatus');
 if(!download||!csv||!go)return;let parsed=[];
 download.onclick=async()=>{try{const response=await fetch('assets/Plantilla_CryApp_Registro_Ejemplares.xlsx',{cache:'no-store'});if(!response.ok)throw Error('No se encontró la plantilla Excel.');const zip=await JSZip.loadAsync(await response.blob()),file=zip.file('xl/worksheets/sheet1.xml');if(!file)throw Error('La plantilla no tiene el formato esperado.');let xml=await file.async('string');const profile=session?.user||{},name=profile.name||profile.criadero||'',email=profile.email||'';const xmlEscape=v=>String(v||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');const setCell=(ref,value)=>{const cellTag=/<((?:[A-Za-z_][\w.-]*:)?c)\b([^>]*)\/?\s*>/g;cellTag.lastIndex=0;let match,found=false;while((match=cellTag.exec(xml))){const address=(match[2].match(/\br\s*=\s*["']([^"']+)["']/i)||[])[1];if(address!==ref)continue;const tag=match[1],attrs=match[2].replace(/\s*\/\s*$/,''),style=(attrs.match(/\bs\s*=\s*["']([^"']+)["']/i)||[])[1],prefix=tag.includes(':')?tag.slice(0,tag.indexOf(':')+1):'',start=match.index,endOpen=cellTag.lastIndex,isEmpty=/\/\s*>$/.test(match[0]);let end=endOpen;if(!isEmpty){const close=xml.indexOf('</'+tag+'>',endOpen);if(close<0)throw Error('La plantilla tiene una celda incompleta.');end=close+tag.length+3}const replacement='<'+tag+' r="'+ref+'"'+(style?' s="'+style+'"':'')+' t="inlineStr"><'+prefix+'is><'+prefix+'t xml:space="preserve">'+xmlEscape(value)+'</'+prefix+'t></'+prefix+'is></'+tag+'>';xml=xml.slice(0,start)+replacement+xml.slice(end);found=true;break}if(!found)throw Error('No se pudo encontrar la celda '+ref+' en la plantilla.')};let profileCompleted=true;try{setCell('B6',name);setCell('F6',email);setCell('A20','CRIADERO: '+name);setCell('I20','CORREO: '+email)}catch(e){profileCompleted=false;xml=await file.async('string')}zip.file('xl/worksheets/sheet1.xml',xml);const blob=await zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Plantilla_CryApp_Registro_Ejemplares.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);status.textContent=profileCompleted?'Plantilla descargada con los datos de tu perfil.':'Plantilla descargada; completa el nombre y correo del perfil manualmente.';status.className='upload-state '+(profileCompleted?'ready':'error')}catch(e){status.textContent=e.message||'No se pudo descargar la plantilla.';status.className='upload-state error'}};
 csv.onchange=async()=>{parsed=[];go.disabled=true;document.getElementById('birdBulkPreview').innerHTML='';try{const f=csv.files?.[0];if(!f)return;if(f.size>2_000_000)throw Error('El CSV supera el límite de 2 MB.');parsed=validateBirdCsvRows(parseBirdCsv(await f.text()));renderBirdCsvPreview(parsed);const bad=parsed.some(r=>r.errors.length);go.disabled=bad||!parsed.length;status.textContent=bad?'Corrige los errores en Excel y vuelve a subir el CSV.':`${parsed.length} ejemplar(es) listo(s) para registrar.`;status.className=bad?'upload-state error':'upload-state ready'}catch(e){status.textContent=e.message;status.className='upload-state error'}};
 go.onclick=async()=>{if(!parsed.length||parsed.some(r=>r.errors.length))return;if(!confirm(`¿Registrar ${parsed.length} ejemplar(es) en CryApp?`))return;go.disabled=true;csv.disabled=true;photos.disabled=true;let made=0,linked=0,photoCount=0;const failed=[];const madeByRow=new Map(),byPlate=new Map((cache.birds||[]).filter(x=>x.plate).map(x=>[x.plate.trim().toLowerCase(),x]));
 try{
  status.textContent='Registrando ejemplares…';status.className='upload-state uploading';
  for(const r of parsed){try{const res=await api('birds.save',{bird:{name:r.name.trim(),plate:r.plate.trim(),plateColor:r.plateColor.trim(),farm:r.farm.trim(),birthDate:r.birthDate,plumage:r.plumage,comb:r.comb,legColor:r.legColor,sex:r.sex,fatherId:'',motherId:''}});if(!res?.birdId)throw Error('la API no devolvió el ID');made++;const b={...r,birdId:res.birdId};madeByRow.set(r.line,b);if(r.plate)byPlate.set(r.plate.trim().toLowerCase(),{...b});}catch(e){failed.push(`Fila ${r.line}: ${e.message}`)}status.textContent=`Registrados ${made} de ${parsed.length}…`}
  for(const r of parsed){const own=madeByRow.get(r.line);if(!own)continue;try{const father=r.fatherPlate?byPlate.get(r.fatherPlate.trim().toLowerCase()):null,mother=r.motherPlate?byPlate.get(r.motherPlate.trim().toLowerCase()):null;if((r.fatherPlate&&!father)||(r.motherPlate&&!mother))throw Error('no se pudo resolver el padre o la madre');if(father?.birdId===own.birdId||mother?.birdId===own.birdId)throw Error('un ejemplar no puede ser su propio progenitor');if(father||mother){await api('birds.save',{bird:{birdId:own.birdId,fatherId:father?.birdId||'',motherId:mother?.birdId||''}});linked++}}catch(e){failed.push(`Linaje fila ${r.line}: ${e.message}`)}}
  const photoFiles=Array.from(photos.files||[]);const photoMap=new Map(photoFiles.map(f=>[f.name.trim().toLowerCase(),f]));
  for(const r of parsed){if(!r.photoFile.trim())continue;const own=madeByRow.get(r.line);if(!own)continue;const f=photoMap.get(r.photoFile.trim().toLowerCase());try{if(!f)throw Error('no se encontró el archivo '+r.photoFile);if(f.size>15*1024*1024)throw Error('la foto supera 15 MB');const up=await api('birds.photo',{birdId:own.birdId,photo:await file64(f)});if(!up?.photoSaved)throw Error('no se pudo guardar la foto');photoCount++}catch(e){failed.push(`Foto fila ${r.line}: ${e.message}`)}}
  clearDataCache();await loadBirds();status.textContent=`Proceso terminado: ${made} creados, ${linked} linajes vinculados y ${photoCount} fotos guardadas.${failed.length?' '+failed.length+' incidencia(s); revisa el detalle.':''}`;status.className=failed.length?'upload-state error':'upload-state ready';if(failed.length)document.getElementById('birdBulkPreview').insertAdjacentHTML('beforeend',`<ul class="bird-bulk-errors">${failed.slice(0,20).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`);else toast('Carga masiva completada');
 }catch(e){status.textContent='La carga se interrumpió: '+e.message+'; se guardaron '+made+' ejemplar(es).';status.className='upload-state error';clearDataCache();await loadBirds()}
 finally{csv.disabled=false;photos.disabled=false;go.disabled=parsed.length===0||parsed.some(r=>r.errors.length);go.textContent='Registrar ejemplares'}
 };
}
function birdAncestorContains(startId,seekId,seen=new Set()){
 if(!startId||seen.has(String(startId)))return false;seen.add(String(startId));
 if(String(startId)===String(seekId))return true;
 const b=(cache.birds||[]).find(x=>String(x.birdId)===String(startId));
 return !!b&&(birdAncestorContains(b.fatherId,seekId,seen)||birdAncestorContains(b.motherId,seekId,seen));
}
function validateBirdParents(bird){
 if(!bird?.birdId)return true;
 if(bird.fatherId&&String(bird.fatherId)===String(bird.birdId))throw Error('Un ejemplar no puede ser su propio padre.');
 if(bird.motherId&&String(bird.motherId)===String(bird.birdId))throw Error('Un ejemplar no puede ser su propia madre.');
 if(bird.fatherId&&birdAncestorContains(bird.fatherId,bird.birdId))throw Error('Ese padre crearía un ciclo genealógico.');
 if(bird.motherId&&birdAncestorContains(bird.motherId,bird.birdId))throw Error('Esa madre crearía un ciclo genealógico.');
 return true;
}
function photoFocusPosition(value){
 const match=/^(100|[0-9]{1,2}),(100|[0-9]{1,2})$/.exec(String(value||''));
 return match?`${Number(match[1])}% ${Number(match[2])}%`:'';
}
function birdEditor(b={}){
  const birdItems=Array.isArray(cache.birds)?cache.birds:[];
  const noPhoto='assets/CryApp_Logo_transparente.png';
  const birdFormEl=document.getElementById('birdForm'); if(!birdFormEl)return;
  const currentStatus=b.status||'activo';
  const statusOptions=Object.entries(BIRD_STATUS_LABELS);
  if(!Object.hasOwn(BIRD_STATUS_LABELS,currentStatus))statusOptions.push([currentStatus,currentStatus]);
  birdFormEl.innerHTML=`<form id="bf" class="formgrid bird-editor-pro"><input type="hidden" name="birdId" value="${esc(b.birdId||'')}"><div class="bird-upload-zone"><div class="photo-preview-shell"><img id="birdPreview" class="photo-preview" src="${esc(b.photoUrl||noPhoto)}" alt="Vista previa del ejemplar"><span class="photo-badge">FOTOGRAFÍA DEL EJEMPLAR</span></div><div class="field"><label>Fotografía del ejemplar</label><input id="birdCameraInput" type="file" accept="image/*" capture="environment" hidden style="display:none!important"><input id="birdGalleryInput" type="file" accept="image/*" hidden style="display:none!important"><div class="actions"><button type="button" id="birdCameraButton">📷 Tomar foto del ejemplar</button><button type="button" class="secondary" id="birdGalleryButton">🖼️ Subir de galería</button></div><small id="photoState" class="upload-state" aria-live="polite">Máximo 15 MB · vista previa inmediata</small></div><details class="bird-focus-editor" id="birdFocusEditor" hidden><summary>Encuadre para el Dashboard</summary><label class="bird-focus-option"><input id="birdFocusEnabled" type="checkbox"> Mostrar un acercamiento</label><div class="bird-focus-preview"><img id="birdFocusPreview" alt="Vista previa del encuadre"></div><label>Izquierda / derecha<input id="birdFocusX" type="range" min="0" max="100" value="50"></label><label>Arriba / abajo<input id="birdFocusY" type="range" min="0" max="100" value="20"></label></details></div><div class="bird-editor-details"><div class="bird-editor-intro"><h3>Identidad del ejemplar</h3><p class="muted">Identifica el ejemplar por número y color de placa. El nombre es opcional.</p></div><div class="bird-editor-fields">${[['plate','Número de placa',100],['plateColor','Color de placa',100],['name','Nombre del ejemplar (opcional)',150],['farm','Traba / Criadero',150]].map(([n,l,max])=>`<div class="field"><label for="birdField-${n}">${l}</label><input id="birdField-${n}" name="${n}" maxlength="${max}" value="${esc(b[n]||'')}" ${(n==='plate'||n==='plateColor')&&(!b.birdId||String(b[n]||'').trim())?'required':''}></div>`).join('')}<h4 class="bird-editor-section">Características</h4><div class="field"><label for="birdStatus">Estado del ave</label><select id="birdStatus" name="status">${statusOptions.map(([value,label])=>`<option value="${esc(value)}"${value===currentStatus?' selected':''}>${esc(label)}</option>`).join('')}</select></div><div class="field birthdate-field"><label>Fecha de nacimiento</label><div class="date-picker-wrap"><input id="birdBirthDate" type="date" name="birthDate" max="${new Date().toISOString().slice(0,10)}" value="${esc(safeDateValue(b.birthDate))}"><button type="button" id="openBirthCalendar" class="date-calendar-btn" title="Abrir calendario">📅</button></div><small class="muted">Toca el calendario para seleccionar la fecha.</small></div><div class="field"><label>Color de plumaje</label><select name="plumage">${birdEditorOptions(BIRD_ENUMS.plumage,birdPlumageAlias(b.plumage))}</select></div><div class="field"><label>Tipo de cresta</label><select name="comb">${birdEditorOptions(BIRD_ENUMS.comb,b.comb)}</select></div><div class="field"><label>Color de patas</label><select name="legColor">${birdEditorOptions(BIRD_ENUMS.legColor,b.legColor)}</select></div><div class="field"><label>Sexo</label><select name="sex"><option ${b.sex==='Gallo'?'selected':''}>Gallo</option><option ${b.sex==='Gallina'?'selected':''}>Gallina</option></select></div><h4 class="bird-editor-section">Linaje</h4><div class="field"><label>Padre</label><select name="fatherId"><option value="">Sin asignar</option>${birdItems.filter(x=>x&&x.birdId!==b.birdId&&((x.isMale&&String(x.status||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')==='recria')||String(x.birdId)===String(b.fatherId||''))).map(x=>`<option value="${esc(x.birdId)}" ${b.fatherId===x.birdId?'selected':''}>${esc(birdIdentity(x))}</option>`).join('')}</select></div><div class="field"><label>Madre</label><select name="motherId"><option value="">Sin asignar</option>${birdItems.filter(x=>x&&x.birdId!==b.birdId&&((/^gallina$/i.test(x.sex||'')&&String(x.status||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')==='recria')||String(x.birdId)===String(b.motherId||''))).map(x=>`<option value="${esc(x.birdId)}" ${b.motherId===x.birdId?'selected':''}>${esc(birdIdentity(x))}</option>`).join('')}</select></div><div class="field"><label>Número de cruce de origen</label><input id="birdCrossNumber" name="crossNumber" value="${esc(b.crossNumber||'')}" readonly><small class="muted">Se asigna automáticamente según el cruce de sus padres.</small></div></div><div class="bird-editor-footer"><button class="bird-save-btn">Guardar ejemplar</button></div></div></form>`;
  const form=document.getElementById('bf');
  const crossNumberInput=document.getElementById('birdCrossNumber');
  const updateCrossNumber=()=>{if(!crossNumberInput)return;const fatherId=form.elements.namedItem('fatherId')?.value||'',motherId=form.elements.namedItem('motherId')?.value||'';const matching=(cache.crosses||[]).filter(x=>String(x.fatherId)===String(fatherId)&&String(x.motherId)===String(motherId)).sort((x,y)=>String(y.crossDate||'').localeCompare(String(x.crossDate||'')));crossNumberInput.value=matching[0]?.crossNumber||''};
  form.elements.namedItem('fatherId')?.addEventListener('change',updateCrossNumber);
  form.elements.namedItem('motherId')?.addEventListener('change',updateCrossNumber);
  const camera=document.getElementById('birdCameraInput');
  const gallery=document.getElementById('birdGalleryInput');
  document.getElementById('birdCameraButton').onclick=()=>camera.click();
  document.getElementById('birdGalleryButton').onclick=()=>gallery.click();
  const preview=document.getElementById('birdPreview');
  const state=document.getElementById('photoState');
  const birthInput=document.getElementById('birdBirthDate');
  const birthBtn=document.getElementById('openBirthCalendar');
  const showBirthPicker=()=>{if(!birthInput)return;try{if(typeof birthInput.showPicker==='function')birthInput.showPicker();else birthInput.focus()}catch(_){birthInput.focus()}};
  if(birthBtn)birthBtn.addEventListener('click',showBirthPicker);
  if(birthInput)birthInput.addEventListener('focus',()=>{try{if(typeof birthInput.showPicker==='function')birthInput.showPicker()}catch(_){}});
  let selectedPhoto=null,previewUrl='';
  const focusEditor=document.getElementById('birdFocusEditor'),focusEnabled=document.getElementById('birdFocusEnabled');
  const focusPreview=document.getElementById('birdFocusPreview'),focusX=document.getElementById('birdFocusX'),focusY=document.getElementById('birdFocusY');
  const oldFocus=photoFocusPosition(b.photoFocus);
  if(oldFocus){[focusX.value,focusY.value]=oldFocus.replaceAll('%','').split(' ');focusEnabled.checked=true}
  const focusValue=()=>focusEnabled.checked?focusX.value+','+focusY.value:null;
  const paintFocus=()=>{
   focusPreview.src=preview.src;
   focusPreview.style.objectFit=focusEnabled.checked?'cover':'contain';
   focusPreview.style.objectPosition=photoFocusPosition(focusValue())||'center';
   focusX.disabled=!focusEnabled.checked;
   focusY.disabled=!focusEnabled.checked;
  };
  focusEditor.hidden=!b.photoUrl;
  for(const control of [focusEnabled,focusX,focusY])control.addEventListener('input',paintFocus);
  if(b.photoUrl)paintFocus();
  let visionVersion=0;
  const detectHead=async(file)=>{
   const version=++visionVersion;
   if(crySubscription.plan!=='premium')return;
   state.textContent='CryAI: detectando cabeza…';
   try{
    const photo=await file64(file,640,0.65);
    if(!photo||photo.base64.length>480000)throw Error('Imagen demasiado grande');
    const result=await api('ai.photoFocus',{photo});
    if(version!==visionVersion||!form.isConnected||selectedPhoto!==file)return;
    const f=result?.focus;
    if(!f||!Number.isFinite(f.x)||!Number.isFinite(f.y)||f.x<0||f.x>100||f.y<0||f.y>100)throw Error('Sin detección');
    focusX.value=String(Math.round(f.x));focusY.value=String(Math.round(f.y));focusEnabled.checked=true;paintFocus();
    state.textContent='✓ Cabeza detectada por CryAI. Puedes ajustar el encuadre.';
   }catch(_){if(version===visionVersion&&form.isConnected)state.textContent='Foto seleccionada. Ajusta el encuadre manualmente si lo necesitas.'}
  };
  for(const control of [focusEnabled,focusX,focusY])control.addEventListener('input',()=>{visionVersion++});
  const choosePhoto=event=>{
    const input=event.currentTarget;
    const file=input.files?.[0];
    input.value='';
    if(!file)return;
    if(previewUrl)URL.revokeObjectURL(previewUrl);
    selectedPhoto=file;
    previewUrl=URL.createObjectURL(file);
    preview.src=previewUrl;
    focusEditor.hidden=false;focusEditor.open=true;focusEnabled.checked=true;
    focusX.value='50';focusY.value='20';paintFocus();
    state.textContent='✓ Foto seleccionada: '+file.name;
    state.className='upload-state ready';
    void detectHead(file);
  };
  camera.addEventListener('change',choosePhoto);
  gallery.addEventListener('change',choosePhoto);
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    visionVersion++;
    const btn=form.querySelector('.bird-save-btn');
    try{
      btn.disabled=true; btn.textContent='Guardando…';
      const d=Object.fromEntries(new FormData(form));
      if(b.birdId&&d.status===currentStatus)delete d.status;
      if((!d.birdId||String(b.plate||'').trim())&&!d.plate.trim())throw Error('Escribe el número de placa.');
      if((!d.birdId||String(b.plateColor||'').trim())&&!d.plateColor.trim())throw Error('Escribe el color de placa.');
      const photo=await file64(selectedPhoto);
      validateBirdParents(d);
      if(!photo&&b.photoUrl)d.photoFocus=focusValue();
      const saved=await api('birds.save',{bird:d});
      if(!saved||!saved.birdId)throw Error('El servidor no devolvió el ID del ejemplar.');
      form.elements.namedItem('birdId').value=saved.birdId;
      if(photo){
        state.textContent='Subiendo fotografía…';state.className='upload-state uploading';
        const up=await api('birds.photo',{birdId:saved.birdId,photo,photoFocus:focusValue()});
        if(!up||up.photoSaved!==true||!up.photoUrl)throw Error((up&&up.message)||'No se pudo guardar la fotografía. Puedes volver a intentarlo.');
        preview.src=up.photoUrl; state.textContent='✓ Fotografía guardada';state.className='upload-state ready';
        toast('Ejemplar y fotografía guardados correctamente');
      }else toast('Ejemplar guardado');
      if(previewUrl)URL.revokeObjectURL(previewUrl);
      clearDataCache(); await birds();
    }catch(x){state.textContent='✕ '+(x?.message||'No se pudo guardar');state.className='upload-state error';toast(x?.message||'No se pudo guardar el ejemplar')}
    finally{btn.disabled=false;btn.textContent='Guardar ejemplar'}
  });
}
let cry280BirdPage=0;
function renderBirdCard(b){
 const id=esc(b.birdId),name=esc(b.name||'');
 const plate=b.plate?'#'+b.plate:'Sin placa';
 const photo=b.photoUrl?`<button type="button" class="bird-photo-btn" data-photo="${esc(b.photoUrl)}" aria-label="Ver foto completa de ${esc(birdIdentity(b))}"><img class="bird-photo" loading="lazy" decoding="async" src="${esc(b.photoUrl)}" onerror="this.closest('.bird-card').classList.add('photo-unavailable');this.closest('button').hidden=true" alt="Foto de ${esc(birdIdentity(b))}"></button>`:'';
 return `<article class="card bird-card${photo?'':' photo-unavailable'}"><div class="bird-card-image">${photo}<div class="bird-card-no-photo"><img src="assets/CryApp_Logo_transparente.png" alt="CryApp"><span>Sin foto</span></div><span class="bird-card-sex">${esc(b.sex||'Ejemplar')}</span></div><div class="body">
  <div class="bird-card-id"><strong>${esc(plate)}</strong>${b.plateColor?`<span title="${esc(b.plateColor)}">${esc(b.plateColor)}</span>`:''}</div>
  <h3 title="${name}">${name||'&nbsp;'}</h3>
  <dl class="bird-card-details"><div><dt>Criadero</dt><dd title="${esc(b.farm||'')}" >${esc(b.farm||'—')}</dd></div><div><dt>Cruce</dt><dd title="${esc(b.crossNumber||'')}" >${esc(b.crossNumber||'—')}</dd></div></dl>
  <div class="bird-card-meta"><span>${esc(birdStatusLabel(b.status))}</span><span>${esc(ageText(b.birthDate))}</span><span>${esc(b.plumage||'Sin plumaje')}</span></div>
  <div class="actions"><button type="button" data-view="${id}">Ver ficha</button><button type="button" class="secondary" data-edit="${id}">Editar</button><button type="button" class="secondary bird-card-delete" data-del="${id}">Eliminar</button></div>
 </div></article>`;
}
async function loadBirds(){try{let x=await api('birds.list');const items=Array.isArray(x?.items)?x.items:[];cache.birds=items;const search=document.getElementById('birdSearch'),list=document.getElementById('birdList');if(!list)return;const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();const sex=document.getElementById('birdSearchSex'),status=document.getElementById('birdSearchStatus'),sort=document.getElementById('birdSearchSort'),clear=document.getElementById('birdSearchClear');let filtered=items;const paint=()=>{const q=normalize(search?.value).replace(/^#/,'');filtered=items.filter(b=>(!q||normalize(b.plate).includes(q)||normalize(b.name).includes(q))&&(!sex?.value||(sex.value==='male'?b.isMale:!b.isMale))&&(!status?.value||normalize(b.status||'activo')===normalize(status.value)));if(sort?.value)filtered.sort((a,b)=>String(a[sort.value]||'').localeCompare(String(b[sort.value]||''),'es',{numeric:true,sensitivity:'base'}));const itemsForPage=filtered;cry280BirdPage=Math.min(cry280BirdPage,Math.max(0,Math.ceil(itemsForPage.length/24)-1));document.getElementById('birdList').innerHTML=itemsForPage.length?`<div class="bird-cards">${itemsForPage.slice(cry280BirdPage*24,(cry280BirdPage+1)*24).map(renderBirdCard).join('')}</div>${itemsForPage.length>24?`<div class="cry280-pages"><button data-cry-page="prev" ${cry280BirdPage===0?'disabled':''}>← Anterior</button><span>Página ${cry280BirdPage+1} de ${Math.ceil(itemsForPage.length/24)} · ${itemsForPage.length} ejemplares</span><button data-cry-page="next" ${cry280BirdPage>=Math.ceil(itemsForPage.length/24)-1?'disabled':''}>Siguiente →</button></div>`:''}` :`<div class="empty">${items.length?'No se encontraron ejemplares.':'No tienes ejemplares todavía.'}</div>`;const count=document.getElementById('birdSearchCount');if(count)count.textContent=filtered.length+' de '+items.length+' ejemplares';};const refresh=()=>{cry280BirdPage=0;paint()};if(search)search.oninput=refresh;for(const el of [sex,status,sort])if(el)el.onchange=refresh;if(clear)clear.onclick=()=>{for(const el of [search,sex,status,sort])if(el)el.value='';refresh();search?.focus()};paint();list.onclick=async e=>{let pg=e.target.closest('[data-cry-page]');if(pg){cry280BirdPage=Math.max(0,Math.min(Math.ceil(filtered.length/24)-1,cry280BirdPage+(pg.dataset.cryPage==='next'?1:-1)));paint();document.getElementById('birdList').scrollIntoView({block:'start',behavior:'auto'});return;}let pb=e.target.closest('[data-photo]');if(pb){openPhoto(pb.dataset.photo);return;}let id=e.target.dataset.view||e.target.dataset.edit||e.target.dataset.del;if(!id)return;let b=cache.birds.find(x=>x.birdId===id);if(e.target.dataset.view){openBirdProfile(b);return}if(e.target.dataset.edit)birdEditor(b);else if(confirm('¿Eliminar este ejemplar?')){let r=await api('birds.delete',{birdId:id});if(r.deleted===false)throw Error('El servidor no confirmó la eliminación');clearDataCache();toast('Ejemplar eliminado del servidor');await loadBirds()}}}catch(e){(()=>{const el=document.getElementById('birdList');if(el)el.textContent=e.message})()}}
let cryV32TreeSelection='';
function birdHistoryEntries(bird,records,crosses,uniquePlate=false){
 const entries=[];
 const add=(title,detail,date)=>{if(detail||date)entries.push({title,detail,date:date||''})};
 add('Registro en CryApp','Ficha creada',bird.createdAt);
 add('Nacimiento',null,bird.birthDate);
 add('Observaciones',bird.notes);
 add('Placa actual',[bird.plate?'#'+bird.plate:'',bird.plateColor].filter(Boolean).join(' · '));
 if(bird.crossNumber&&!crosses.some(c=>c.crossNumber===bird.crossNumber))add('Cruce de origen',bird.crossNumber);
 for(const cross of crosses){
  if(bird.crossNumber&&cross.crossNumber===bird.crossNumber)add('Cruce de origen',cross.crossNumber,cross.crossDate);
  else if(cross.fatherId===bird.birdId||cross.motherId===bird.birdId)add('Cruce registrado',cross.crossNumber,cross.crossDate);
 }
 for(const record of records){
  if(record.birdId===bird.birdId||(!record.birdId&&uniquePlate&&String(record.bird||'').trim()===bird.plate)){
   add(record.type||'Registro de salud',[record.note,record.next?'Próxima dosis '+formatDateDO(record.next):''].filter(Boolean).join(' · '),record.date||record.createdAt);
  }
 }
 return entries.sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0));
}
async function showBirdHistory(modal,bird){
 const panel=modal.querySelector('[data-bird-history]');
 if(!panel)return;
 const token=session?.token;
 const draw=(crosses,error=false)=>{
  if(!modal.isConnected||!token||session?.token!==token)return;
  const uniquePlate=Boolean(bird.plate&&cache.birds.filter(b=>b.plate===bird.plate).length===1);
  const rows=birdHistoryEntries(bird,cryLocked('prohub')?[]:proGet('health'),crosses,uniquePlate);
  panel.innerHTML=rows.length?`<ol class="cry-bird-history-list">${rows.map(row=>`<li><strong>${esc(row.title)}</strong><small>${esc(row.date?formatDateDO(row.date):'Sin fecha')}</small>${row.detail?`<p>${esc(row.detail)}</p>`:''}</li>`).join('')}</ol>`:'<p class="muted">Todavía no hay registros en el historial.</p>';
  if(error)panel.insertAdjacentHTML('beforeend','<p class="muted">No se pudieron cargar los cruces.</p>');
 };
 draw([]);
 if(!cryLocked('prohub')){
  try{const result=await api('crosses.list');draw(Array.isArray(result.items)?result.items:[])}
  catch{draw([],true)}
 }
}
function openBirdFromQr(){
 const id=new URLSearchParams(location.hash.slice(1)).get('ejemplar');
 if(!id)return false;
 const token=session?.token;
 if(!token)return false;
 route('birds').then(async()=>{
  try{
   const item=await api('birds.get',{birdId:id});
   if(session?.token!==token||current!=='birds')return;
   openBirdProfile(item,true);
  }catch(error){if(session?.token===token)toast(error.message||'No se pudo abrir el ejemplar')}
 });
 return true;
}
function openBirdProfile(b,showHistory=false){if(!b)return;document.getElementById('cryBirdProfile')?.remove();const f=(cache.birds||[]).find(x=>String(x.birdId)===String(b.fatherId)),m=(cache.birds||[]).find(x=>String(x.birdId)===String(b.motherId));const offspring=(cache.birds||[]).filter(x=>String(x.fatherId||'')===String(b.birdId)||String(x.motherId||'')===String(b.birdId));let modal=document.createElement('div');modal.id='cryBirdProfile';modal.className='bird-profile-modal';modal.innerHTML=`<section class="bird-profile-sheet"><button class="bird-profile-x">×</button><div class="bird-profile-cover"><div class="bird-profile-photo"><img src="${esc(b.photoUrl||'assets/CryApp_Logo_transparente.png')}" onerror="this.src='assets/CryApp_Logo_transparente.png'"></div><div class="bird-profile-title"><span class="eyebrow">FICHA CRYAPP</span><h1>${esc(birdIdentity(b))}</h1><p>${esc(b.farm||session?.user?.farmName||'Criadero CryApp')}</p><div><span class="pill">${esc(b.sex||'Ejemplar')}</span><span class="pill">Placa ${esc(b.plate||'—')}</span><span class="pill">${esc(birdStatusLabel(b.status))}</span></div></div></div><div class="bird-profile-stats"><div><small>Edad</small><b>${ageText(b.birthDate)}</b></div><div><small>Plumaje</small><b>${esc(b.plumage||'—')}</b></div><div><small>Cresta</small><b>${esc(b.comb||'—')}</b></div><div><small>Patas</small><b>${esc(b.legColor||b.legsColor||'—')}</b></div></div><div class="bird-profile-lineage"><div><small>NÚMERO DE CRUCE</small><b>${esc(b.crossNumber||'No asignado')}</b></div><div><small>PADRE</small><b>${esc(f?.name||f?.plate||'No registrado')}</b></div><div><small>MADRE</small><b>${esc(m?.name||m?.plate||'No registrada')}</b></div></div><div class="cry32-descendants"><div class="cry32-section-head"><strong>Descendientes registrados</strong><span>${offspring.length} ejemplar${offspring.length===1?'':'es'}</span></div><div class="cry32-offspring">${offspring.length?offspring.map(x=>`<button class="cry32-child" data-child-bird="${esc(x.birdId)}"><img src="${esc(x.photoUrl||'assets/CryApp_Logo_transparente.png')}" alt="" loading="lazy"><span><b>${esc(birdIdentity(x))}</b><small>${esc(x.plate||'Sin placa')}</small></span><span aria-hidden="true">›</span></button>`).join(''):'<p class="muted">No hay descendientes vinculados a este ejemplar.</p>'}</div></div><details class="cry-bird-history" ${showHistory?'open':''}><summary>Historial del ejemplar</summary><div data-bird-history aria-live="polite"></div><button class="secondary" type="button" data-history-gallery>Ver galería</button><button class="secondary" type="button" data-history-qr>Ver código QR</button></details><div class="bird-profile-actions"><button data-bp="genealogy">Ver Pedigree</button><button data-bp="familytree">🌳 Ver Árbol</button><button data-bp="prohub">Ver Centro PRO</button><button class="secondary" data-edit-bird="${esc(b.birdId)}">Editar ficha</button></div></section>`;document.body.appendChild(modal);const history=modal.querySelector('.cry-bird-history');history.addEventListener('toggle',()=>{if(history.open&&!history.dataset.loaded){history.dataset.loaded='1';showBirdHistory(modal,b)}});if(showHistory){history.dataset.loaded='1';showBirdHistory(modal,b);history.scrollIntoView({block:'start'})}modal.querySelector('[data-history-gallery]').onclick=()=>cry260Gallery(b.birdId);modal.querySelector('[data-history-qr]').onclick=()=>cry260OpenQR(b.birdId);modal.querySelector('.bird-profile-x').onclick=()=>modal.remove();modal.onclick=e=>{if(e.target===modal)modal.remove();let child=e.target.closest('[data-child-bird]');if(child){let next=(cache.birds||[]).find(x=>String(x.birdId)===child.dataset.childBird);if(next)openBirdProfile(next);return}let r=e.target.closest('[data-bp]');if(r){cryV32TreeSelection=String(b.birdId);modal.remove();route(r.dataset.bp)}let ed=e.target.closest('[data-edit-bird]');if(ed){modal.remove();route('birds').then(()=>birdEditor(cache.birds.find(x=>x.birdId===ed.dataset.editBird)))}}}
function birdSearchTerms(value){
 return String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
}
function matchesBirdSearch(bird,query){
 const fields=birdSearchTerms([bird.name,bird.plate,bird.plateColor,bird.farm,bird.crossNumber].join(' '));
 return query.every(term=>fields.some(word=>word.startsWith(term)));
}
async function openGlobalSearch(){document.getElementById('cryGlobalSearch')?.remove();let modal=document.createElement('div');modal.id='cryGlobalSearch';modal.className='global-search-modal';modal.innerHTML=`<section class="global-search-box"><div class="global-search-head"><span>⌕</span><input id="globalSearchInput" placeholder="Buscar por placa y color, usuario o publicación…" autofocus><button id="globalSearchClose">×</button></div><div id="globalSearchResults">${skeletonCards(3)}</div></section>`;document.body.appendChild(modal);const input=document.getElementById('globalSearchInput'),results=document.getElementById('globalSearchResults');document.getElementById('globalSearchClose').onclick=()=>modal.remove();modal.onclick=e=>{if(e.target===modal)modal.remove()};let birds=cache.birds||[];if(!birds.length)try{birds=(await api('birds.list')).items||[];cache.birds=birds}catch{}let contacts=[];try{contacts=(await api('messages.contacts')).items||[]}catch{}let market=[];try{market=(await api('market.feed')).items||[]}catch{}function paint(){let q=(input.value||'').trim().toLowerCase();if(!q){results.innerHTML='<div class="global-search-tip">Escribe para buscar en toda CryApp.</div>';return}const terms=birdSearchTerms(q);let br=terms.length?birds.filter(x=>matchesBirdSearch(x,terms)).slice(0,6):[];let co=contacts.filter(x=>((x.name||'')+' '+(x.farmName||'')+' '+(x.email||'')).toLowerCase().includes(q)).slice(0,5),ma=market.filter(x=>((x.title||'')+' '+(x.sellerName||'')+' '+(x.farmName||'')).toLowerCase().includes(q)).slice(0,5);results.innerHTML=`${br.length?'<h4>Ejemplares</h4>'+br.map(b=>`<button class="global-result" data-bird="${esc(b.birdId)}"><img src="${esc(b.photoUrl||'assets/CryApp_Logo_transparente.png')}"><span><b>${esc(birdIdentity(b))}</b><small>Placa ${esc(b.plate||'—')} · ${esc(b.farm||'')}${b.crossNumber?' · Cruce '+esc(b.crossNumber):''}</small></span></button>`).join(''):''}${co.length?'<h4>Usuarios</h4>'+co.map(u=>`<button class="global-result" data-user="${esc(u.userId)}">${avatarMarkup(u)}<span><b>${esc(u.name||u.email)}</b><small>${esc(u.farmName||u.email||'')}</small></span></button>`).join(''):''}${ma.length?'<h4>Marketplace</h4>'+ma.map(v=>`<button class="global-result" data-market="1"><span class="global-market-icon">◆</span><span><b>${esc(v.title||'Publicación')}</b><small>${esc(v.sellerName||v.farmName||'CryApp Market')}</small></span></button>`).join(''):''}${!br.length&&!co.length&&!ma.length?'<div class="empty">No encontramos resultados.</div>':''}`;results.querySelectorAll('[data-bird]').forEach(x=>x.onclick=()=>{let b=birds.find(y=>y.birdId===x.dataset.bird);modal.remove();openBirdProfile(b)});results.querySelectorAll('[data-user]').forEach(x=>x.onclick=()=>{localStorage.setItem('cryapp_open_peer',x.dataset.user);modal.remove();route('messages')});results.querySelectorAll('[data-market]').forEach(x=>x.onclick=()=>{modal.remove();route('market')})}input.oninput=paint;input.focus();paint()}
function birdFull(b){
 if(!b)return null;
 let local=cache.birds.find(x=>x.birdId&&b.birdId&&x.birdId===b.birdId);
 return local?{...b,...local}:b;
}
function pedigreeBirdPhoto(b){b=birdFull(b);return b?.photoUrl||'assets/CryApp_Logo_transparente.png'}
function birdMini(b,label=''){
 b=birdFull(b);
 if(!b)return `<div class="pedigree-card missing"><span>${label||'Sin registro'}</span><b>Sin asignar</b><small>Puedes asignarlo editando el ejemplar.</small></div>`;
 return `<article class="pedigree-card"><div class="pedigree-photo"><img loading="lazy" decoding="async" src="${esc(pedigreeBirdPhoto(b))}" alt="${esc(birdIdentity(b))}"></div><div><span>${esc(label)}</span><b>${esc(birdIdentity(b))}</b><small>${esc(b.sex||'')} ${b.plate?'• Placa '+esc(b.plate):''}</small><small>${b.plumage?'Plumaje: '+esc(b.plumage):''}</small><small>${b.crossNumber?'Cruce: '+esc(b.crossNumber):''}</small></div></article>`
}

// CryApp V1.7.5 — recorte transparente local para Pedigree Trofeo.
// Se procesa en el navegador y se guarda en IndexedDB; la foto original nunca se reemplaza.
const CUTOUT_DB='cryapp_pedigree_cutouts_v1';
function cutoutDb(){return new Promise((ok,no)=>{let q=indexedDB.open(CUTOUT_DB,1);q.onupgradeneeded=()=>q.result.createObjectStore('cutouts');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)})}
async function getCutout(id){try{let db=await cutoutDb();return await new Promise((ok,no)=>{let q=db.transaction('cutouts').objectStore('cutouts').get(id);q.onsuccess=()=>ok(q.result||null);q.onerror=()=>no(q.error)})}catch{return null}}
async function putCutout(id,blob){try{let db=await cutoutDb();await new Promise((ok,no)=>{let q=db.transaction('cutouts','readwrite').objectStore('cutouts').put(blob,id);q.onsuccess=()=>ok();q.onerror=()=>no(q.error)})}catch{}}
async function ensurePedigreeCutout(bird){
 bird=birdFull(bird); if(!bird?.birdId||!bird?.photoUrl)return null;
 let old=await getCutout(bird.birdId); if(old)return URL.createObjectURL(old);
 try{
   const mod=await import('https://esm.sh/@imgly/background-removal@1.7.0');
   const removeBackground=mod.removeBackground||mod.default;
   if(typeof removeBackground!=='function')throw Error('Motor de recorte no disponible');
   const blob=await removeBackground(bird.photoUrl,{output:{format:'image/png',quality:1}});
   await putCutout(bird.birdId,blob); return URL.createObjectURL(blob);
 }catch(e){console.warn('CryApp: recorte automático no disponible',e);return null}
}
async function enhanceTrophyCutout(bird){
 try{
   const id=String(bird?.birdId||'');
   const img=[...document.querySelectorAll('.hped-trophy-bird')].find(el=>String(el.dataset?.birdId||'')===id);
   const st=document.querySelector('.hped-cutout-status');
   if(!img)return;
   const original=birdPhoto(bird);
   if(st)st.textContent='Preparando recorte transparente…';
   let src=null;
   try{src=await ensurePedigreeCutout(bird)}catch(e){console.warn('CryApp: recorte omitido',e)}
   if(src){img.src=src;img.classList.add('transparent-ready');img.classList.remove('original-photo');if(st)st.textContent='Ejemplar integrado al escenario';}
   else{img.src=original;img.classList.remove('transparent-ready');img.classList.add('original-photo');if(st)st.textContent='Foto original ajustada al pedestal';}
 }catch(e){
   console.warn('CryApp: presentación segura del pedigree',e);
   const st=document.querySelector('.hped-cutout-status');if(st)st.textContent='Foto original lista';
 }
}

function pedigreeNode(b,label='',kind='relative'){
 b=birdFull(b);
 if(!b)return `<article class="hped-node hped-missing ${kind}"><div class="hped-avatar hped-placeholder">＋</div><div><span>${esc(label||'Sin registro')}</span><b>Sin asignar</b><small>Sin información</small></div></article>`;
 let meta=[b.sex,b.plate?('Placa '+b.plate):'',b.plumage].filter(Boolean).join(' · ');
 return `<article class="hped-node ${kind}"><div class="hped-avatar"><img loading="lazy" decoding="async" src="${esc(pedigreeBirdPhoto(b))}" alt="${esc(b.name||label)}" onerror="this.src='assets/CryApp_Logo_transparente.png'"></div><div><span>${esc(label)}</span><b>${esc(birdIdentity(b))}</b><small>${esc(meta||'Ejemplar registrado')}</small></div></article>`;
}
async function hydratePedigreeMarking(bird){
 const panel=document.getElementById('chickMarkPanel');
 const form=document.getElementById('chickMarkForm');
 if(!panel||!form||panel.dataset.birdId!==String(bird.birdId))return;
 const status=document.getElementById('chickMarkStatus');
 const submit=form.querySelector('button[type="submit"]');
 const boxes=[...form.querySelectorAll('input[name="locations"]')];
 const selected=()=>boxes.filter(box=>box.checked).map(box=>box.value);
 const paint=()=>{
  const active=new Set(selected());
  panel.querySelectorAll('[data-mark-location]').forEach(marker=>marker.classList.toggle('is-selected',active.has(marker.dataset.markLocation)));
 };
 boxes.forEach(box=>box.addEventListener('change',paint));
 form.onsubmit=async e=>{
  e.preventDefault();
  if(submit.disabled)return;
  const locations=selected();
  if(!locations.length){status.textContent='Selecciona al menos una ubicación de la marca.';return}
  const fields=Object.fromEntries(new FormData(form));
  delete fields.locations;
  const item={...fields,locations};
  submit.disabled=true;
  status.textContent='Guardando…';
  try{
   await api('pedigree.marks.save',{birdId:bird.birdId,item});
   status.textContent='Datos guardados. Puedes editarlos y volver a guardar.';
  }catch(error){status.textContent='No se pudo guardar: '+error.message}
  finally{submit.disabled=false}
 };
 try{
  const {item:saved}=await api('pedigree.marks.get',{birdId:bird.birdId});
  if(!panel.isConnected)return;
  const parentPlate=side=>{
   const linked=(cache.birds||[]).find(candidate=>String(candidate.birdId)===String(bird[side+'Id']));
   return birdFull(linked||bird[side])?.plate||'';
  };
  const defaults={chickPlate:bird.plate||'',fatherPlate:parentPlate('father'),motherPlate:parentPlate('mother'),line:bird.farm||bird.breed||'',markShape:'Punto',markColor:'Rojo'};
  for(const key of Object.keys(defaults))form.elements[key].value=saved?.[key]??defaults[key];
  const legacyLocations={'Pata izquierda':['Pata izquierda adentro','Pata izquierda afuera'],'Pata derecha':['Pata derecha adentro','Pata derecha afuera']};
  const restored=Array.isArray(saved?.locations)?saved.locations:(legacyLocations[saved?.location]??[saved?.location]);
  boxes.forEach(box=>box.checked=restored.includes(box.value));
  paint();
  submit.disabled=false;
  status.textContent=saved?'Datos guardados. Puedes editarlos y volver a guardar.':'Completa los valores y guarda la identificación.';
 }catch(error){status.textContent='No se pudo cargar la identificación: '+error.message}
}
function buildPedigreeTree(birds,id){
 const byId=new Map(birds.filter(b=>b?.birdId).map(b=>[String(b.birdId),b]));
 function walk(id,depth,seen){
  if(!id||seen.has(String(id)))return null;
  const b=byId.get(String(id));if(!b)return null;
  const next=new Set(seen);next.add(String(id));
  return {...b,father:depth?walk(b.fatherId,depth-1,next):null,mother:depth?walk(b.motherId,depth-1,next):null};
 }
 return walk(id,2,new Set());
}
function renderHorizontalPedigree(t){
 if(!t)return '<div class="empty">No hay información genealógica registrada.</div>';
 t=Object.hasOwn(t,'father')?t:(buildPedigreeTree(cache.birds,t.birdId)||t);let f=t.father,m=t.mother,pf=f?.father,pm=f?.mother,mf=m?.father,mm=m?.mother;
 let birth=formatDateDO(t.birthDate);
 const node=(b,l)=>b?`<div class="cert-node"><span>${esc(l)}</span><b>${esc(birdIdentity(b))}</b><small>${b.plate?'#'+esc(b.plate):''}</small></div>`:`<div class="cert-node missing"><span>${esc(l)}</span><b>Sin asignar</b></div>`;
 return `<section class="pedigree-cert-pro" id="pedigreeCertificate">
 <header><div><span>CERTIFICADO DE PEDIGREE</span><h2>CRYAPP • ${esc(t.farm||session?.user?.farmName||'CRIADERO')}</h2></div><div class="cert-actions"><button class="secondary" onclick="document.documentElement.requestFullscreen?.()">Pantalla completa</button><button class="secondary tree-view-btn" onclick="route('familytree')">🌳 Ver árbol</button><button onclick="window.print()">Imprimir / PDF</button></div></header>
 <div class="cert-scene">
  <div class="cert-bird-zone"><div class="cert-logo">CRYAPP PEDIGREE</div><img class="cert-main-bird" src="${esc(pedigreeBirdPhoto(t))}" alt="${esc(t.name||'Ejemplar')}"><div class="cert-pedestal"><i></i><strong>${esc(t.plate?'#'+t.plate:(t.name||'EJEMPLAR'))}</strong></div></div>
  <div class="cert-family"><h3>LINaje DEL EJEMPLAR</h3><div class="cert-lineage"><div class="cert-gen">${node(f,'PADRE')}${node(m,'MADRE')}</div><div class="cert-gen">${node(pf,'ABUELO PATERNO')}${node(pm,'ABUELA PATERNA')}${node(mf,'ABUELO MATERNO')}${node(mm,'ABUELA MATERNA')}</div></div>
   <div class="cert-data"><h3>DATOS DEL EJEMPLAR</h3><div><span>Nombre</span><b>${esc(t.name||'—')}</b></div><div><span>Placa</span><b>${esc(t.plate||'—')}</b></div><div><span>Nacimiento</span><b>${esc(birth)}</b></div><div><span>Sexo</span><b>${esc(t.sex||'—')}</b></div><div><span>Plumaje</span><b>${esc(t.plumage||'—')}</b></div><div><span>Cresta</span><b>${esc(t.comb||'—')}</b></div><div><span>Patas</span><b>${esc(t.legColor||'—')}</b></div></div>
   <section class="cert-chick-mark" id="chickMarkPanel" data-bird-id="${esc(t.birdId||'')}">
    <div class="chick-mark-head"><div><span class="chick-mark-eyebrow">IDENTIFICACIÓN Y MARCACIÓN</span><h3>Identificación de pollitos</h3><small>Marca únicamente las patas o la nariz. Las alas quedan fuera.</small></div></div>
    <div class="chick-mark-diagram" aria-label="Diagrama de ubicaciones de la marca corporal">
     <div class="chick-mark-photo"><img src="assets/chick-marking.webp" alt="Pollito de frente con las patas y la nariz visibles" loading="lazy"><span class="chick-mark-target" data-mark-location="Nariz izquierda" style="left:49%;top:30%"></span><span class="chick-mark-target" data-mark-location="Nariz derecha" style="left:51%;top:30%"></span><span class="chick-mark-target" data-mark-location="Pata izquierda adentro" style="left:43%;top:88.5%"></span><span class="chick-mark-target" data-mark-location="Pata izquierda afuera" style="left:39.5%;top:88.5%"></span><span class="chick-mark-target" data-mark-location="Pata derecha adentro" style="left:56.5%;top:88.5%"></span><span class="chick-mark-target" data-mark-location="Pata derecha afuera" style="left:60%;top:88.5%"></span></div><small>Los puntos rojos muestran todas las marcas seleccionadas.</small>
    </div>
    <form id="chickMarkForm" class="chick-mark-form">
     <label>Placa del pollito<input name="chickPlate" maxlength="120" placeholder="Ej.: 624"></label>
     <label>Placa del padre<input name="fatherPlate" maxlength="120" placeholder="Placa del padre"></label>
     <label>Placa de la madre<input name="motherPlate" maxlength="120" placeholder="Placa de la madre"></label>
     <label>Línea / criadero<input name="line" maxlength="120" placeholder="Línea o criadero"></label>
     <fieldset class="chick-mark-location-group"><legend>Ubicación de la marca <small>(puedes combinar varias)</small></legend><label><input type="checkbox" name="locations" value="Pata derecha adentro"> Pata derecha adentro</label><label><input type="checkbox" name="locations" value="Pata derecha afuera"> Pata derecha afuera</label><label><input type="checkbox" name="locations" value="Pata izquierda adentro"> Pata izquierda adentro</label><label><input type="checkbox" name="locations" value="Pata izquierda afuera"> Pata izquierda afuera</label><label><input type="checkbox" name="locations" value="Nariz derecha"> Nariz derecha</label><label><input type="checkbox" name="locations" value="Nariz izquierda"> Nariz izquierda</label></fieldset>
     <label>Tipo de marca<select name="markShape"><option>Punto</option><option>Línea</option><option>Anillo</option><option>Triángulo</option><option>Color de plumón</option><option>Otra</option></select></label>
     <label>Color de la marca<select name="markColor"><option>Rojo</option><option>Azul</option><option>Verde</option><option>Negro</option><option>Blanco</option><option>Amarillo</option><option>Otro</option></select></label>
     <div class="chick-mark-actions"><button type="submit" disabled>Guardar identificación</button><small id="chickMarkStatus" aria-live="polite">Los datos se guardan en tu cuenta.</small></div>
    </form>
   </section>
  </div>
 </div></section>`;
}

function cryTreeBirdById(id){return (cache.birds||[]).find(b=>String(b.birdId)===String(id))||null}
function cryTreeParent(b,side){if(!b)return null;return cryTreeBirdById(side==='father'?b.fatherId:b.motherId)}
function autoTreeCard(b,label,depth=0){
 if(!b)return `<article class="cry-tree-card missing"><div class="cry-tree-empty-icon">?</div><div><span>${esc(label)}</span><b>Sin registrar</b><small>Asigna padre o madre desde Ejemplares</small></div></article>`;
 return `<article class="cry-tree-card" data-tree-bird="${esc(b.birdId)}"><div class="cry-tree-photo"><img loading="lazy" decoding="async" src="${esc(pedigreeBirdPhoto(b))}" alt="${esc(birdIdentity(b))}" onerror="this.src='assets/CryApp_Logo_transparente.png'"></div><div><span>${esc(label)}</span><b>${esc(birdIdentity(b))}</b><small>${b.plate?'Placa '+esc(b.plate):'Sin placa'} · ${esc(b.sex||'')}</small><small>${esc(b.farm||'')}</small></div></article>`;
}
function autoTreeBranch(b,label,depth=0,maxDepth=4,path=new Set()){
 const id=b?.birdId?String(b.birdId):'';
 if(id&&path.has(id))return `<div class="cry-tree-branch level-${depth}"><article class="cry-tree-card missing"><div class="cry-tree-empty-icon">!</div><div><span>${esc(label)}</span><b>Ciclo detectado</b><small>Revisa Padre/Madre en Ejemplares</small></div></article></div>`;
 const next=new Set(path);if(id)next.add(id);
 const card=autoTreeCard(b,label,depth);
 if(depth>=maxDepth||!b)return `<div class="cry-tree-branch level-${depth}">${card}</div>`;
 return `<div class="cry-tree-branch level-${depth}">${card}<div class="cry-tree-children">${autoTreeBranch(cryTreeParent(b,'father'),'PADRE',depth+1,maxDepth,next)}${autoTreeBranch(cryTreeParent(b,'mother'),'MADRE',depth+1,maxDepth,next)}</div></div>`;
}
function renderAutoTree(root,maxDepth=4){return autoTreeBranch(root,'EJEMPLAR PRINCIPAL',0,maxDepth,new Set())}
async function familytree(){
 let cached=cache.birds.length?cache.birds:(()=>{try{return JSON.parse(localStorage.getItem('crycache_birds.list')||'{}').v?.items||[]}catch{return[]}})();
 contentEl.innerHTML=`<div class="panel familytree-page"><div class="genealogy-head"><div><span class="eyebrow">CRYAPP • GENEALOGÍA AUTOMÁTICA</span><h3>Árbol Genealógico</h3><p class="muted">El árbol se construye automáticamente con Padre y Madre registrados en la ficha de cada ejemplar.</p></div><button onclick="route('birds')">＋ Registrar / editar ejemplar</button></div><div class="familytree-controls"><div class="field"><label>Ejemplar principal</label><select id="autoTreeBird"><option value="">Selecciona un ejemplar</option>${cached.map(b=>`<option value="${esc(b.birdId)}">${esc(birdIdentity(b))} · ${esc(b.sex||'')}</option>`).join('')}</select></div><div class="field"><label>Generaciones</label><select id="autoTreeDepth"><option value="2">2 generaciones</option><option value="3">3 generaciones</option><option value="4" selected>4 generaciones</option><option value="5">5 generaciones</option></select></div><div class="auto-tree-actions"><button class="secondary" id="autoTreeMinus">−</button><b id="autoTreeZoomLabel">100%</b><button class="secondary" id="autoTreePlus">＋</button><button class="secondary" id="autoTreeCenter">Centrar</button><button class="secondary" id="autoTreeFull">Pantalla completa</button><button id="autoTreePrint">Imprimir / PDF</button></div></div><div class="auto-tree-note"><b>Automático:</b> para cambiar el linaje, edita el ejemplar y selecciona Padre/Madre. No se modifica desde el árbol.</div><div class="cry-tree-viewport familytree-viewport" id="autoTreeViewport"><div class="cry-tree-canvas" id="autoTreeCanvas"><div class="genealogy-empty"><img src="${ICON.genealogy}"><b>Selecciona un ejemplar</b><span>CryApp recorrerá automáticamente sus padres, abuelos y generaciones registradas.</span></div></div></div></div>`;
 const sel=document.getElementById('autoTreeBird'),dep=document.getElementById('autoTreeDepth'),canvas=document.getElementById('autoTreeCanvas'),vp=document.getElementById('autoTreeViewport'),zl=document.getElementById('autoTreeZoomLabel');if(!sel||!dep||!canvas||!vp)return;
 document.getElementById('autoTreePrint').onclick=async()=>{if(!sel.value){toast('Selecciona un ejemplar');return}const imgs=[...canvas.querySelectorAll('img')];imgs.forEach(img=>img.loading='eager');await Promise.all(imgs.map(img=>img.decode?.().catch(()=>{})||Promise.resolve()));const root=canvas.firstElementChild;if(!root)return;const scale=Math.min(1,1020/Math.max(1,root.offsetWidth),650/Math.max(1,root.offsetHeight));canvas.style.setProperty('--tree-print-scale',String(scale));window.print()};
 let zoom=1;const apply=()=>{canvas.style.transform=`scale(${zoom})`;if(zl)zl.textContent=Math.round(zoom*100)+'%'};
 const draw=()=>{let b=cryTreeBirdById(sel.value);canvas.innerHTML=b?renderAutoTree(b,Number(dep.value)||4):`<div class="genealogy-empty"><img src="${ICON.genealogy}"><b>Selecciona un ejemplar</b><span>El árbol se crea desde los vínculos Padre/Madre.</span></div>`;setTimeout(()=>{vp.scrollLeft=Math.max(0,(vp.scrollWidth-vp.clientWidth)/2);vp.scrollTop=0},30)};
 canvas.addEventListener('click',e=>{const card=e.target.closest('[data-tree-bird]');if(card){const bird=cryTreeBirdById(card.dataset.treeBird);if(bird)openBirdProfile(bird)}});sel.onchange=draw;dep.onchange=draw;document.getElementById('autoTreePlus').onclick=()=>{zoom=Math.min(1.6,zoom+.1);apply()};document.getElementById('autoTreeMinus').onclick=()=>{zoom=Math.max(.5,zoom-.1);apply()};document.getElementById('autoTreeCenter').onclick=()=>{zoom=1;apply();vp.scrollLeft=Math.max(0,(vp.scrollWidth-vp.clientWidth)/2);vp.scrollTop=0};document.getElementById('autoTreeFull').onclick=()=>document.querySelector('.familytree-page')?.requestFullscreen?.();
 let dragging=false,sx=0,sy=0,sl=0,st=0;vp.addEventListener('pointerdown',e=>{if(e.target.closest('button,select'))return;dragging=true;sx=e.clientX;sy=e.clientY;sl=vp.scrollLeft;st=vp.scrollTop;vp.setPointerCapture?.(e.pointerId);vp.classList.add('dragging')});vp.addEventListener('pointermove',e=>{if(!dragging)return;vp.scrollLeft=sl-(e.clientX-sx);vp.scrollTop=st-(e.clientY-sy)});const end=()=>{dragging=false;vp.classList.remove('dragging')};vp.addEventListener('pointerup',end);vp.addEventListener('pointercancel',end);
 try{let x=await api('birds.list');cache.birds=Array.isArray(x.items)?x.items:[];sel.innerHTML='<option value="">Selecciona un ejemplar</option>'+cache.birds.map(b=>`<option value="${esc(b.birdId)}">${esc(birdIdentity(b))} · ${esc(b.sex||'')}</option>`).join('');if(cryV32TreeSelection){sel.value=cryV32TreeSelection;cryV32TreeSelection='';draw()}}catch(e){toast('Se muestran los ejemplares disponibles en caché')}
}

async function genealogy(){if(cryLocked('genealogy')){cryLockScreen('genealogy');return;}
 let cached=cache.birds.length?cache.birds:(()=>{try{return JSON.parse(localStorage.getItem('crycache_birds.list')||'{}').v?.items||[]}catch{return[]}})();
 contentEl.innerHTML=`<div class="panel genealogy-pro"><div class="genealogy-head"><div><span class="eyebrow">GENEALOGÍA</span><h3>Pedigrí horizontal</h3><p class="muted">Selecciona un ejemplar. CryApp construirá una sola lámina desde el ejemplar hasta sus bisabuelos.</p></div><button onclick="route('birds')">＋ Registrar / editar ave</button></div><div class="bird-picker"><label>Ejemplar principal</label><select id="treeBird" class="select-bird"><option value="">Selecciona un ejemplar</option>${cached.map(b=>`<option value="${b.birdId}">${esc(birdIdentity(b))} · ${esc(b.sex||'')}</option>`).join('')}</select></div><div id="treeArea" class="genealogy-empty"><img src="${ICON.genealogy}"><b>Selecciona un ejemplar</b><span>La lámina de pedigree aparecerá aquí.</span></div></div>`;
 async function hydrate(){try{let x=await api('birds.list');cache.birds=x.items;if(!cached.length){treeBird.innerHTML='<option value="">Selecciona un ejemplar</option>'+x.items.map(b=>`<option value="${b.birdId}">${esc(birdIdentity(b))} · ${esc(b.sex||'')}</option>`).join('')}}catch(e){toast(e.message)}} hydrate();
 const treeBird=document.getElementById('treeBird'),treeArea=document.getElementById('treeArea'); if(!treeBird||!treeArea)return;
 treeBird.onchange=async()=>{
  const birdId=treeBird.value;
  if(!birdId){treeArea.className='genealogy-empty';treeArea.innerHTML=`<img src="${ICON.genealogy}"><b>Selecciona un ejemplar</b><span>La lámina de pedigree aparecerá aquí.</span>`;return}
  const cachedBird=cache.birds.find(x=>x.birdId===birdId)||cached.find(x=>x.birdId===birdId);
  treeArea.className='';
  treeArea.innerHTML='<div class="tree-loading"><span></span>Cargando ejemplar…</div>';
  let bird=cachedBird;
  try{bird=(await api('genealogy.tree',{birdId})).tree||cachedBird}
  catch(error){
   if(!treeArea.isConnected||treeBird.value!==birdId)return;
   if(!bird){treeArea.innerHTML='<div class="empty">'+esc(error.message)+'</div>';return}
   toast('Se mostró la información disponible. '+error.message);
  }
  if(!treeArea.isConnected||treeBird.value!==birdId)return;
  treeArea.innerHTML=renderHorizontalPedigree(bird);
  if(bird){enhanceTrophyCutout(bird);await hydratePedigreeMarking(birdFull(bird))}
 };
}
async function events(){let bs=(await api('birds.list')).items;const eligibleBirds=bs.filter(b=>b.isMale&&String(b.status).trim().toLowerCase()==='activo');contentEl.innerHTML=`<div class="panel"><div class="toolbar"><h3>Eventos y combates</h3><button id="addEvent">+ Registrar evento</button></div><div id="eventForm"></div><div id="eventArea"></div></div>`;addEvent.onclick=()=>{eventForm.innerHTML=`<form id="ef" class="formgrid"><div class="field"><label for="eventBird">Ejemplar</label><select id="eventBird" name="birdId" required ${eligibleBirds.length?'':'disabled'}>${eligibleBirds.length?eligibleBirds.map(b=>`<option value="${esc(b.birdId)}">${esc(birdIdentity(b))}</option>`).join(''):'<option value="">No hay ejemplares machos activos</option>'}</select></div><div class="field"><label>Fecha</label><input type="date" name="date"></div><div class="field"><label>Lugar</label><input name="place"></div><div class="field"><label>Resultado</label><select name="result"><option>Victoria</option><option>Derrota</option><option>Empate</option></select></div><div class="field"><label>Tiempo</label><input name="duration"></div><div class="field"><label>Monto</label><input type="number" step="0.01" name="amount"></div><button ${eligibleBirds.length?'':'disabled'}>Guardar</button></form>`;ef.onsubmit=async e=>{e.preventDefault();if(!eligibleBirds.length)return;await api('events.save',{event:Object.fromEntries(new FormData(ef))});toast('Evento guardado');events()}};let x=await api('events.list');eventArea.innerHTML=x.items.length?`<table class="table"><tr><th>Fecha</th><th>Ejemplar</th><th>Lugar</th><th>Resultado</th><th></th></tr>${x.items.map(v=>`<tr><td>${esc(v.date)}</td><td>${esc(bs.find(b=>b.birdId===v.birdId)?.name||'')}</td><td>${esc(v.place)}</td><td>${esc(v.result)}</td><td><button class="danger" data-id="${v.eventId}">Eliminar</button></td></tr>`).join('')}</table>`:'<div class="empty">Sin eventos.</div>';eventArea.onclick=async e=>{if(e.target.dataset.id&&confirm('¿Eliminar evento?')){await api('events.delete',{eventId:e.target.dataset.id});events()}}}
async function stats(){if(cryLocked('stats')){cryLockScreen('stats');return;}let [sr,br,er]=await Promise.all([api('stats.summary'),api('birds.list'),api('events.list')]);let bs=Array.isArray(br.items)?br.items:[],ev=Array.isArray(er.items)?er.items:[];const calc=list=>{let wins=list.filter(x=>/victoria/i.test(x.result||'')).length,losses=list.filter(x=>/derrota/i.test(x.result||'')).length,draws=list.filter(x=>/empate/i.test(x.result||'')).length,total=list.length;return{wins,losses,draws,total,effectiveness:total?Math.round(wins/total*100):0}};const trabaNames=[...new Set(bs.map(b=>b.farm).filter(Boolean))];contentEl.innerHTML=`<div class="stats-filterbar"><button class="active" data-statmode="general">General</button><button data-statmode="bird">Por ejemplar</button><button data-statmode="farm">Por traba</button><select id="statsEntity" class="hidden"></select></div><div id="statsView"></div>`;function paint(mode='general',id=''){let data=sr,label='Estadísticas generales';if(mode==='bird'){let b=bs.find(x=>x.birdId===id)||bs[0];if(b){data=calc(ev.filter(x=>x.birdId===b.birdId));label=`Ejemplar: ${b.name||b.plate||'Sin nombre'}`}}else if(mode==='farm'){let farm=id||trabaNames[0]||'';let ids=new Set(bs.filter(x=>x.farm===farm).map(x=>x.birdId));data=calc(ev.filter(x=>ids.has(x.birdId)));label=`Traba: ${farm||'Sin traba'}`}let mx=Math.max(data.wins||0,data.losses||0,data.draws||0,1);statsView.innerHTML=`<div class="panel"><div class="toolbar"><div><span class="eyebrow">RENDIMIENTO</span><h3>${esc(label)}</h3></div></div><div class="grid"><div class="card"><span>Total</span><strong>${data.total||0}</strong></div><div class="card"><span>Victorias</span><strong>${data.wins||0}</strong></div><div class="card"><span>Derrotas</span><strong>${data.losses||0}</strong></div><div class="card"><span>Efectividad</span><strong>${data.effectiveness||0}%</strong></div></div><div class="chart-bars">${[['Victorias',data.wins||0],['Derrotas',data.losses||0],['Empates',data.draws||0]].map(x=>`<div><i style="height:${x[1]/mx*140}px"></i><b>${x[1]}</b><br><small>${x[0]}</small></div>`).join('')}</div></div>`}function mode(m){document.querySelectorAll('[data-statmode]').forEach(b=>b.classList.toggle('active',b.dataset.statmode===m));if(m==='general'){statsEntity.classList.add('hidden');paint()}else{statsEntity.classList.remove('hidden');statsEntity.innerHTML=m==='bird'?bs.map(b=>`<option value="${esc(b.birdId)}">${esc(birdIdentity(b))}</option>`).join(''):trabaNames.map(f=>`<option value="${esc(f)}">${esc(f)}</option>`).join('');paint(m,statsEntity.value);statsEntity.onchange=()=>paint(m,statsEntity.value)}}document.querySelector('.stats-filterbar').onclick=e=>{let b=e.target.closest('[data-statmode]');if(b)mode(b.dataset.statmode)};mode('general')}
async function breeding(){if(cryLocked('breeding')){cryLockScreen('breeding');return;}let x=await api('breeding.rankings');contentEl.innerHTML=`<div class="panel"><h3>Ranking reproductivo</h3>${x.items.length?`<table class="table"><tr><th>Ejemplar</th><th>Descendientes</th><th>Victorias descendencia</th><th>Efectividad</th></tr>${x.items.map(r=>`<tr><td>${esc(r.name)}</td><td>${r.children}</td><td>${r.wins}</td><td>${r.effectiveness}%</td></tr>`).join('')}</table>`:'<div class="empty">Asigna padre y madre a los ejemplares para calcular reproducción.</div>'}</div>`}
async function inbreeding(){if(cryLocked('inbreeding')){cryLockScreen('inbreeding');return;}
 const bs=(await api('birds.list')).items||[],byId=new Map(bs.map(b=>[String(b.birdId),b]));
 const sexOf=b=>String(b.sex||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 const fathers=bs.filter(b=>['gallo','macho','male','rooster'].includes(sexOf(b)));
 const mothers=bs.filter(b=>['gallina','hembra','female','hen'].includes(sexOf(b)));
 contentEl.innerHTML=`<div class="panel"><h3>Consanguinidad</h3><p class="muted">Coeficiente esperado de consanguinidad de la descendencia al cruzar el padre y la madre seleccionados, según el pedigrí registrado.</p><div class="formgrid"><div class="field"><label for="ia">Padre</label><select id="ia"><option value="">Selecciona el padre</option>${fathers.map(b=>`<option value="${esc(b.birdId)}">${esc(birdIdentity(b))}</option>`).join('')}</select></div><div class="field"><label for="ib">Madre</label><select id="ib"><option value="">Selecciona la madre</option>${mothers.map(b=>`<option value="${esc(b.birdId)}">${esc(birdIdentity(b))}</option>`).join('')}</select></div><button id="calcI" ${fathers.length&&mothers.length?'':'disabled'}>Calcular coeficiente esperado</button></div>${fathers.length?'':'<p class="muted">No hay ejemplares machos disponibles para seleccionar como padre.</p>'}${mothers.length?'':'<p class="muted">No hay ejemplares hembras disponibles para seleccionar como madre.</p>'}<div id="iResult" aria-live="polite"></div></div>`;
 const ia=document.getElementById('ia'),ib=document.getElementById('ib'),result=document.getElementById('iResult');
 document.getElementById('calcI').onclick=()=>{
  const a=String(ia.value||''),b=String(ib.value||'');
  if(!a||!b){result.innerHTML='<div class="card">Selecciona un padre y una madre.</div>';return;}
  const parent=(id,side)=>{const x=byId.get(String(id));return x&&byId.has(String(x[side]||''))?String(x[side]):null};
  const memo=new Map(),visiting=new Set();let cycle=false;
  function phi(x,y){if(!x||!y)return 0;let key=[x,y].sort().join('|');if(memo.has(key))return memo.get(key);if(visiting.has(key)){cycle=true;return 0;}visiting.add(key);let v;
   if(x===y)v=(1+phi(parent(x,'fatherId'),parent(x,'motherId')))/2;
   else {let px=parent(x,'fatherId'),mx=parent(x,'motherId'),py=parent(y,'fatherId'),my=parent(y,'motherId');
    if(px||mx)v=(phi(px,y)+phi(mx,y))/2;
    else if(py||my)v=(phi(x,py)+phi(x,my))/2;
    else v=0;}
   visiting.delete(key);memo.set(key,v);return v;
  }
  const value=phi(a,b),ancestorSet=id=>{let found=new Set(),walk=(x,depth)=>{if(!x||depth>12||found.has(x))return;found.add(x);walk(parent(x,'fatherId'),depth+1);walk(parent(x,'motherId'),depth+1)};walk(id,0);return found};
  const aa=ancestorSet(a),ab=ancestorSet(b),common=[...aa].filter(x=>ab.has(x)).map(x=>byId.get(x)?.name||byId.get(x)?.plate||x);
  const relevant=new Set([...aa,...ab]);const missing=[...relevant].some(id=>{const bird=byId.get(id);return bird&&(!bird.fatherId||!bird.motherId)});
  result.innerHTML=cycle?'<div class="card">Se detectó una relación genealógica circular. Revisa los padres registrados.</div>':`<div class="card"><h3>Consanguinidad esperada de la descendencia</h3><strong class="cry-coefficient">${(value*100).toFixed(2)}%</strong><p class="cry-risk-label">${value===0?'Sin parentesco documentado':value<0.0625?'Parentesco registrado bajo':value<0.125?'Parentesco registrado moderado':'Parentesco registrado elevado'}</p><p>Antepasados compartidos: ${common.length?common.map(esc).join(', '):'Ninguno registrado'}</p><small class="muted">${missing?'Pedigrí incompleto: el porcentaje puede estar subestimado.':'Calculado a partir del pedigrí registrado.'} No equivale a una prueba genética. El resultado representa la consanguinidad esperada de la descendencia.</small></div>`;
 };
}
async function reports(){if(cryLocked('reports')){cryLockScreen('reports');return;}let [bs,st]=await Promise.all([api('birds.list'),api('stats.summary')]);contentEl.innerHTML=`<div class="panel"><div class="toolbar"><h3>Centro de reportes</h3><button id="printReport">Imprimir / Guardar PDF</button></div><div id="printable" class="report-box"><h1>CryApp</h1><h2>Reporte del criadero</h2><p>Usuario: ${esc(session.user.name||session.user.email)}</p><p>Ejemplares: ${bs.items.length} · Combates: ${st.total} · Efectividad: ${st.effectiveness}%</p><hr>${bs.items.map(b=>`<p><b>${esc(birdIdentity(b))}</b> — ${esc(b.sex)} — Placa ${esc(b.plate||'—')}</p>`).join('')}</div></div>`;printReport.onclick=()=>window.print()}
const marketStatusLabel=status=>({ACTIVE:'Disponible',RESERVED:'Reservado',SOLD:'Vendido',REMOVED:'Retirado'})[status]||'Sin estado';
let marketFollowTarget='';
function describeMarketChange(change){
 const before=change.before||{},after=change.after||{},parts=[];
 if(before.status!==after.status)parts.push(marketStatusLabel(after.status));
 const price=(value,currency)=>value==null?'Consultar precio':new Intl.NumberFormat('es-DO',{
  style:'currency',currency:currency==='USD'?'USD':'DOP'
 }).format(Number(value));
 if(after.status!=='REMOVED'&&(before.price!==after.price||(after.price!=null&&before.currency!==after.currency))){
  parts.push(price(before.price,before.currency)+' → '+price(after.price,after.currency));
 }
 return parts.join(' · ');
}
async function market(){
  contentEl.innerHTML=`<section class="market-hero"><div><span class="eyebrow">CRYAPP MARKET</span><h1>Marketplace</h1><p>Compra, vende y conecta con criadores de la comunidad CryApp.</p></div><button id="newListing">＋ Nueva publicación</button></section><div class="market-toolbar"><div class="market-search"><span>⌕</span><input id="marketSearch" placeholder="Buscar publicación, criadero o ubicación…"></div><select id="marketType"><option value="">Todas las categorías</option><option>VENTA</option><option>REPRODUCCION</option><option>HUEVOS</option><option>ALIMENTOS</option><option>ACCESORIOS</option><option>EQUIPOS</option></select><select id="marketStatus"><option value="ACTIVE">Disponibles</option><option value="">Todos</option><option value="RESERVED">Reservados</option><option value="SOLD">Vendidos</option></select><button id="myListings" class="secondary">Mis publicaciones</button><button id="marketFollowing" type="button" class="secondary" aria-pressed="false">Seguimiento</button></div><div id="marketForm"></div><div id="marketStats" class="market-stats"></div><div id="marketList"><div class="empty">Cargando Marketplace…</div></div>`;
  const followButton=document.getElementById('marketFollowing');
  const target=marketFollowTarget;marketFollowTarget='';
  let all=[], followed=[], mineOnly=false, followOnly=Boolean(target);
  followButton.setAttribute('aria-pressed',String(followOnly));
  async function load(){
    try{
      const [feed,watching]=await Promise.all([api('market.feed'),api('market.follows')]);
      if(!followButton.isConnected)return;
      followed=Array.isArray(watching.items)?watching.items:[];
      const ids=new Set(followed.map(item=>item.listingId));
      all=Array.isArray(feed.items)?feed.items.map(x=>({...x,following:ids.has(x.listingId),status:String(x.status||'ACTIVE').toUpperCase()})):[];
      paint();
    }catch(error){if(followButton.isConnected)marketList.innerHTML='<div class="empty">'+esc(error.message)+'</div>'}
  }
  function money(v,code='DOP'){let n=Number(v||0);if(!n)return 'Consultar precio';let amount=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);return code==='USD'?'US$ '+amount:new Intl.NumberFormat('es-DO',{style:'currency',currency:'DOP',minimumFractionDigits:2,maximumFractionDigits:2}).format(n)}
  function paint(){
    let q=(marketSearch.value||'').toLowerCase(),ty=marketType.value,st=marketStatus.value,uid=session?.user?.userId;
    let a=(followOnly?followed:all).filter(x=>(!mineOnly||x.userId===uid)&&(!ty||x.type===ty)&&(followOnly||!st||x.status===st)&&((x.title||'')+' '+(x.description||'')+' '+(x.location||'')+' '+(x.sellerName||'')+' '+(x.farmName||'')).toLowerCase().includes(q));
    marketStats.innerHTML=`<div><b>${all.filter(x=>x.status==='ACTIVE').length}</b><span>Disponibles</span></div><div><b>${followed.length}</b><span>En seguimiento</span></div><div><b>${all.filter(x=>x.userId===uid).length}</b><span>Mis anuncios</span></div>`;
    if(!a.length){marketList.innerHTML=`<div class="empty market-empty"><img src="${ICON.market}"><h3>${followOnly?'No hay publicaciones en seguimiento':'No encontramos publicaciones'}</h3><p>${followOnly?'Pulsa el corazón de una publicación para seguir sus cambios.':'Cambia los filtros o publica el primer anuncio.'}</p></div>`;return}
    let cards=a.map(v=>{let own=v.userId===uid;let actions=v.status==='REMOVED'?'':own?'<button class="secondary" data-edit-listing="'+esc(v.listingId)+'">Editar</button><button class="secondary" data-status="'+esc(v.listingId)+'">Cambiar estado</button><button class="danger" data-del-listing="'+esc(v.listingId)+'">Eliminar</button>':'<button data-chat="'+esc(v.userId)+'">Contactar</button><button class="secondary" data-report="'+esc(v.listingId)+'">Reportar</button>';return `<article class="market-card" data-market-listing="${esc(v.listingId)}"><div class="market-photo"><img src="${esc(tnPhotoUrl(v.birdPhotoUrl||v.photoUrl)||'assets/CryApp_Logo_transparente.png')}" onload="if(this.getAttribute('src')==='assets/CryApp_Logo_transparente.png'){this.style.clipPath='inset(0 round 25%)'}" onerror="this.onerror=null;this.src='assets/CryApp_Logo_transparente.png'" alt="${esc(v.title||'Publicación')}"><span class="market-state ${esc((v.status||'ACTIVE').toLowerCase())}">${esc(marketStatusLabel(v.status).toUpperCase())}</span>${own?'':`<button type="button" class="market-heart ${v.following?'on':''}" data-fav="${esc(v.listingId)}" aria-pressed="${Boolean(v.following)}" aria-label="${v.following?'Dejar de seguir':'Seguir publicación'}" title="${v.following?'Dejar de seguir':'Seguir publicación'}">${v.following?'♥':'♡'}</button>`}</div><div class="market-body"><div class="market-meta"><span>${esc(v.type||'VENTA')}</span><small>${esc(v.location||'Sin ubicación')}</small></div><h3>${esc(v.title||v.birdName||'Publicación CryApp')}</h3><p>${esc(v.description||'')}</p><strong>${money(v.price,v.currency||'DOP')}</strong><div class="market-seller">${v.sellerPhotoUrl?`<span class="msg-avatar has-photo"><img src="${esc(v.sellerPhotoUrl)}" alt=""></span>`:`<span class="msg-avatar">${esc((v.sellerName||'C').charAt(0).toUpperCase())}</span>`}<div><b>${esc(v.sellerName||'Criador')}</b><small>${esc(v.farmName||'Criador CryApp')}</small></div></div><div class="market-actions">${actions}</div></div></article>`}).join('');
    marketList.innerHTML='<div class="market-grid">'+cards+'</div>';
  }
  async function openListingForm(existing=null){let br=await api('birds.list'),bs=Array.isArray(br.items)?br.items:[];marketForm.innerHTML=`<form id="mf" class="market-publish"><div class="publish-head"><div><span class="eyebrow">${existing?'EDITAR PUBLICACIÓN':'NUEVA PUBLICACIÓN'}</span><h2>${existing?'Editar publicación':'Publicar en CryApp Market'}</h2></div><button type="button" id="closeMarketForm" class="secondary">Cerrar</button></div><div class="formgrid"><div class="field"><label>Título</label><select id="marketTitleBird" aria-label="Elegir ejemplar registrado para el título"><option value="">Elegir ejemplar registrado…</option>${bs.map(b=>`<option value="${esc(b.birdId)}">${esc(birdIdentity(b))}</option>`).join("")}${bs.length?"":"<option value=\"\" disabled>No tienes ejemplares registrados</option>"}</select><input name="title" required placeholder="Ej. Gallo reproductor disponible"></div><div class="field"><label>Categoría</label><select name="type"><option>VENTA</option><option>REPRODUCCION</option><option>HUEVOS</option><option>ALIMENTOS</option><option>ACCESORIOS</option><option>EQUIPOS</option></select></div><div class="field"><label>Vincular ejemplar (opcional)</label><select name="birdId"><option value="">Sin ejemplar</option>${bs.map(b=>`<option value="${esc(b.birdId)}">${esc(birdIdentity(b))}</option>`).join('')}</select></div><div class="field"><label>Precio USD (US$)</label><input type="number" min="0" name="price"></div><div class="field"><label>Ubicación</label><input name="location" placeholder="Ciudad / Provincia"></div>${existing?'<div class="field"><label>Imagen</label><p>Se muestra la foto del ejemplar vinculado.</p></div>':'<div class="field"><label>Foto del anuncio</label><input id="marketPhoto" type="file" accept="image/*"></div>'}<div class="field span2"><label>Descripción</label><textarea name="description" rows="4" required placeholder="Describe lo que estás publicando…"></textarea></div></div><button class="publish-btn">${existing?'Guardar cambios':'Publicar anuncio'}</button></form>`;const titleInput=mf.elements.namedItem("title"),birdSelect=mf.elements.namedItem("birdId"),titleBirdSelect=mf.querySelector("#marketTitleBird");function fillTitleFromBird(id){let bird=bs.find(x=>String(x.birdId)===String(id));if(!bird||!titleInput)return;titleInput.value=bird.name||bird.plate||"Ejemplar";if(birdSelect)birdSelect.value=String(bird.birdId)}if(titleBirdSelect)titleBirdSelect.onchange=()=>{if(titleBirdSelect.value)fillTitleFromBird(titleBirdSelect.value)};if(birdSelect)birdSelect.onchange=()=>{if(birdSelect.value&&titleBirdSelect){titleBirdSelect.value=birdSelect.value;fillTitleFromBird(birdSelect.value)}};if(existing){mf.elements.namedItem('title').value=existing.title||'';mf.elements.namedItem('type').value=existing.type||'VENTA';mf.elements.namedItem('birdId').value=existing.birdId||'';mf.elements.namedItem('price').value=existing.price??'';mf.elements.namedItem('location').value=existing.location||'';mf.elements.namedItem('description').value=existing.description||'';if(titleBirdSelect)titleBirdSelect.value=existing.birdId||'';}closeMarketForm.onclick=()=>marketForm.innerHTML='';mf.onsubmit=async e=>{e.preventDefault();let btn=mf.querySelector('.publish-btn');btn.disabled=true;btn.textContent=existing?'Guardando…':'Publicando…';try{let listing=Object.fromEntries(new FormData(mf));delete listing.marketPhoto;listing.currency='USD';if(existing){await api('market.update',{listingId:existing.listingId,listing})}else{let r=await api('market.save',{listing});let f=marketPhoto.files&&marketPhoto.files[0];if(f){let photo=await file64(f);await api('market.photo',{listingId:r.listingId,photo})}}toast(existing?'Publicación actualizada':'Publicación creada');marketForm.innerHTML='';await load()}catch(x){toast(x.message)}finally{btn.disabled=false;btn.textContent=existing?'Guardar cambios':'Publicar anuncio'}};}
  newListing.onclick=()=>openListingForm();
  marketSearch.oninput=paint;marketType.onchange=paint;marketStatus.onchange=paint;followButton.onclick=()=>{followOnly=!followOnly;mineOnly=false;myListings.textContent='Mis publicaciones';followButton.setAttribute('aria-pressed',String(followOnly));marketSearch.value='';marketType.value='';paint()};myListings.onclick=()=>{mineOnly=!mineOnly;followOnly=false;followButton.setAttribute('aria-pressed','false');myListings.textContent=mineOnly?'Ver Marketplace':'Mis publicaciones';paint()};marketList.onclick=async e=>{let b=e.target.closest('button');if(!b)return;try{if(b.dataset.fav){b.disabled=true;const follow=b.getAttribute('aria-pressed')!=='true';try{await api('market.follow',{listingId:b.dataset.fav,follow});await load();toast(follow?'Publicación en seguimiento':'Dejaste de seguir la publicación')}finally{b.disabled=false}}else if(b.dataset.chat){localStorage.setItem('cryapp_open_peer',b.dataset.chat);route('messages')}else if(b.dataset.report){let reason=prompt('Motivo del reporte:');if(reason){await api('market.report',{listingId:b.dataset.report,reason});toast('Reporte enviado')}}else if(b.dataset.editListing){let listing=all.find(x=>x.listingId===b.dataset.editListing);if(listing)await openListingForm(listing)}else if(b.dataset.status){let cur=all.find(x=>x.listingId===b.dataset.status)?.status||'ACTIVE',next=cur==='ACTIVE'?'RESERVED':cur==='RESERVED'?'SOLD':'ACTIVE';await api('market.status',{listingId:b.dataset.status,status:next});await load()}else if(b.dataset.delListing){if(confirm('¿Eliminar esta publicación?')){await api('market.delete',{listingId:b.dataset.delListing});await load()}}}catch(x){toast(x.message)}};await load();if(target&&followButton.isConnected){const card=[...marketList.querySelectorAll('[data-market-listing]')].find(node=>node.dataset.marketListing===target);card?.scrollIntoView({block:'center'});card?.querySelector('[data-fav]')?.focus({preventScroll:true})}}

function ageText(d){let x=safeDateValue(d);if(!x)return '—';let a=new Date(x+'T00:00:00');if(Number.isNaN(a.getTime()))return '—';let m=Math.max(0,Math.floor((Date.now()-a)/2629800000));return m<12?m+' meses':Math.floor(m/12)+' años '+m%12+' meses'}
async function prohub(){if(cryLocked('prohub')){cryLockScreen('prohub');return;}if(!cache.birds.length)try{cache.birds=(await api('birds.list')).items||[]}catch{}
 const cards=[['Perfil PRO','Ficha deportiva, edad, linaje y presentación','profilepro'],['Galería','Fotos y videos históricos','gallery'],['QR individual','QR para ficha del ejemplar','qr'],['Camadas','Padre + madre + pollitos','litters'],['Centro reproductivo','Cruces, huevos e incubación','repropro'],['Salud','Vacunas, tratamientos y peso','health'],['Corrales','Ubicación de cada ejemplar','pens'],['Inventario','Alimentos, vitaminas y suministros','inventory'],['Comparador','Dos ejemplares lado a lado','compare'],['Línea de tiempo','Historia completa del ave','timeline'],['Copias de seguridad','Exportar datos CryApp','backup'],['Papelera','Recuperación de registros','trash']];
 contentEl.innerHTML=`<section class="pro-hero"><span class="eyebrow">CRYAPP PRO SUITE</span><h1>Centro profesional del criadero</h1><p>Genética, reproducción, salud, inventario y presentación en un solo lugar.</p></section><div class="pro-grid">${cards.map(c=>`<button class="pro-tile" data-pro="${c[2]}"><b>${c[0]}</b><span>${c[1]}</span><i>→</i></button>`).join('')}</div><div id="proArea"></div>`;contentEl.querySelector('.pro-grid').onclick=e=>{let b=e.target.closest('[data-pro]');if(b)openPro(b.dataset.pro)} }
function proLocalKey(key){return 'cryapp_pro_'+String(session?.user?.userId||'guest')+'_'+key}
function proGet(key){try{const x=JSON.parse(localStorage.getItem(proLocalKey(key))||'[]');return Array.isArray(x)?x:[]}catch{return []}}
function proSet(key,value){try{localStorage.setItem(proLocalKey(key),JSON.stringify(value))}catch{toast('No hay espacio local disponible')}}
function birdSelect(id='proBird'){return `<select id="${id}"><option value="">Selecciona ejemplar</option>${(cache.birds||[]).map(b=>`<option value="${esc(b.birdId)}">${esc(birdIdentity(b))}</option>`).join('')}</select>`}
async function openPro(k){const a=document.getElementById('proArea');if(!a)return;let bs=cache.birds||[];
 if(k==='profilepro'||k==='qr'||k==='timeline'){a.innerHTML=`<div class="panel pro-work"><div class="toolbar"><h3>${k==='profilepro'?'Perfil profesional':k==='qr'?'Código QR individual':'Línea de tiempo'}</h3>${birdSelect()}</div><div id="proResult" class="empty">Selecciona un ejemplar.</div></div>`;proBird.onchange=()=>{let b=bs.find(x=>x.birdId===proBird.value);if(!b)return; if(k==='profilepro')proResult.innerHTML=`<div class="sport-card"><img src="${esc(b.photoUrl||'assets/CryApp_Logo_transparente.png')}"><div><span>CRYAPP • PERFIL PRO</span><h1>${esc(birdIdentity(b))}</h1><p>Placa <b>${esc(b.plate||'—')}</b> · ${esc(b.sex||'')}</p><div class="sport-stats"><b>${ageText(b.birthDate)}<small>Edad</small></b><b>${esc(b.farm||'—')}<small>Criadero</small></b><b>${esc(b.plumage||'—')}<small>Plumaje</small></b><b>${esc(b.comb||'—')}<small>Cresta</small></b></div><button onclick="route('genealogy')">Abrir Pedigree</button></div></div>`; else if(k==='qr'){let data=location.href.split('#')[0]+'#bird='+encodeURIComponent(b.birdId);proResult.innerHTML=`<div class="qr-card"><img src="https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(data)}"><h2>${esc(birdIdentity(b))}</h2><p>${esc(b.plate||'')}</p><button onclick="window.print()">Imprimir QR</button></div>`}else{let ev=proGet('timeline').filter(x=>x.birdId===b.birdId);proResult.innerHTML=`<div class="timeline-pro"><div><b>Nacimiento</b><span>${esc(b.birthDate||'Sin fecha')}</span></div>${ev.map(x=>`<div><b>${esc(x.type)}</b><span>${esc(x.date)} · ${esc(x.note)}</span></div>`).join('')}</div><form id="tlForm" class="mini-form"><input name="date" type="date" required><select name="type"><option>Vacunación</option><option>Peso</option><option>Cambio de corral</option><option>Reproducción</option><option>Fotografía</option><option>Otro</option></select><input name="note" placeholder="Detalle"><button>Agregar</button></form>`;tlForm.onsubmit=e=>{e.preventDefault();let v=proGet('timeline');v.push({birdId:b.birdId,...Object.fromEntries(new FormData(tlForm))});proSet('timeline',v);openPro('timeline')}}};return}
 if(k==='compare'){a.innerHTML=`<div class="panel pro-work"><h3>Comparador de ejemplares</h3><div class="compare-pickers">${birdSelect('cmpA')}${birdSelect('cmpB')}<button id="doCmp">Comparar</button></div><div id="proResult"></div></div>`;doCmp.onclick=()=>{let x=bs.find(b=>b.birdId===cmpA.value),y=bs.find(b=>b.birdId===cmpB.value);if(!x||!y)return;proResult.innerHTML=`<div class="compare-grid">${[x,y].map(b=>`<div class="sport-card compact"><img src="${esc(b.photoUrl||'assets/CryApp_Logo_transparente.png')}"><div><h2>${esc(birdIdentity(b))}</h2><p>Placa: ${esc(b.plate||'—')}</p><p>Edad: ${ageText(b.birthDate)}</p><p>Sexo: ${esc(b.sex||'—')}</p><p>Plumaje: ${esc(b.plumage||'—')}</p><p>Criadero: ${esc(b.farm||'—')}</p></div></div>`).join('')}</div>`};return}
 if(k==='backup'){a.innerHTML=`<div class="panel pro-work"><h3>Copias de seguridad</h3><p>Descarga tus datos del servidor y de este navegador en un archivo JSON.</p><p class="muted">Las fotos se incluyen en el archivo cuando están disponibles.</p><button id="exportPro">Descargar copia de seguridad</button></div>`;exportPro.onclick=()=>downloadCryAppBackup(exportPro);return}
 if(k==='repropro'){
  const legacy=proGet('repro');
  let crosses=[];try{crosses=(await api('crosses.list')).items||[];cache.crosses=crosses}catch(e){cache.crosses=cache.crosses||[]}
  const roosters=bs.filter(x=>/gallo|macho/i.test(x.sex||'')),hens=bs.filter(x=>/gallina|hembra/i.test(x.sex||''));
  a.innerHTML=`<div class="panel pro-work"><div class="toolbar"><div><h3>Centro reproductivo</h3><p class="muted">Registra cada cruce; su número quedará ligado a los pollitos de esa pareja.</p></div><div><span class="pill">${crosses.length} cruces</span> <button id="crossCalendarButton" type="button" class="secondary">Calendario</button></div></div><form id="crossForm" class="formgrid"><div class="field"><label>Gallo disponible</label><select name="fatherId" required><option value="">Seleccionar gallo</option>${roosters.map(x=>`<option value="${esc(x.birdId)}">${esc(birdIdentity(x))}</option>`).join('')}</select>${roosters.length?'':'<small class="muted">No hay gallos registrados. Registra primero un macho.</small>'}</div><div class="field"><label>Gallina disponible</label><select name="motherId" required><option value="">Seleccionar gallina</option>${hens.map(x=>`<option value="${esc(x.birdId)}">${esc(birdIdentity(x))}</option>`).join('')}</select>${hens.length?'':'<small class="muted">No hay gallinas registradas. Registra primero una hembra.</small>'}</div><div class="field"><label>Fecha de cruce</label><input name="crossDate" type="date" value="${new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)}" required></div><div class="field"><label>Huevos</label><input name="eggs" type="number" min="0" step="1" value="0"></div><div class="field"><label>Fértiles</label><input name="fertile" type="number" min="0" step="1" value="0"></div><div class="field"><label>Nacidos</label><input name="born" type="number" min="0" step="1" value="0"></div><button ${!roosters.length||!hens.length?'disabled':''}>Guardar cruce</button></form><div class="pro-list"><h3>Cruces registrados</h3>${crosses.length?crosses.map(x=>`<div class="pro-row"><div><b>${esc(x.crossNumber)}</b><span>Gallo: ${esc(x.fatherName||'—')}</span><span>Gallina: ${esc(x.motherName||'—')}</span><span>Fecha de cruce: ${formatDateDO(x.crossDate)}</span><span>Huevos ${Number(x.eggs||0)} · Fértiles ${Number(x.fertile||0)} · Nacidos ${Number(x.born||0)}</span></div></div>`).join(''):'<div class="empty">Todavía no hay cruces guardados en el servidor.</div>'}</div>${legacy.length?`<div class="pro-list"><h3>Registros anteriores de este navegador</h3><p class="muted">Se conservan tal como estaban antes del cambio.</p>${legacy.map(x=>`<div class="pro-row"><div>${Object.values(x).map(v=>`<span>${esc(v)}</span>`).join('')}</div></div>`).join('')}</div>`:''}</div>`;
  document.getElementById('crossCalendarButton').onclick=cry260Calendar;
  crossForm.onsubmit=async e=>{e.preventDefault();const button=crossForm.querySelector('button[type="submit"],button:not([type])');button.disabled=true;button.textContent='Guardando…';try{const data=Object.fromEntries(new FormData(crossForm));const result=await api('crosses.save',{cross:data});toast(`Cruce ${result.crossNumber} guardado`);await openPro('repropro')}catch(err){toast(err.message||'No se pudo guardar el cruce')}finally{button.disabled=false;button.textContent='Guardar cruce'}};
  return;
 }
 const defs={gallery:['Galería por ejemplar',['birdId','Ejemplar'],['type','Tipo (frente, lateral, patas, placa, video)'],['url','URL de foto/video']],litters:['Camadas',['father','Padre'],['mother','Madre'],['date','Fecha de nacimiento'],['count','Cantidad de pollitos']],repropro:['Centro reproductivo',['father','Gallo'],['mother','Gallina'],['crossDate','Fecha de cruce'],['eggs','Huevos'],['fertile','Fértiles'],['born','Nacidos']],health:['Salud y tratamientos',['bird','Ejemplar'],['type','Vacuna / vitamina / tratamiento'],['date','Fecha'],['next','Próxima dosis'],['note','Detalle']],pens:['Control de corrales',['name','Galpón / corral / jaula'],['bird','Ejemplar asignado'],['note','Ubicación / nota']],inventory:['Inventario',['name','Producto'],['category','Categoría'],['stock','Existencia'],['min','Mínimo']],trash:['Papelera',['item','Registro'],['type','Tipo'],['date','Fecha eliminada']]};let d=defs[k];if(!d)return;
 let store=k==='repropro'?'repro':k,items=proGet(store);a.innerHTML=`<div class="panel pro-work"><div class="toolbar"><h3>${d[0]}</h3><span class="pill">${items.length} registros</span></div><form id="proForm" class="formgrid">${d.slice(1).map(([n,l])=>`<div class="field"><label>${l}</label>${k==='health'&&n==='bird'?`<select name="bird" required><option value="">Selecciona un ejemplar</option>${(cache.birds||[]).map(b=>`<option value="${esc(b.birdId)}">${esc(birdIdentity(b))}</option>`).join('')}</select>`:`<input name="${n}" ${/date|next/i.test(n)?'type="date"':''} required>`}</div>`).join('')}<button>Guardar registro</button></form><div class="pro-list">${items.length?items.map((x,i)=>`<div class="pro-row"><div>${Object.entries(x).filter(([key])=>key!=='birdId').map(([,v])=>`<span>${esc(v)}</span>`).join('')}</div><button class="danger" data-rm="${i}">Eliminar</button></div>`).join(''):'<div class="empty">Sin registros todavía.</div>'}</div></div>`;proForm.onsubmit=e=>{e.preventDefault();let v=proGet(store);const entry={...Object.fromEntries(new FormData(proForm)),createdAt:new Date().toISOString()};if(k==='health'){const bird=cache.birds.find(b=>b.birdId===entry.bird);if(!bird)return;entry.birdId=bird.birdId;entry.bird=birdIdentity(bird)}v.unshift(entry);proSet(store,v);openPro(k)};a.querySelector('.pro-list').onclick=e=>{if(e.target.dataset.rm!==undefined){let v=proGet(store);let [del]=v.splice(+e.target.dataset.rm,1);proSet(store,v);let tr=proGet('trash');tr.unshift({item:JSON.stringify(del),type:d[0],date:new Date().toLocaleDateString()});proSet('trash',tr);openPro(k)}}}
async function profile(){
  // V2.0.5: perfil restaurado. Esta función faltaba y bloqueaba TODO el router al construir el registro de módulos.
  let u=session?.user||{};
  try{const me=await api('auth.me');if(me?.user){u=me.user;session.user=u;localStorage.setItem('cryapp_truenas_session',JSON.stringify(session));paintUser()}}catch(e){}
  contentEl.innerHTML=`<div class="panel"><div class="toolbar"><div><span class="eyebrow">CUENTA CRYAPP</span><h3>Mi perfil</h3><p class="muted">Administra tu identidad y los datos de tu criadero.</p></div></div><div class="profile-grid"><div><img id="profilePreview" class="profile-photo" src="${esc(u?.photoUrl||'assets/CryApp_Logo_transparente.png')}" alt="Foto de perfil"><div class="field"><label>Foto de usuario</label><input id="profilePhoto" class="file-input" type="file" accept="image/*"></div></div><form id="pf"><div class="field"><label>Nombre</label><input name="name" value="${esc(u?.name||'')}"></div><div class="field"><label>Nombre del criadero</label><input name="farmName" value="${esc(u?.farmName||'')}"></div><div class="field"><label>Teléfono</label><input name="phone" value="${esc(u?.phone||'')}"></div><div class="field"><label>Correo</label><input value="${esc(u?.email||'')}" disabled></div><button type="submit">Guardar perfil</button></form></div></div>`;
  const photoInput=document.getElementById('profilePhoto'), preview=document.getElementById('profilePreview'), form=document.getElementById('pf');
  photoInput?.addEventListener('change',()=>{const f=photoInput.files?.[0];if(f&&preview)preview.src=URL.createObjectURL(f)});
  form?.addEventListener('submit',async e=>{e.preventDefault();try{const data=Object.fromEntries(new FormData(form));const f=photoInput?.files?.[0];const photo=await file64(f);if(photo)data.photo=photo;const r=await api('profile.save',{profile:data});if(r?.user){session.user=r.user;localStorage.setItem('cryapp_truenas_session',JSON.stringify(session));paintUser()}toast('Perfil actualizado')}catch(x){toast(x?.message||'No se pudo guardar el perfil')}});
}

async function downloadCryAppBackup(button){button.disabled=true;button.textContent='Preparando copia…';try{const server=await api('auth.backup');const pro={};for(const key of ['timeline','litters','repro','health','pens','inventory','trash'])pro[key]=proGet(key);pro.gallery=cry260Records(cry260.galleryKey);pro.calendar=cry260Records(cry260.calendarKey);try{pro.crosses=(await api('crosses.list')).items||[]}catch{pro.crosses=[]}const data={...server,datosLocales:pro};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='CryApp_Backup_'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Copia de seguridad descargada')}catch(e){toast(e.message||'No se pudo crear la copia')}finally{button.disabled=false;button.textContent='Descargar copia de seguridad'}}
const pushDeviceKey='cryapp_push_device_owner';
function supportsMessagePush(){
 return Boolean(window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window);
}
async function disconnectPushDevice(removeOnServer=true){
 if(!supportsMessagePush()||!localStorage.getItem(pushDeviceKey))return;
 const registration=await navigator.serviceWorker.getRegistration('/');
 const subscription=await registration?.pushManager.getSubscription();
 if(subscription){
  const removal=removeOnServer&&session?.token?tnRequest('/api/modules/push','DELETE',{endpoint:subscription.endpoint},{timeoutMs:2500}):null;
  const results=await Promise.allSettled([subscription.unsubscribe(),removal]);
  if(results.every(result=>result.status==='rejected'))throw Error('No se pudo desactivar el dispositivo.');
 }
 localStorage.removeItem(pushDeviceKey);
}
function pushApplicationKey(encoded){
 if(typeof encoded!=='string'||!/^[A-Za-z0-9_-]{87}$/.test(encoded))throw Error('CryApp no recibió una clave de notificaciones válida.');
 const decoded=atob(encoded.replaceAll('-','+').replaceAll('_','/')+'=');
 const key=Uint8Array.from(decoded,char=>char.charCodeAt(0));
 if(key.length!==65||key[0]!==4)throw Error('CryApp no recibió una clave de notificaciones válida.');
 return key;
}
function pushSubscriptionError(error,isBrave){
 if(/push service error|registration failed/i.test(error?.message||'')){
  return isBrave
   ?'Brave no pudo conectarse al servicio push. En Privacidad y seguridad, habilita los servicios de Google para mensajes push si aparece esa opción, reinicia Brave y vuelve a intentar. También puedes probar en Chrome.'
   :'El navegador no pudo conectarse a su servicio push. Comprueba la conexión y vuelve a intentar. Si usas Brave, revisa el ajuste de servicios de Google para mensajes push o prueba en Chrome.';
 }
 if(error?.name==='NotAllowedError')return 'Permite las notificaciones de CryApp en los ajustes del navegador.';
 return error?.message||'No se pudo activar este dispositivo.';
}
async function setupPushSettings(){
 const panel=document.getElementById('pushSettings');
 if(!panel)return;
 const status=panel.querySelector('[data-push-status]');
 const toggle=panel.querySelector('[data-push-toggle]');
 const test=panel.querySelector('[data-push-test]');
 if(!supportsMessagePush()){status.textContent='Este navegador no admite avisos aquí. En iPhone, abre CryApp desde su icono en la pantalla de inicio.';return}
 if(cryLocked('messages')){status.textContent='Disponible para cuentas con acceso a Mensajes.';return}
 const uid=session?.user?.userId,token=session?.token;
 let registration,publicKey,subscription;
 const render=()=>{
  const active=Boolean(subscription&&localStorage.getItem(pushDeviceKey)===uid);
  status.textContent=active?'Avisos activos en este dispositivo.':'Recibe un aviso discreto cuando llegue un mensaje.';
  toggle.textContent=active?'Desactivar en este dispositivo':'Activar en este dispositivo';
  toggle.hidden=false;
  toggle.style.display='';
  test.hidden=!active;
  test.style.display=active?'':'none';
 };
 try{
  const [worker,settings]=await Promise.all([navigator.serviceWorker.register('/push-sw.js',{scope:'/'}),tnRequest('/api/modules/push')]);
  registration=worker.active?worker:await navigator.serviceWorker.ready;
  publicKey=pushApplicationKey(settings.publicKey);
  subscription=await registration.pushManager.getSubscription();
  render();
 }catch(error){status.textContent=error.message||'No se pudieron preparar las notificaciones.';return}
 toggle.onclick=async()=>{
  toggle.disabled=true;
  try{
   if(subscription&&localStorage.getItem(pushDeviceKey)===uid){
    await disconnectPushDevice();
    subscription=null;
   }else{
    if(await Notification.requestPermission()!=='granted')throw Error('Permite las notificaciones en los ajustes del navegador.');
    if(session?.token!==token)return;
    try{
     subscription=await registration.pushManager.getSubscription()||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
    }catch(error){
     const isBrave=Boolean(await navigator.brave?.isBrave?.().catch(()=>false));
     throw Error(pushSubscriptionError(error,isBrave));
    }
    try{
     await tnRequest('/api/modules/push','PUT',{endpoint:subscription.endpoint});
     if(session?.token!==token)throw Error('La sesión cambió.');
     localStorage.setItem(pushDeviceKey,uid);
    }catch(error){await subscription.unsubscribe().catch(()=>{});subscription=null;throw error}
   }
   render();
  }catch(error){render();status.textContent=error.message}
  finally{toggle.disabled=false}
 };
 test.onclick=async()=>{
  test.disabled=true;
  try{await tnRequest('/api/modules/push','POST',{endpoint:subscription.endpoint});status.textContent='Aviso de prueba enviado al navegador.'}
  catch(error){status.textContent=error.message}
  finally{test.disabled=false}
 };
}
function openPushMessages(){
 if(location.hash!=='#mensajes'||!session?.token)return false;
 history.replaceState(history.state,'',location.pathname+location.search);
 route('messages');
 return true;
}
async function settings(){
  contentEl.innerHTML=`<div class="panel settings-pro"><div class="toolbar"><div><span class="eyebrow">CRYAPP SYSTEM</span><h3>Configuración</h3><p class="muted">Configuración simple y segura. El servidor está integrado y no se muestra al usuario.</p></div><span class="version-chip">WEB v${esc(C.WEB_VERSION)}</span></div><div class="server-grid"><div class="card server-status-card"><b>Estado de CryApp</b><div class="server-version"><span>Aplicación Web</span><strong>v${esc(C.WEB_VERSION)}</strong></div><div class="server-version"><span>Sincronización</span><strong id="apiVersion">Comprobando…</strong></div><p id="versionAdvice" class="muted">Verificando servicios…</p><button id="clearCache" class="secondary">Limpiar caché de datos</button></div><div class="card"><b>Cuenta y criadero</b><p class="muted">Administra tu identidad, fotografía y datos visibles del criadero.</p><button id="openProfile">Mi perfil</button></div><div class="card" id="pushSettings"><b>Notificaciones de mensajes</b><p class="muted" data-push-status aria-live="polite">Comprobando compatibilidad…</p><button type="button" data-push-toggle hidden style="display:none" class="secondary">Activar en este dispositivo</button><button type="button" data-push-test hidden style="display:none" class="secondary">Enviar prueba</button></div><div class="card"><b>Copia de seguridad</b><p class="muted">Descarga tus datos y fotos en un archivo antes de eliminar la cuenta.</p><button id="downloadAccountBackup" class="secondary" type="button">Descargar copia de seguridad</button></div><div class="card"><b>Eliminar cuenta</b><p class="muted">Elimina definitivamente tus datos de CryApp. Esta acción no se puede deshacer.</p><form id="deleteAccountForm"><div class="field"><label>Contraseña actual</label><input name="password" type="password" autocomplete="current-password" required></div><div class="field"><label>Escribe ELIMINAR para confirmar</label><input name="confirmation" required pattern="ELIMINAR" autocomplete="off"></div><button class="danger" type="submit">Eliminar cuenta definitivamente</button></form></div></div></div>`;
  setupPushSettings();
  const apiEl=document.getElementById('apiVersion'), advice=document.getElementById('versionAdvice');
  document.getElementById('clearCache')?.addEventListener('click',()=>{clearDataCache();toast('Caché de datos limpiada')});
  document.getElementById('openProfile')?.addEventListener('click',()=>route('profile'));document.getElementById('downloadAccountBackup')?.addEventListener('click',e=>downloadCryAppBackup(e.currentTarget));document.getElementById('deleteAccountForm')?.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(!confirm('Se eliminarán de forma permanente tu cuenta y los datos asociados. ¿Deseas continuar?'))return;const submit=e.currentTarget.querySelector('button[type="submit"]');submit.disabled=true;try{await api('auth.delete',{password:f.get('password'),confirmation:f.get('confirmation')});const uid=session?.user?.userId||'';for(const k of Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(Boolean)){if(k==='cryapp_truenas_session'||k.startsWith('crycache_')||k.startsWith('cryapp_seen_')||k.startsWith('cryapp_pro_'+uid+'_')||['cry260_gallery','cry260_calendar','cry260_layout','cryapp_open_peer'].includes(k))localStorage.removeItem(k)}session=null;stopMsgPolling();alert('La cuenta y sus datos se eliminaron definitivamente.');location.reload()}catch(x){toast(x.message||'No se pudo eliminar la cuenta');submit.disabled=false}});

  try{const h=await serverHealth();if(apiEl)apiEl.textContent='● Conectado · API v'+(h.version||'—');if(advice)advice.textContent='CryApp está sincronizado y listo.';paintServerHealth(h)}
  catch(e){if(apiEl)apiEl.textContent='● Modo local disponible';if(advice)advice.textContent='No se pudo comprobar la sincronización ahora. La configuración sigue disponible.';}
}
async function messages(){
  stopMsgPolling();
  contentEl.innerHTML=`<section class="connect-v217 cry-chat-workspace" id="cryChatWorkspace">
    <div class="connect-top"><h1>Mensajes</h1><button id="msgNewChat" type="button" class="connect-primary">＋ Nuevo chat</button></div>
    <div class="connect-layout">
      <div class="connect-sidebar" role="region" aria-label="Contactos y conversaciones">
        <div class="connect-tabs"><button class="active" id="tabUsers">Usuarios</button><button id="tabRecent">Conversaciones</button></div>
        <div class="connect-search"><span>⌕</span><input id="msgSearch" placeholder="Buscar nombre, criadero o correo…"><button id="msgRefresh" title="Actualizar">↻</button></div>
        <div id="msgDirectoryInfo" class="connect-info">Cargando usuarios registrados…</div>
        <div id="msgContacts" class="connect-users"></div>
      </div>
      <main class="connect-chat">
        <div id="msgEmpty" class="connect-welcome"><div class="connect-logo"><img src="${ICON.messages}" alt=""></div><h2>Selecciona una conversación</h2><p>Elige un contacto para enviarle un mensaje.</p></div>
        <div id="msgChat" class="msg-chat hidden"><header class="connect-chat-head"><button id="msgBack" class="connect-back" type="button" aria-label="Volver a conversaciones">‹</button><button id="msgPeerProfileBtn" class="connect-peer-profile-btn" type="button" title="Ver perfil"><div id="msgPeerAvatarSlot"><span class="msg-avatar">C</span></div></button><div class="connect-peer"><button id="msgPeerNameBtn" class="connect-peer-name-btn" type="button"><b id="msgPeerName">Criador</b></button><small id="msgPeerFarm">CryApp</small></div><span class="connect-online" id="msgPeerStatus">● Estado desconocido</span></header><div id="msgThread" class="msg-thread"></div><div id="msgAttachPreview" class="msg-attach-preview hidden"></div><div id="msgEmojiPanel" class="cry-chat-emojis" role="group" aria-label="Emojis" hidden></div><form id="msgForm" class="msg-compose connect-compose"><button class="msg-clip" id="msgAttachBtn" type="button" title="Adjuntar foto" aria-label="Adjuntar foto">＋</button><input id="msgFile" class="msg-file-native" type="file" accept="image/*" tabindex="-1" aria-hidden="true"><button type="button" id="msgVoiceBtn" class="msg-clip" aria-label="Grabar nota de voz">🎙</button><textarea id="msgText" rows="1" aria-label="Mensaje" placeholder="Escribe un mensaje…"></textarea><button type="button" class="cry-chat-emoji-toggle" id="msgEmojiToggle" aria-label="Seleccionar emoji" aria-controls="msgEmojiPanel" aria-expanded="false">😊</button><button type="submit" class="msg-send-btn">Enviar ➜</button></form></div>
      </main>
    </div>
    <div id="msgProfileModal" class="connect-profile-modal hidden" role="dialog" aria-modal="true">
      <div class="connect-profile-card">
        <button id="msgProfileClose" class="connect-profile-close" type="button">×</button>
        <div id="msgProfileBody"></div>
      </div>
    </div></section>`;
  cryMsgPeer=null;
  let contacts=[],showRecent=false;
  const workspace=document.getElementById('cryChatWorkspace');
  const $m=id=>document.getElementById(id), list=$m('msgContacts'), search=$m('msgSearch'), info=$m('msgDirectoryInfo');
  function isDeletedContact(x){return x?.deleted===true||String(x?.name||'').trim().toLowerCase()==='cuenta eliminada'||/^deleted\+/i.test(String(x?.email||''))}
  function filtered(){let q=(search?.value||'').trim().toLowerCase();let a=contacts.filter(x=>!isDeletedContact(x)&&(!showRecent||x.lastAt));return a.filter(x=>((x.name||'')+' '+(x.farmName||'')+' '+(x.email||'')).toLowerCase().includes(q))}
  function paintContacts(){
    if(!list)return;
    const scrollTop=list.scrollTop;
    const visible=filtered();
    if(info)info.textContent=visible.length?visible.length+(showRecent?' conversaciones':' usuarios'):'';
    list.innerHTML=visible.length?visible.map(contact=>{
      const active=cryMsgPeer===contact.userId;
      const online=contact.online===true;
      const time=Date.parse(contact.lastAt);
      const date=Number.isFinite(time)?new Date(time):null;
      const when=date?(date.toDateString()===new Date().toDateString()?date.toLocaleTimeString('es-DO',{hour:'2-digit',minute:'2-digit'}):date.toLocaleDateString('es-DO',{day:'numeric',month:'short'})):'';
      return `<button type="button" class="connect-user cry-chat-contact ${active?'active':''}" data-open-peer="${esc(contact.userId)}" aria-pressed="${active}"><span class="cry-chat-contact-avatar">${avatarMarkup(contact)}<i class="cry-chat-dot ${online?'online':'offline'}" aria-label="${online?'En línea':'Desconectado'}"></i></span><span class="cry-chat-contact-copy"><strong>${esc(contact.name||'Criador')}</strong><small>${esc(contact.lastMessage||contact.farmName||contact.email||'Criador CryApp')}</small></span>${when?`<time datetime="${esc(contact.lastAt)}">${esc(when)}</time>`:''}</button>`;
    }).join(''):`<div class="connect-no-users"><b>${showRecent?'Aún no tienes conversaciones':'No encontramos usuarios'}</b></div>`;
    list.scrollTop=scrollTop;
    list.querySelectorAll('[data-open-peer]').forEach(button=>button.onclick=()=>openPeer(button.dataset.openPeer));
  }
  function openUserProfile(pid){
    const p=contacts.find(x=>x.userId===pid);if(!p)return;
    const modal=$m('msgProfileModal'),body=$m('msgProfileBody');if(!modal||!body)return;
    body.innerHTML=`<div class="connect-profile-hero">${avatarMarkup(p,'connect-profile-avatar')}<div><span class="eyebrow">PERFIL CRYAPP</span><h2>${esc(p.name||'Criador')}</h2><p>${esc(p.farmName||'Criador CryApp')}</p></div></div><div class="connect-profile-details"><div><span>Correo</span><b>${esc(p.email||'No disponible')}</b></div><div><span>Criadero</span><b>${esc(p.farmName||'No especificado')}</b></div><div><span>Estado</span><b class="profile-active">● Usuario activo</b></div></div><button id="msgProfileChat" class="connect-primary">💬 Chatear con ${esc(p.name||'este usuario')}</button>`;
    modal.classList.remove('hidden');
    $m('msgProfileChat')?.addEventListener('click',()=>{modal.classList.add('hidden');openPeer(pid)});
  }
  function closeUserProfile(){$m('msgProfileModal')?.classList.add('hidden')}
  $m('msgProfileClose')?.addEventListener('click',closeUserProfile);
  $m('msgProfileModal')?.addEventListener('click',e=>{if(e.target?.id==='msgProfileModal')closeUserProfile()});
  async function loadContacts(silent=false){try{if(info&&!silent)info.textContent='Buscando usuarios registrados…';let r=await api('messages.contacts');if(!list?.isConnected)return;const next=Array.isArray(r.items)?r.items.filter(x=>!isDeletedContact(x)):[];if(!silent||JSON.stringify(contacts)!==JSON.stringify(next)){contacts=next;paintContacts()}if(cryMsgPeer){let p=contacts.find(x=>x.userId===cryMsgPeer),st=$m('msgPeerStatus');if(!p){resetChatAttachments();workspace.classList.remove('has-open-chat');cryMsgPeer=null;stopMsgPolling();$m('msgChat')?.classList.add('hidden');$m('msgEmpty')?.classList.remove('hidden')}if(st&&p){st.textContent=p.online?'● En línea':'● Desconectado';st.style.color=p.online?'#22c55e':'#ef4444';}}if(!silent)refreshMessageBell()}catch(e){if(silent)return;if(info)info.textContent='No se pudo cargar el directorio';if(list)list.innerHTML=`<div class="connect-no-users"><b>Error de conexión</b><span>${esc(e.message)}</span><button id="retryUsers">Reintentar</button></div>`;$m('retryUsers')?.addEventListener('click',loadContacts)}}
  async function openPeer(pid){if(!contacts.some(x=>x.userId===pid))return;if(cryMsgPeer!==pid)resetChatAttachments();workspace.classList.add('has-open-chat');cryMsgPeer=pid;paintContacts();let p=contacts.find(x=>x.userId===pid)||{};$m('msgEmpty')?.classList.add('hidden');$m('msgChat')?.classList.remove('hidden');const peerName=$m('msgPeerName'),peerFarm=$m('msgPeerFarm');if(peerName)peerName.textContent=p.name||'Criador';if(peerFarm)peerFarm.textContent=p.farmName||p.email||'CryApp';let status=$m('msgPeerStatus');if(status){status.textContent=p.online?'● En línea':'● Desconectado';status.style.color=p.online?'#22c55e':'#ef4444';}let av=$m('msgPeerAvatarSlot');if(av)av.innerHTML=avatarMarkup(p);await loadThread(true);stopMsgPolling();cryMsgTimer=setInterval(()=>{if(!document.hidden&&current==='messages'&&cryMsgPeer)loadThread(false)},7000);const peerProfileBtn=$m('msgPeerProfileBtn'),peerNameBtn=$m('msgPeerNameBtn');if(peerProfileBtn)peerProfileBtn.onclick=()=>openUserProfile(pid);if(peerNameBtn)peerNameBtn.onclick=()=>openUserProfile(pid);if(!matchMedia('(max-width:850px)').matches)setTimeout(()=>$m('msgText')?.focus(),80)}
  async function loadThread(scroll){const peerId=cryMsgPeer,token=session?.token,viewerId=session?.user?.userId;if(!peerId||!token||!viewerId)return;try{let r=await api('messages.thread',{peerId}),thread=$m('msgThread');if(!workspace.isConnected||!thread||cryMsgPeer!==peerId||session?.token!==token)return;if(r.viewerId!==viewerId||r.peerId!==peerId){thread.replaceChildren();throw Error('No se pudo verificar la privacidad de esta conversación.')}const a=Array.isArray(r.items)?r.items.filter(m=>(m.senderId===viewerId&&m.recipientId===peerId)||(m.senderId===peerId&&m.recipientId===viewerId)):[];const signature=JSON.stringify(a);if(signature!==threadSignature){threadSignature=signature;const atBottom=thread.scrollHeight-thread.scrollTop-thread.clientHeight<80;thread.innerHTML=a.length?a.map(m=>{let mine=m.senderId===session.user.userId,media=m.attachmentType?`<button type="button" class="secondary" data-media-id="${esc(m.messageId)}" data-media-kind="${m.attachmentType==='image'?'image':'audio'}">${m.attachmentType==='image'?'Ver foto':'Abrir nota de voz'}</button>`:'';return `<div class="msg-row ${mine?'mine':'theirs'}">${mine?'':avatarMarkup(contacts.find(x=>x.userId===cryMsgPeer)||{},'msg-thread-avatar')}<div class="msg-bubble">${media}${m.text?`<p>${esc(m.text)}</p>`:''}<small>${m.createdAt?new Date(m.createdAt).toLocaleString('es-DO',{hour:'2-digit',minute:'2-digit'}):''} ${mine?(m.status==='READ'?'✓✓':'✓'):''}</small></div>${mine?`<button class="msg-delete-own" type="button" data-delete-msg="${esc(m.messageId)}" title="Eliminar para ambos" aria-label="Eliminar mi mensaje para ambos">⋮</button>`:''}</div>`}).join(''):'<div class="connect-first"><b>👋 Inicia la conversación</b><span>Escribe el primer mensaje a este usuario.</span></div>';thread.onclick=async e=>{const btn=e.target.closest('[data-delete-msg]');if(!btn){const media=e.target.closest('[data-media-id]');if(media)await openChatAttachment(media);return}if(!confirm('¿Eliminar este mensaje para ambos usuarios? Esta acción no se puede deshacer.'))return;btn.disabled=true;try{await api('messages.delete',{messageId:btn.dataset.deleteMsg});await loadThread(false);toast('Mensaje eliminado para ambos')}catch(err){btn.disabled=false;toast(err.message)}};for(const button of thread.querySelectorAll('[data-media-id]')){const node=openedMedia.get(button.dataset.mediaId);if(node)button.replaceWith(node)}if(scroll||atBottom)thread.scrollTop=thread.scrollHeight;}const latestIncoming=a.findLast(m=>m.senderId===peerId);if(!document.hidden&&latestIncoming)await api('messages.read',{peerId,messageId:latestIncoming.messageId}).catch(()=>{});refreshMessageBell()}catch(e){toast(e.message)}}
  if(search)search.oninput=paintContacts;const refreshBtn=$m('msgRefresh'),newChatBtn=$m('msgNewChat'),tabUsers=$m('tabUsers'),tabRecent=$m('tabRecent'),backBtn=$m('msgBack');if(refreshBtn)refreshBtn.onclick=loadContacts;if(newChatBtn)newChatBtn.onclick=()=>{if(workspace.classList.contains('has-open-chat'))backBtn?.click();showRecent=false;tabUsers?.classList.add('active');tabRecent?.classList.remove('active');if(search){search.value='';search.focus()}paintContacts()};if(tabUsers)tabUsers.onclick=()=>{showRecent=false;tabUsers.classList.add('active');tabRecent?.classList.remove('active');paintContacts()};if(tabRecent)tabRecent.onclick=()=>{showRecent=true;tabRecent.classList.add('active');tabUsers?.classList.remove('active');paintContacts()};if(backBtn)backBtn.onclick=()=>{resetChatAttachments();setEmojisOpen(false);document.activeElement?.blur();workspace.classList.remove('has-open-chat');$m('msgChat')?.classList.add('hidden');$m('msgEmpty')?.classList.remove('hidden');cryMsgPeer='';stopMsgPolling();paintContacts()};
  const file=$m('msgFile'),preview=$m('msgAttachPreview'),form=$m('msgForm'),text=$m('msgText');
  const voice=$m('msgVoiceBtn'),sendButton=form.querySelector('[type="submit"]');
  let draft,previewUrl,recorder,stream,recordTimer,epoch=0,threadSignature='',sending=false;
  const openedMedia=new Map(),mediaUrls=new Map();
  function mediaElement(url,kind){
   const node=document.createElement(kind==='image'?'img':'audio');
   node.src=url;node.className='msg-media';
   if(kind==='audio')node.controls=true;else node.alt='Foto del mensaje';
   return node;
  }
  function clearPreview(){
   if(previewUrl)URL.revokeObjectURL(previewUrl);
   previewUrl=null;draft=null;file.value='';preview.replaceChildren();preview.classList.add('hidden');
  }
  function setPreview(blob,kind){
   clearPreview();draft={blob,kind};previewUrl=URL.createObjectURL(blob);
   const remove=document.createElement('button');
   remove.type='button';remove.textContent='Quitar adjunto';remove.onclick=clearPreview;
   preview.append(mediaElement(previewUrl,kind),remove);preview.classList.remove('hidden');
  }
  function stopVoice(){
   clearTimeout(recordTimer);
   if(recorder?.state==='recording')recorder.stop();
   stream?.getTracks().forEach(track=>track.stop());stream=null;recorder=null;
   voice.textContent='🎙';voice.setAttribute('aria-label','Grabar nota de voz');
  }
  function resetChatAttachments(){
   epoch++;stopVoice();clearPreview();text.value='';
   for(const url of mediaUrls.values())URL.revokeObjectURL(url);
   mediaUrls.clear();openedMedia.clear();threadSignature='';$m('msgThread')?.replaceChildren();
  }
  cleanupChatMedia=resetChatAttachments;
  async function openChatAttachment(button){
   const token=session?.token,mark=epoch,id=button.dataset.mediaId;
   if(!token)return;
   button.disabled=true;
   try{
    const response=await fetch('/api/modules/message_media/'+encodeURIComponent(id),{
     headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(15000)
    });
    if(!response.ok)throw Error('No se pudo abrir el adjunto.');
    const blob=await response.blob(),kind=button.dataset.mediaKind;
    if(mark!==epoch||token!==session?.token||!button.isConnected)return;
    if(!blob.type.startsWith(kind+'/'))throw Error('Formato de adjunto inválido.');
    const url=URL.createObjectURL(blob),node=mediaElement(url,kind);
    openedMedia.set(id,node);mediaUrls.set(id,url);button.replaceWith(node);
   }catch(error){if(mark===epoch)toast(error.message)}
   finally{button.disabled=false}
  }
  $m('msgAttachBtn').onclick=()=>file.click();
  file.onchange=()=>{
   const photo=file.files[0];
   if(!photo)return;
   if(!photo.type.startsWith('image/'))return toast('Selecciona una foto.');
   if(photo.size>15*1024*1024)return toast('La foto supera 15 MB antes de comprimir.');
   setPreview(photo,'image');
  };
  voice.onclick=async()=>{
   if(recorder?.state==='recording'){stopVoice();return}
   if(!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia)return toast('Este navegador no permite grabar audio aquí.');
   const mark=epoch;voice.disabled=true;
   try{
    const input=await navigator.mediaDevices.getUserMedia({audio:true});
    if(mark!==epoch||!workspace.isConnected){input.getTracks().forEach(track=>track.stop());return}
    stream=input;
    const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));
    if(!mimeType)throw Error('El navegador no admite un formato de audio compatible.');
    const recording=new MediaRecorder(stream,{mimeType,audioBitsPerSecond:48000}),chunks=[];
    recording.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)};
    recording.onstop=()=>{
     if(mark!==epoch||!workspace.isConnected)return;
     const blob=new Blob(chunks,{type:recording.mimeType.split(';')[0]});
     if(!blob.size||blob.size>750000)return toast('La nota de voz está vacía o supera 750 KB.');
     setPreview(blob,'audio');
    };
    recording.onerror=()=>{if(mark===epoch){stopVoice();toast('No se pudo grabar el audio.')}};
    recorder=recording;recorder.start();
    voice.textContent='■';voice.setAttribute('aria-label','Detener grabación');
    recordTimer=setTimeout(stopVoice,60000);
   }catch(error){if(mark===epoch){stopVoice();toast(error.name==='NotAllowedError'?'Permite el acceso al micrófono para grabar.':error.message)}}
   finally{voice.disabled=false}
  };
  const encodeVoice=blob=>new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve({mimeType:blob.type,base64:String(reader.result).split(',')[1]});
   reader.onerror=()=>reject(Error('No se pudo preparar el audio.'));
   reader.readAsDataURL(blob);
  });
  form.onsubmit=async event=>{
   event.preventDefault();if(sending)return;
   if(recorder?.state==='recording')return toast('Detén la grabación y revisa la nota antes de enviarla.');
   const recipientId=cryMsgPeer,token=session?.token,mark=epoch,value=text.value.trim(),selected=draft;
   if(!recipientId||(!value&&!selected))return;
   sending=true;sendButton.disabled=true;sendButton.textContent='Enviando…';
   try{
    const attachment=selected?(selected.kind==='image'?await file64(selected.blob):await encodeVoice(selected.blob)):null;
    if(attachment?.base64?.length>1000000)throw Error('El adjunto supera 750 KB. Usa una foto más pequeña o un audio más corto.');
    if(mark!==epoch||token!==session?.token||!workspace.isConnected)return;
    await api('messages.send',{recipientId,text:value,attachment});
    if(mark!==epoch||token!==session?.token)return;
    text.value='';if(draft===selected)clearPreview();
    await loadThread(true);await loadContacts();
   }catch(error){if(mark===epoch)toast(error.message)}
   finally{sending=false;sendButton.disabled=false;sendButton.textContent='Enviar ➜'}
  };
  const emojiPanel=$m('msgEmojiPanel'),emojiToggle=$m('msgEmojiToggle');
  const setEmojisOpen=open=>{
    emojiPanel.hidden=!open;
    emojiToggle.setAttribute('aria-expanded',String(open));
  };
  for(const emoji of ['😀','😂','😊','😍','😎','🤔','😢','😮','👍','👎','🙌','👏','🙏','🤝','💪','❤️','🔥','✅','🎉','🐓','🐔','🐣','📸','💬']){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=emoji;
    emojiPanel.append(button);
  }
  emojiToggle.onclick=()=>setEmojisOpen(emojiPanel.hidden);
  emojiPanel.onclick=event=>{
    const button=event.target.closest('button');
    if(!button)return;
    text.setRangeText(button.textContent,text.selectionStart,text.selectionEnd,'end');
    setEmojisOpen(false);
    text.focus();
  };
  workspace.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!emojiPanel.hidden){
      setEmojisOpen(false);
      emojiToggle.focus();
    }
  });
  const viewport=window.visualViewport;
  const sizeMobileChat=()=>{
    workspace.style.setProperty('--cry-chat-height',(viewport?.height||window.innerHeight)+'px');
    workspace.style.setProperty('--cry-chat-top',(viewport?.offsetTop||0)+'px');
  };
  sizeMobileChat();
  viewport?.addEventListener('resize',sizeMobileChat);
  viewport?.addEventListener('scroll',sizeMobileChat);
  await loadContacts();let presenceTimer=setInterval(()=>{if(!list?.isConnected){clearInterval(presenceTimer);viewport?.removeEventListener('resize',sizeMobileChat);viewport?.removeEventListener('scroll',sizeMobileChat);return;}if(!document.hidden)loadContacts(true)},15000);let pending=localStorage.getItem('cryapp_open_peer');if(pending&&contacts.some(x=>x.userId===pending)){localStorage.removeItem('cryapp_open_peer');openPeer(pending)}
}
async function crySubscriptionsPage(){
 const [st,requests,ss]=await Promise.all([api('subscriptions.status'),api('subscriptions.requests'),tnRequest('/api/stripe/status').catch(()=>null)]);crySubscription=st;
 const money=n=>'US$ '+new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
 const TIERS={free:{label:'Básico',tier:null,m:0,y:0,txt:'Registro de ejemplares, árbol genealógico básico y perfil.'},pro:{label:'Intermedio',tier:'intermedio',m:15.99,y:159.90,txt:'Todo Básico más pedigrí, consanguinidad, reproducción, Centro PRO, eventos y comunidad.'},premium:{label:'Premium',tier:'premium',m:25.99,y:259.90,txt:'Todo Intermedio más estadísticas avanzadas, IA y reportes.'}};
 const cur=st.plan||'free',src=ss?.source||'none',endTxt=st.endsAt?new Date(st.endsAt).toLocaleDateString('es-DO'):'';
 const status=cur==='free'?'Plan actual: <strong>Básico</strong> (gratis). Tus datos siguen guardados.':`Plan actual: <strong>${esc(TIERS[cur]?.label||cur)}</strong>${src==='trial'?' · prueba gratuita de 1 mes':''} · ${ss?.cancelAtPeriodEnd?'termina':'vence'} el ${esc(endTxt)}${src==='trial'?'. Después vuelves a Básico sin cargos ni pérdida de datos.':''}`;
 const stripeActive=src==='stripe'&&!!ss?.stripeStatus;
 let interval='monthly';
 const draw=()=>{
  contentEl.innerHTML=`<div class="panel"><span class="eyebrow">MEMBRESÍAS CRYAPP</span><h2>Elige tu plan</h2><p>${status}</p><div class="toolbar"><button class="${interval==='monthly'?'':'secondary'}" data-iv="monthly">Mensual</button><button class="${interval==='yearly'?'':'secondary'}" data-iv="yearly">Anual</button></div><div class="cry-plan-grid">${Object.entries(TIERS).map(([id,t])=>{const price=interval==='monthly'?t.m:t.y;const isCur=id===cur&&(id==='free'||stripeActive||src!=='stripe');const act=id==='free'?'':(src==='manual'&&cur!=='free'?'<button disabled>Suscripción manual activa</button>':stripeActive?`<button data-change="${t.tier}" ${isCur?'disabled':''}>${isCur?'Plan actual':'Cambiar a '+t.label}</button>`:`<button data-buy="${t.tier}">Suscribirme a ${t.label}</button>`);return `<div class="cry-plan-card"><span>${t.label.toUpperCase()}${isCur?' · ACTUAL':''}</span><h2>${id==='free'?'US$ 0.00':money(price)}</h2><p>${id==='free'?'Gratis':interval==='monthly'?'por mes':'por año'}</p><p>${t.txt}</p>${act}</div>`}).join('')}</div>${stripeActive?`<p>${ss.cancelAtPeriodEnd?'Tu suscripción se cancelará al final del periodo. <button id="cryResume">Reanudar</button>':'<button class="secondary" id="cryCancel">Cancelar al final del periodo</button>'}</p>`:''}<h3>Mis solicitudes manuales</h3><div class="cry-request-list">${(requests.items||[]).length?requests.items.map(x=>`<div>${esc(x.plan_id.toUpperCase())} · ${esc(x.status)} · ${esc(new Date(x.created_at).toLocaleDateString('es-DO'))}</div>`).join(''):'No tienes solicitudes.'}</div><p class="muted">Los pagos se procesan con Stripe (modo de prueba). No compartas datos de tarjeta fuera del Checkout seguro.</p></div>`;
  contentEl.querySelectorAll('[data-iv]').forEach(b=>b.onclick=()=>{interval=b.dataset.iv;draw()});
  contentEl.querySelectorAll('[data-buy]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const r=await tnRequest('/api/stripe/checkout','POST',{tier:b.dataset.buy,interval});location.href=r.url}catch(e){toast(e.message);b.disabled=false}});
  contentEl.querySelectorAll('[data-change]').forEach(b=>b.onclick=async()=>{if(!confirm('¿Cambiar de plan? Stripe calculará el ajuste proporcional.'))return;b.disabled=true;try{await tnRequest('/api/stripe/change-plan','POST',{tier:b.dataset.change,interval});toast('Plan actualizado');await cryRefreshPlan();renderNav();crySubscriptionsPage()}catch(e){toast(e.message);b.disabled=false}});
  const cb=document.getElementById('cryCancel');if(cb)cb.onclick=async()=>{if(!confirm('Mantendrás el acceso hasta el final del periodo pagado. ¿Cancelar?'))return;try{await tnRequest('/api/stripe/cancel','POST',{});toast('Cancelación programada');crySubscriptionsPage()}catch(e){toast(e.message)}};
  const rb=document.getElementById('cryResume');if(rb)rb.onclick=async()=>{try{await tnRequest('/api/stripe/resume','POST',{});toast('Suscripción reanudada');crySubscriptionsPage()}catch(e){toast(e.message)}};
 };
 draw();
}

function externalModule(r,n){let msg=r==='ai'?'CryAI necesita una clave/API de Gemini configurada en el servidor.':r==='messages'?'El chat en tiempo real necesita Firebase/servicio realtime para entrega, leído, multimedia y push.':'Las suscripciones necesitan conectar la pasarela de pago que elijas.';contentEl.innerHTML=`<div class="panel"><h3>${esc(n)}</h3><p>${msg}</p><span class="badge warn">Integración externa pendiente</span></div>`}
function openPhoto(src){let m=document.getElementById('photoModal');if(!m){m=document.createElement('div');m.id='photoModal';m.className='photo-modal';m.innerHTML='<button class="photo-close" aria-label="Cerrar">×</button><img alt="Fotografía completa del ejemplar">';document.body.appendChild(m);m.onclick=e=>{if(e.target===m||e.target.classList.contains('photo-close'))m.classList.remove('show')}}m.querySelector('img').src=src;m.classList.add('show')}
loginForm.onsubmit=async e=>{
 e.preventDefault();
 const emailInput=document.getElementById('email');
 const passwordInput=document.getElementById('password');
 const submit=loginForm.querySelector('button[type="submit"],button:not([type])');
 const address=(emailInput?.value||'').trim();
 const secret=passwordInput?.value||'';
 if(!address||!secret){authStatus.textContent='Escribe tu correo y contraseña.';return}
 if(submit){submit.disabled=true;submit.textContent='Verificando…'}
 authStatus.textContent='Comprobando tus datos…';
 try{
   const result=await api('auth.login',{email:address,password:secret});
   session={token:result.token,user:result.user};
   localStorage.setItem('cryapp_truenas_session',JSON.stringify(session));
   authStatus.textContent='Acceso correcto. Abriendo CryApp…';
   await enter();
 }catch(error){
   console.error('No se pudo iniciar sesión:',error);
   auth.classList.remove('hidden');
   app.classList.add('hidden');
   authStatus.textContent=error?.message||'No se pudo iniciar sesión. Revisa tus datos e inténtalo de nuevo.';
 }finally{
   if(submit){submit.disabled=false;submit.textContent='Iniciar sesión'}
 }
};
function cryShowLogin(){registerForm.classList.add('hidden');loginForm.classList.remove('hidden');['loginIntro','showForgot','showRegister','authSeparator','cry-auth-features'].forEach(id=>document.getElementById(id)?.classList.remove('hidden'));document.getElementById('registerBack')?.classList.add('hidden');authStatus.textContent=''}function cryShowRegistration(){loginForm.classList.add('hidden');['loginIntro','showForgot','showRegister','authSeparator','cry-auth-features'].forEach(id=>document.getElementById(id)?.classList.add('hidden'));registerForm.classList.remove('hidden');document.getElementById('registerBack')?.classList.remove('hidden');authStatus.textContent='';regEmail.focus()}showRegister.onclick=cryShowRegistration;document.getElementById('registerBack').onclick=cryShowLogin;registerForm.onsubmit=async e=>{e.preventDefault();const email=regEmail.value.trim(),password=regPassword.value,name=regName.value.trim();if(name.length<2){authStatus.textContent='Escribe tu nombre o criadero (mínimo 2 caracteres).';return}if(password.length<12||password.length>72){authStatus.textContent='La contraseña debe tener entre 12 y 72 caracteres.';return}const btn=registerForm.querySelector('button[type="submit"],button:not([type])');if(btn)btn.disabled=true;authStatus.textContent='Creando tu cuenta…';try{await api('auth.register',{email,password,name});cryShowLogin();authStatus.textContent='Cuenta creada. Iniciando sesión…';try{const login=await api('auth.login',{email,password});session={token:login.token,user:login.user};localStorage.setItem('cryapp_truenas_session',JSON.stringify(session));regPassword.value='';document.getElementById('password').value='';authStatus.textContent='';toast('Bienvenido a CryApp');await enter()}catch(loginError){document.getElementById('email').value=email;regPassword.value='';authStatus.textContent='La cuenta fue creada, pero no se pudo iniciar sesión automáticamente: '+loginError.message+'. Intenta iniciar sesión manualmente.'}}catch(x){authStatus.textContent=x.message}finally{if(btn)btn.disabled=false}};
logout.onclick=async()=>{cleanupChatMedia?.();await disconnectPushDevice().catch(()=>{});try{await api('auth.logout')}catch{}localStorage.removeItem('cryapp_truenas_session');localStorage.removeItem('cryapp_open_peer');location.reload()};
window.addEventListener('storage',event=>{
 if(event.key!=='cryapp_truenas_session'||!session?.token)return;
 let nextToken;
 try{nextToken=JSON.parse(event.newValue||'null')?.token}catch{}
 if(nextToken===session.token)return;
 cleanupChatMedia?.();
 session=null;
 stopMsgPolling();
 clearInterval(cryBellTimer);
 contentEl?.replaceChildren();
 document.getElementById('notificationCenter')?.remove();
 location.reload();
});
window.addEventListener('hashchange',()=>{if(session?.token&&!openPushMessages())openBirdFromQr()});
boot();

const androidBtn=document.getElementById('androidDownload');if(androidBtn)androidBtn.onclick=e=>{if(!C.ANDROID_APP_URL){e.preventDefault();toast('La app Android estará disponible próximamente.');}else androidBtn.href=C.ANDROID_APP_URL};

// V1.6 acciones rápidas
const fabMain=document.getElementById('fabMain'),fabMenu=document.getElementById('fabMenu');if(fabMain&&fabMenu){fabMain.onclick=()=>fabMenu.classList.toggle('show');fabMenu.onclick=e=>{let b=e.target.closest('[data-fab]');if(b){fabMenu.classList.remove('show');route(b.dataset.fab)}}}


/* CryApp 2.6.0 - non-invasive client features */
const cry260={page:0,pageSize:36,layout:localStorage.getItem('cry260_layout')||'grid',galleryKey:'cry260_gallery',calendarKey:'cry260_calendar'};
function cry260Records(key){try{const x=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(x)?x:[]}catch{return[]}}
function cry260Store(key,items){try{localStorage.setItem(key,JSON.stringify(items))}catch(e){toast('Sin espacio local disponible')}}
function cry260Safe(s){return esc(String(s??''))}
function cry260Qr(text){return 'https://api.qrserver.com/v1/create-qr-code/?size=210x210&data='+encodeURIComponent(text)}
function cry260OpenQR(id){const b=(cache.birds||[]).find(x=>String(x.birdId)===String(id));if(!b)return;const url=location.origin+location.pathname+'#ejemplar='+encodeURIComponent(id);const layer=document.createElement('div');layer.className='cry260-overlay';layer.innerHTML=`<section class="cry260-dialog"><button class="secondary" data-close>✕ Cerrar</button><h2>QR del ejemplar</h2><p>${cry260Safe(birdIdentity(b))}</p><img class="cry260-qr" src="${cry260Qr(url)}" alt="QR del ejemplar"><p class="muted">Identificador: ${cry260Safe(id)}. El enlace requiere iniciar sesión para consultar datos privados.</p><button data-print>Imprimir QR</button></section>`;document.body.append(layer);layer.onclick=e=>{if(e.target===layer||e.target.closest('[data-close]'))layer.remove();if(e.target.closest('[data-print]'))window.print()}}
function cry260Gallery(id){const b=(cache.birds||[]).find(x=>String(x.birdId)===String(id));if(!b)return;const layer=document.createElement('div');layer.className='cry260-overlay';const all=()=>cry260Records(cry260.galleryKey).filter(x=>x.id===id);function draw(){layer.innerHTML=`<section class="cry260-dialog"><div class="toolbar"><h2>Galería · ${cry260Safe(b.name)}</h2><button class="secondary" data-close>✕</button></div><p class="muted">Galería local de este navegador; las fotos adicionales no se sincronizan con Drive.</p><div class="cry260-gallery">${[...(b.photoUrl?[{url:b.photoUrl,main:true}]:[]),...all()].map((x,i)=>`<div><img loading="lazy" src="${cry260Safe(x.url)}"><div>${x.main?'Foto principal':`<button data-remove="${i-Number(!!b.photoUrl)}" class="secondary">Eliminar</button>`}</div></div>`).join('')}</div><label class="cry260-upload">Añadir fotografía <input type="file" id="cry260GalleryFile" accept="image/*"></label></section>`;layer.querySelector('#cry260GalleryFile').onchange=async e=>{let f=e.target.files?.[0];if(!f)return;if(f.size>4000000){toast('Elige una imagen menor de 4 MB');return}let i=new Image();i.src=URL.createObjectURL(f);await i.decode();let c=document.createElement('canvas'),scale=Math.min(1,900/Math.max(i.width,i.height));c.width=Math.round(i.width*scale);c.height=Math.round(i.height*scale);c.getContext('2d').drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(i.src);let records=cry260Records(cry260.galleryKey);records.push({id,url:c.toDataURL('image/jpeg',.68)});cry260Store(cry260.galleryKey,records);draw()}}draw();layer.onclick=e=>{if(e.target===layer||e.target.closest('[data-close]'))layer.remove();const rm=e.target.closest('[data-remove]');if(rm){const own=all(),chosen=own[Number(rm.dataset.remove)];cry260Store(cry260.galleryKey,cry260Records(cry260.galleryKey).filter(x=>x!==chosen));draw()}};document.body.append(layer)}
let incubationNoticeCache;
async function upcomingIncubationNotices(){
 const token=session?.token;
 if(!token)return [];
 if(incubationNoticeCache?.token!==token||Date.now()-incubationNoticeCache.at>300000){
  const entry={token,at:Date.now(),request:api('crosses.list')};
  incubationNoticeCache=entry;
  entry.request.catch(()=>{if(incubationNoticeCache===entry)incubationNoticeCache=null});
 }
 const result=await incubationNoticeCache.request;
 const now=new Date();
 const today=new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())).toISOString().slice(0,10);
 const limit=new Date(Date.parse(today+'T00:00:00Z')+2*86400000).toISOString().slice(0,10);
 return (Array.isArray(result.items)?result.items:[]).flatMap(incubationReminders)
  .filter(event=>event.date>=today&&event.date<=limit)
  .map(event=>({type:'event',icon:'📅',title:event.title,text:formatDateDO(event.date),route:'prohub',time:event.date}));
}
function incubationReminders(cross){
 const start=String(cross.incubationDate||'').slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||Number(cross.born)>0)return [];
 const base=Date.parse(start+'T00:00:00Z');
 if(!Number.isFinite(base)||new Date(base).toISOString().slice(0,10)!==start)return [];
 return [[0,'Inicio de incubación'],[7,'Primera revisión'],[14,'Segunda revisión'],[21,'Nacimiento estimado']].map(([day,title])=>({
  date:new Date(base+day*86400000).toISOString().slice(0,10),title:title+' · '+cross.crossNumber
 }));
}
async function loadIncubationCalendar(layer,selectedId=''){
 const target=layer.querySelector('[data-incubation-calendar]');
 if(!target||cryLocked('prohub'))return;
 const token=session?.token;
 try{
  const {items}=await api('crosses.list');
  if(!target.isConnected||session?.token!==token)return;
  const crosses=Array.isArray(items)?items:[];
  const upcoming=crosses.flatMap(incubationReminders).sort((a,b)=>a.date.localeCompare(b.date));
  target.innerHTML=`<h3>Recordatorios de cruces</h3>${crosses.length?`<form data-incubation-form class="cry260-event-form"><label>Cruce<select name="crossId" required><option value="">Selecciona un cruce</option>${crosses.map(c=>`<option value="${esc(c.crossId)}"${c.crossId===selectedId?' selected':''}>${esc(c.crossNumber)}</option>`).join('')}</select></label><label>Inicio de incubación<input name="incubationDate" type="date"></label><button type="submit">Guardar fecha</button></form><p class="muted">Usa la fecha real de inicio. Deja el campo vacío para quitar esos recordatorios.</p>`:'<p class="muted">Aún no hay cruces registrados.</p>'}<div class="cry260-event-list">${upcoming.map(event=>`<div class="cry260-event"><b>${esc(formatDateDO(event.date))}</b><span>${esc(event.title)}</span></div>`).join('')||'<p class="muted">Sin fechas de incubación programadas.</p>'}</div>`;
  const form=target.querySelector('[data-incubation-form]');
  if(!form)return;
  const crossField=form.elements.namedItem('crossId'),dateField=form.elements.namedItem('incubationDate');
  const fill=()=>{
   const choice=crosses.find(c=>c.crossId===crossField.value);
   dateField.value=String(choice?.incubationDate||'').slice(0,10);
   dateField.min=String(choice?.crossDate||'').slice(0,10);
  };
  crossField.onchange=fill;
  fill();
  form.onsubmit=async event=>{
   event.preventDefault();
   const button=form.querySelector('button');
   button.disabled=true;
   try{
    const crossId=crossField.value;
    await api('crosses.incubation',{crossId,date:dateField.value||null});
    incubationNoticeCache=null;
    refreshMessageBell();
    toast('Calendario actualizado');
    await loadIncubationCalendar(layer,crossId);
   }catch(error){toast(error.message)}
   finally{button.disabled=false}
  };
 }catch(error){if(target.isConnected&&session?.token===token)target.textContent='No se pudieron cargar los cruces. '+error.message}
}
function cry260Calendar(){document.getElementById('cry260CalendarOverlay')?.remove();const layer=document.createElement('div');layer.id='cry260CalendarOverlay';layer.className='cry260-overlay';const render=()=>{const events=cry260Records(cry260.calendarKey).sort((a,b)=>a.date.localeCompare(b.date));layer.innerHTML=`<section class="cry260-dialog"><div class="toolbar"><h2>Calendario del criadero</h2><button data-close class="secondary">✕</button></div><p class="muted">Agenda privada guardada en este navegador. Los eventos existentes del servidor siguen en su sección original.</p><form id="cry260EventForm" class="cry260-event-form"><input name="date" type="date" required><input name="title" placeholder="Nacimiento, revisión, incubación…" maxlength="90" required><button>Guardar</button></form><div class="cry260-event-list">${events.map((x,i)=>`<div class="cry260-event"><b>${cry260Safe(x.date)}</b><span>${cry260Safe(x.title)}</span><button class="secondary" data-remove="${i}">Eliminar</button></div>`).join('')||'<p class="muted">Sin eventos locales.</p>'}</div><div data-incubation-calendar></div></section>`;loadIncubationCalendar(layer);layer.querySelector('#cry260EventForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),v=cry260Records(cry260.calendarKey);v.push({date:String(f.get('date')),title:String(f.get('title'))});cry260Store(cry260.calendarKey,v);render()}};document.body.append(layer);render();layer.onclick=e=>{if(e.target===layer||e.target.closest('[data-close]'))layer.remove();const b=e.target.closest('[data-remove]');if(b){const a=cry260Records(cry260.calendarKey).sort((x,y)=>x.date.localeCompare(y.date));a.splice(Number(b.dataset.remove),1);cry260Store(cry260.calendarKey,a);render()}}}
function cry260Enhance(){if(!document.querySelector('#cry260Tools')){let bar=document.createElement('div');bar.id='cry260Tools';bar.className='cry260-tools';bar.innerHTML='<button id="cry260Calendar" class="secondary">▦ Calendario</button><button id="cry260Layout" class="secondary">▦ Vista compacta</button>';contentEl?.prepend(bar);bar.querySelector('#cry260Calendar').onclick=cry260Calendar;bar.querySelector('#cry260Layout').onclick=()=>{cry260.layout=cry260.layout==='grid'?'compact':'grid';localStorage.setItem('cry260_layout',cry260.layout);cry260ApplyLayout()}}cry260ApplyLayout();document.querySelectorAll('.bird-card').forEach(card=>{if(card.querySelector('.cry260-card-actions'))return;const id=card.querySelector('[data-view]')?.dataset.view;if(!id)return;let div=document.createElement('div');div.className='cry260-card-actions';div.innerHTML=`<button class="secondary" data-qr="${cry260Safe(id)}">QR</button><button class="secondary" data-gallery="${cry260Safe(id)}">Galería</button>`;card.append(div)});if(!contentEl.dataset.cry260Click){contentEl.dataset.cry260Click='1';contentEl.addEventListener('click',e=>{let qr=e.target.closest('[data-qr]'),gal=e.target.closest('[data-gallery]');if(qr)cry260OpenQR(qr.dataset.qr);if(gal)cry260Gallery(gal.dataset.gallery)})}}
function cry260ApplyLayout(){contentEl?.classList.toggle('cry260-compact',cry260.layout==='compact');const b=document.getElementById('cry260Layout');if(b)b.textContent=cry260.layout==='compact'?'▦ Vista cómoda':'▦ Vista compacta'}
(function(){if(typeof MutationObserver==='undefined')return;let pending=false;const mo=new MutationObserver(()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;if(contentEl?.querySelector('.panel, .hero-pro'))cry260Enhance()})});const start=()=>{if(contentEl)mo.observe(contentEl,{childList:true,subtree:false})};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start()})();

// V2.6.1: recuperación desde el login
(function(){
 const el=id=>document.getElementById(id),form=el('resetForm');if(!form)return;
 el('showForgot').addEventListener('click',()=>{form.classList.remove('hidden');el('loginForm').classList.add('hidden');el('loginIntro').classList.add('hidden');el('showForgot').classList.add('hidden');el('showRegister').classList.add('hidden');el('authSeparator').classList.add('hidden');el('cry-auth-features').classList.add('hidden');el('resetBackTop').classList.remove('hidden');el('registerForm')?.classList.add('hidden');el('resetEmail').value=el('email')?.value||'';el('resetEmail').focus()});
 const closeReset=()=>{form.classList.add('hidden');el('loginForm').classList.remove('hidden');['loginIntro','showForgot','showRegister','authSeparator','cry-auth-features'].forEach(id=>el(id)?.classList.remove('hidden'));el('resetBackTop').classList.add('hidden');el('resetEmailStep').classList.remove('hidden');el('resetConfirmFields').classList.add('hidden');el('resetStatus').textContent=''};el('resetClose').addEventListener('click',closeReset);el('resetBackTop').addEventListener('click',closeReset);
 el('resetRequestBtn').addEventListener('click',async()=>{const btn=el('resetRequestBtn'),status=el('resetStatus');btn.disabled=true;status.textContent='Enviando solicitud…';try{const r=await api('auth.reset.request',{email:el('resetEmail').value.trim()});status.textContent=r.message||'Revisa tu correo.';el('resetConfirmFields').classList.remove('hidden');el('resetEmailStep').classList.add('hidden')}catch(e){status.textContent=e.message}finally{btn.disabled=false}});
 el('resetConfirmBtn').addEventListener('click',async()=>{const btn=el('resetConfirmBtn'),status=el('resetStatus');btn.disabled=true;try{if(el('resetNewPassword').value!==el('resetRepeatPassword').value)throw Error('Las contraseñas no coinciden');const r=await api('auth.reset.confirm',{email:el('resetEmail').value.trim(),code:el('resetCode').value.trim(),newPassword:el('resetNewPassword').value});status.textContent=r.message||'Contraseña actualizada';el('resetNewPassword').value='';if(r.ok){el('email').value=el('resetEmail').value;setTimeout(closeReset,1300)}}catch(e){status.textContent=e.message}finally{btn.disabled=false}});
})();

/* CryApp 2.7.5: acceso rápido a CryAI; sin controles flotantes de efectos. */
(function(){
 function init(){
   document.getElementById('cryVisualToggle')?.remove();
   if(document.getElementById('cryAIQuick'))return;
   const btn=document.createElement('button');btn.type='button';btn.id='cryAIQuick';btn.className='cry-ai-quick';btn.textContent='✦ CryAI';btn.title='Abrir asistente CryAI';
   btn.onclick=()=>{if(typeof route==='function')route('ai')};
   document.body.appendChild(btn);
   const observer=new MutationObserver(()=>{const app=document.getElementById('app');btn.hidden=!app||app.classList.contains('hidden')||(typeof current!=='undefined'&&current==='ai')});
   observer.observe(document.getElementById('app')||document.body,{attributes:true,attributeFilter:['class']});
   const oldRoute=window.route; // navegación normal conserva sus funciones
   btn.hidden=document.getElementById('app')?.classList.contains('hidden')!==false;
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

// CryAI Gemini PRO - chat conectado exclusivamente al servidor (/api/ai/ask).
let cryAIChat=[];
async function cryAIRender(){if(cryLocked('ai')){cryLockScreen('ai');return;}
 contentEl.innerHTML=`<div class="cryai-wrap"><div class="cryai-heading"><div class="cryai-mark">✦</div><div><h2>CryAI · Asistente inteligente</h2><p>Consultas sobre tu criadero, registros, genealogía y bienestar animal.</p></div></div><div id="cryaiChat" class="cryai-chat"><div class="cryai-message assistant">¡Hola! Soy CryAI. Puedo ayudarte con tus ejemplares y los registros de tu criadero. ¿Qué deseas consultar?</div></div><form id="cryaiForm" class="cryai-form"><textarea id="cryaiQuestion" rows="2" maxlength="1800" placeholder="Escribe tu pregunta a CryAI…" required></textarea><div class="cryai-tools"><label><input id="cryaiContext" type="checkbox" checked> Incluir mis ejemplares registrados</label><button id="cryaiSend" type="submit">Enviar ✦</button></div></form><p class="cryai-note">CryAI puede equivocarse. Para problemas de salud, consulta a un veterinario. Tu consulta se envía a Gemini a través del servidor.</p></div>`;
 const form=document.getElementById('cryaiForm'), q=document.getElementById('cryaiQuestion'), chat=document.getElementById('cryaiChat'), btn=document.getElementById('cryaiSend');
 function add(text,who){let el=document.createElement('div');el.className='cryai-message '+who;el.textContent=text;chat.appendChild(el);chat.scrollTop=chat.scrollHeight;return el}
 form.onsubmit=async e=>{e.preventDefault();let question=q.value.trim();if(!question)return;q.value='';add(question,'user');btn.disabled=true;btn.textContent='Consultando…';let wait=add('CryAI está pensando…','assistant');try{let context=[];if(document.getElementById('cryaiContext').checked){try{let birds=await api('birds.list');context=(birds.items||[]).slice(0,40).map(b=>({nombre:b.name,placa:b.plate,sexo:b.sex,nacimiento:b.birthDate,padre:b.fatherId,madre:b.motherId}));}catch(e){console.warn('CryAI contexto no disponible',e)}}let result=await api('ai.ask',{question,history:cryAIChat.slice(-8),birds:context});wait.textContent=result.answer||'No recibí respuesta.';cryAIChat.push({role:'user',content:question},{role:'assistant',content:result.answer||''});if(cryAIChat.length>12)cryAIChat=cryAIChat.slice(-12)}catch(err){wait.textContent=(/Acción API no válida: ai\.ask/i.test(err.message||'')?'El servidor de CryApp no tiene activada la función CryAI. Actualiza el archivo GS incluido y vuelve a publicar una versión nueva en Implementar → Gestionar implementaciones.':'No se pudo consultar CryAI: '+(err.message||'Error de conexión'))}finally{btn.disabled=false;btn.textContent='Enviar ✦';chat.scrollTop=chat.scrollHeight}};
}

(function(){const m=/[?&]checkout=(success|cancel)/.exec(location.search);if(m){history.replaceState(null,'',location.pathname);setTimeout(()=>{try{toast(m[1]==='success'?'Pago recibido. Tu plan se activará en unos segundos.':'Checkout cancelado')}catch{}},1500)}})();
