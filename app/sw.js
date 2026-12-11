// FasciApp service worker. Bump VERSION on every release.
// App JS/CSS: network-first so Safari/PWA picks up updates. Other shell: cache-first.
const VERSION="fasciapp-v0.23.362";
const SHELL=["./","index.html","styles.css","app.js","share.js","lab-share.js","qr.js","breath-gifts.js","mood-shift.js","journey.js","journal.js","favourites.js","client-space.js","lab-plus.js","my-lab.js","contact-client.js","breath.js","tz.js","cal.js","notes.js","admin.js","session.js","data.js","captcha.js","config.js","track.js","learn.js","news.js","quotes.js","inbox.js","share-app.js","vendor/supabase-js-2.118.0.min.js","logo.svg","manifest.json","icon-192-v4.png","icon-512-v4.png","apple-touch-icon-v4.png","favicon-32-v4.png","favicon-16-v4.png","icon-512-maskable-v4.png",
 "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css","https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"];
const LAZY=["https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js","https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(VERSION).then(c=>Promise.all(SHELL.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("message",e=>{if(e.data&&e.data.type==="SKIP_WAITING")self.skipWaiting()});
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET")return;const u=new URL(r.url);
 if(/supabase\.co|nominatim|arcgisonline|tile\./.test(u.host))return;
 const same=u.origin===location.origin;
 if(same&&/\/lab\/.*\.pdf$/i.test(u.pathname))return; // big PDFs: straight from network, never cached
 const shell=same||SHELL.includes(r.url)||LAZY.includes(r.url);if(!shell)return;
 const live=same&&(/\.(js|css)$/i.test(u.pathname)||/\/data\/mer\/.+\.json$/i.test(u.pathname));
 if(live||r.mode==="navigate"){
  // Network first. Cache is only for a failed or stalled connection, so an installed app cannot keep an older screen.
  e.respondWith((async()=>{const c=await caches.open(VERSION);const ac=new AbortController();const timer=setTimeout(()=>ac.abort(),8000);
   try{const res=await fetch(r,{cache:"reload",signal:ac.signal});if(res&&res.ok)c.put(r,res.clone());if(res)return res}catch(err){}
   finally{clearTimeout(timer)}
   return (await c.match(r,{ignoreSearch:false}))||(r.mode==="navigate"?c.match("index.html"):undefined)})());
  return}
 e.respondWith(caches.match(r,{ignoreSearch:same}).then(hit=>hit||fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(VERSION).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match("index.html"))))});
self.addEventListener("push",e=>{let data={};try{data=e.data?e.data.json():{}}catch(err){data={}}
 const title=String(data.title||"FasciApp").slice(0,80),body=String(data.body||"New message").slice(0,140);
 e.waitUntil(self.registration.showNotification(title,{body:body,tag:String(data.tag||"fa-msg"),data:{url:String(data.url||"./")}}))});
self.addEventListener("notificationclick",e=>{e.notification.close();const url=(e.notification.data&&e.notification.data.url)||"./";
 e.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(list=>{for(const c of list){if(c.url.indexOf("/app/")>=0&&"focus" in c){if(c.navigate)c.navigate(url);return c.focus()}}return self.clients.openWindow?self.clients.openWindow(url):null}))});
