'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

function storageConfig(){
  const endpoint=process.env.S3_ENDPOINT;
  const bucket=process.env.S3_BUCKET;
  const accessKey=process.env.S3_ACCESS_KEY_ID;
  const secretKey=process.env.S3_SECRET_ACCESS_KEY;
  if(!endpoint||!bucket||!accessKey||!secretKey)return null;
  return {
    endpoint,bucket,accessKey,secretKey,
    region:process.env.S3_REGION||'auto',
    urlStyle:(process.env.S3_URL_STYLE||'virtual').toLowerCase()
  };
}
function sha256(value){return crypto.createHash('sha256').update(value).digest('hex')}
function hmac(key,value,encoding){return crypto.createHmac('sha256',key).update(value).digest(encoding)}
function encodeSegment(value){return encodeURIComponent(value).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())}
function signedRequest(method,key,body,contentType){
  const cfg=storageConfig();
  if(!cfg)return null;
  const target=new URL(cfg.endpoint);
  // Do not assign '' back to target.pathname: for https URLs the setter normalizes it to '/',
  // which made the former `while(endsWith('/'))` loop spin forever (blocking the whole process).
  const basePath=target.pathname.replace(/\/+$/,'');
  const keyPath=String(key).split('/').map(encodeSegment).join('/');
  if(cfg.urlStyle==='path'){
    target.pathname=[basePath,encodeSegment(cfg.bucket),keyPath].filter(Boolean).join('/');
  }else{
    target.hostname=cfg.bucket+'.'+target.hostname;
    target.pathname=[basePath,keyPath].filter(Boolean).join('/');
  }
  target.search='';
  const now=new Date();
  const amzDate=now.toISOString().slice(0,19).replaceAll('-','').replaceAll(':','')+'Z';
  const dateStamp=amzDate.slice(0,8);
  const payloadHash=sha256(body||Buffer.alloc(0));
  const nl=String.fromCharCode(10);
  const canonicalHeaders=['host:'+target.host,'x-amz-content-sha256:'+payloadHash,'x-amz-date:'+amzDate].join(nl)+nl;
  const signedHeaders='host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest=[method,target.pathname,'',canonicalHeaders,signedHeaders,payloadHash].join(nl);
  const scope=dateStamp+'/'+cfg.region+'/s3/aws4_request';
  const stringToSign=['AWS4-HMAC-SHA256',amzDate,scope,sha256(canonicalRequest)].join(nl);
  const kDate=hmac('AWS4'+cfg.secretKey,dateStamp);
  const kRegion=hmac(kDate,cfg.region);
  const kService=hmac(kRegion,'s3');
  const kSigning=hmac(kService,'aws4_request');
  const signature=hmac(kSigning,stringToSign,'hex');
  const headers={'x-amz-date':amzDate,'x-amz-content-sha256':payloadHash,
    Authorization:'AWS4-HMAC-SHA256 Credential='+cfg.accessKey+'/'+scope+', SignedHeaders='+signedHeaders+', Signature='+signature};
  if(contentType)headers['Content-Type']=contentType;
  return {target,headers};
}
async function objectRequest(method,key,body,contentType){
  const signed=signedRequest(method,key,body,contentType);
  if(!signed)return null;
  return fetch(signed.target,{method,headers:signed.headers,signal:AbortSignal.timeout(15000),body:method==='GET'||method==='DELETE'?undefined:body});
}
async function savePhoto(filename,bytes,mimeType){
  if(storageConfig()){
    const response=await objectRequest('PUT',filename,bytes,mimeType);
    if(!response?.ok)throw Error('No se pudo guardar la fotografía en el almacenamiento persistente ('+(response?.status||'sin respuesta')+').');
    return 'object-storage';
  }
  const folder=process.env.CRYAPP_UPLOAD_DIR||'/data/cryapp-uploads';
  await fs.mkdir(folder,{recursive:true});
  await fs.writeFile(path.join(folder,filename),bytes,{flag:'wx',mode:0o644});
  return 'local';
}
async function readPhoto(filename){
  if(storageConfig()){
    for(const key of [filename,'photos/'+filename,'ejemplares/'+filename]){
      const response=await objectRequest('GET',key);
      if(response?.status===404)continue;
      if(!response?.ok)throw Error('Almacenamiento de fotos respondió HTTP '+(response?.status||'sin respuesta'));
      return {body:Buffer.from(await response.arrayBuffer()),contentType:response.headers.get('content-type')||''};
    }
  }
  const folder=process.env.CRYAPP_UPLOAD_DIR||'/data/cryapp-uploads';
  try {
    const body=await fs.readFile(path.join(folder,filename));
    const type=filename.endsWith('.png')?'image/png':filename.endsWith('.webp')?'image/webp':'image/jpeg';
    return {body,contentType:type};
  } catch(error) {
    if(error.code==='ENOENT')return null;
    throw error;
  }
}
async function deletePhoto(filename){
  if(storageConfig()){
    const response=await objectRequest('DELETE',filename);
    if(response&&!response.ok&&response.status!==404)throw Error('No se pudo limpiar la foto del almacenamiento persistente.');
    return;
  }
  const folder=process.env.CRYAPP_UPLOAD_DIR||'/data/cryapp-uploads';
  await fs.unlink(path.join(folder,filename));
}
module.exports={savePhoto,readPhoto,deletePhoto,_signedRequest:signedRequest};
