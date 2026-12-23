const V='vk-v12';
const APP=['./','./index.html','./app.js','./qr.js','./manifest.json','./icon-180.png','./icon-192.png','./icon-512.png'];
const T='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/',C='https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0/';
const OCR=['https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css','https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js','https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js',T+'tesseract.min.js',T+'worker.min.js',C+'tesseract-core-simd-lstm.wasm.js',C+'tesseract-core-lstm.wasm.js',
 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz',
 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(async c=>{await c.addAll(APP);await Promise.allSettled(OCR.map(u=>c.add(u)))}).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
 const r=e.request;if(r.method!=='GET')return;
 const u=new URL(r.url);
 if(u.origin===location.origin){ // app files: network first (updates), cache when offline
  e.respondWith(fetch(r.url,{cache:'no-cache'}).then(res=>{if(res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||caches.match('./index.html'))));
 }else if(u.hostname==='cdn.jsdelivr.net'){ // OCR files: cache first
  e.respondWith(caches.match(r).then(m=>m||fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res})));
 }
});
