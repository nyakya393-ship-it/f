const CACHE='horagai-bay-viewer-v89';
const CORE=[
  './','./index.html','./manifest.json','./VERSION.txt','./assets/icons/icon.svg','./assets/icons/icon-192.png','./assets/icons/icon-512.png','./assets/icons/icon-classic.svg','./assets/icons/icon-classic-192.png','./manifest-classic.json','./styles/base.css','./styles/layout.css','./styles/components.css','./styles/screens.css','./src/core/app.js',
  './src/analysis/all-rankings.js?v=1.2.2',
  './src/analysis/battle-analysis.js?v=1.2.0','./src/core/router.js','./src/core/settings.js','./src/core/state.js','./src/database/database.js','./src/database/schema.js','./src/database/storage.js','./src/battle/battle-list.js','./src/salmon/salmon-list.js','./src/import/json-parser.js','./src/images/image-cache.js','./src/images/image-loader.js','./src/ui/modal.js','./src/ui/navigation.js','./src/ui/toast.js'
];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{if(event.request.method!=='GET'||new URL(event.request.url).origin!==location.origin)return;event.respondWith(caches.match(event.request).then(cached=>{if(cached)return cached;return fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));}return response;}).catch(()=>{if(event.request.mode==='navigate')return caches.match('./index.html');return new Response('',{status:503,statusText:'Offline'});});}));});
