// Aplikacja otwiera się bez internetu. Przy wydaniu zmień VERSION tutaj i w js/config.js.
const VERSION='1.12.2',SHELL='grasiarnia-v'+VERSION,VISION='grasiarnia-vision-1',scope=self.registration.scope
const files=['./','style.css','manifest.webmanifest','icons/aparat-64.png','icons/aparat-192.png','icons/aparat-512.png','lib/supabase.js','lib/jsqr.js','lib/qrcode.js','lib/pdf.js',
 ...['app','logo','config','store','search','colors','image','camera','ai','pdf','zip','backup'].map(f=>'js/'+f+'.js')]
self.addEventListener('install',e=>e.waitUntil(caches.open(SHELL).then(c=>c.addAll(files.map(f=>new Request(f,{cache:'reload'}))))))
self.addEventListener('message',e=>{if(e.data==='nowa')self.skipWaiting()})
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('grasiarnia-v')&&k!==SHELL&&k!==VISION)await caches.delete(k)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const r=e.request
 if(r.method!=='GET'||!r.url.startsWith(scope))return
 if(r.url.startsWith(scope+'vision/')){
  e.respondWith((async()=>{
   const c=await caches.open(VISION),hit=await c.match(r);if(hit)return hit
   const res=await fetch(r);if(res.status===200)c.put(r,res.clone()).catch(()=>{});return res
  })());return
 }
 e.respondWith((async()=>{const c=await caches.open(SHELL);return (await c.match(r.mode==='navigate'?scope:r,{ignoreSearch:true}))||fetch(r)})())
})
