'use strict';

self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('CryApp', {
  body:'Tienes un mensaje nuevo. Abre CryApp para verlo.',
  icon:'/assets/CryApp_Logo_transparente.png',
  tag:'cryapp-messages'
 }));
});

self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=new URL('/#mensajes',self.location.origin).href;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{
  const current=clients.find(client=>new URL(client.url).origin===self.location.origin);
  if(current){
   const opened=await current.navigate(target).catch(()=>null);
   if(opened)return opened.focus();
  }
  return self.clients.openWindow(target);
 }));
});
