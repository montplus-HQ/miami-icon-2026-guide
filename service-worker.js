// Versioned shell: install or repair only byte-verified assets from this release.
const CACHE='miami-icon-v0.9.4-r6';
const HASHES={
  "./": "5d43cfdf2a2bb1a66a1c90124d93aeff929f550d5d7fc6332778f57e3d6351eb",
  "./index.html": "5d43cfdf2a2bb1a66a1c90124d93aeff929f550d5d7fc6332778f57e3d6351eb",
  "./styles.css?v=094-r6": "18a36382f1b3f7c12f4abbd9ab37482c4941de828570eab375c5c3dc94b6ba83",
  "./app.js?v=094-r6": "23cbd811d2215e642caff2fe584a9ddf316848c2d112a0fca459bde7f6a0e2d7",
  "./trip-data.js": "381cb5f5ceec0185a2ad5f928230a8bec7d9c2ddcdb6e9614fa3aa837f5a5b3c",
  "./execution.js?v=094-r6": "8ffc06ece5dd8757df9a4e49ca0c2ec234887d2299898f2aaccd7de5f3d7ffbb",
  "./manifest.webmanifest": "1109f246974eb2fc5032d395749929a69541dc0b69822bda3b7d9de7d89aac3e",
  "./version.json": "56382580fd8a9cdc5869f84a645a1a39e80e1adcd49eb12850a548588bbcc453",
  "./icon-192.png": "0595b892146afc179f19813d8f51cf0fe376612b9fceb013e7f67bcbf22b86c2",
  "./icon-512.png": "4cd93edbe5a23a3eee352a202c0d5066e67738d4b3a0c2ee36c718a0461c8628",
  "./offline.html": "4a9229d1c1a6f330422bb587d3d00a4039dc521b98193352e77e947ca9fdf650"
};
const CORE=Object.keys(HASHES),scope=self.registration.scope,urlFor=p=>new URL(p,scope).href;
const byURL=new Map(CORE.map(p=>[urlFor(p),p]));
async function verifiedResponse(path){
  const r=await fetch(new Request(urlFor(path==='./'?'./index.html':path),{cache:'reload'}));
  if(!r.ok)throw Error('Missing core resource: '+path);
  const bytes=await r.clone().arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==HASHES[path])throw Error('Wrong release content: '+path);
  return r;
}
async function fillCore({all=false}={}){
 const cache=await caches.open(CACHE),paths=[];
 for(const path of CORE){const hit=all?null:await cache.match(urlFor(path));if(!hit?.ok)paths.push(path);}
 const fresh=await Promise.all(paths.map(async path=>[path,await verifiedResponse(path)]));
 // All fetched bytes must match this release before any are written.
 await Promise.all(fresh.map(([path,r])=>cache.put(urlFor(path),r)));
}
self.addEventListener('install',event=>event.waitUntil(fillCore({all:true})));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const names=await caches.keys();await Promise.all(names.filter(k=>k.startsWith('miami-icon-v')&&k!==CACHE).map(k=>caches.delete(k)));
  // The navigation shell is deliberately cache-first to prevent mixed releases.
  if(self.registration.navigationPreload)try{await self.registration.navigationPreload.disable();}catch(e){}
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  if(event.data?.type==='SKIP_WAITING')self.skipWaiting();
  if(event.data?.type==='OFFLINE_STATUS')event.ports[0]?.postMessage({cache:CACHE});
  if(event.data?.type==='REPAIR_OFFLINE')event.waitUntil(fillCore().then(()=>event.ports[0]?.postMessage({ok:true}),()=>event.ports[0]?.postMessage({ok:false})));
});
async function getCore(path){
 const cache=await caches.open(CACHE),r=await cache.match(urlFor(path));if(r?.ok)return r;
 try{const response=await verifiedResponse(path);await cache.put(urlFor(path),response.clone());return response;}catch(e){return null;}
}
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);if(req.method!=='GET'||u.origin!==self.location.origin)return;
 if(u.pathname===new URL('./version.json',scope).pathname&&u.searchParams.has('probe')){event.respondWith(fetch(req,{cache:'no-store'}));return;} // connectivity probe: never answer from cache
 if(u.pathname===new URL('./version.json',scope).pathname){event.respondWith((async()=>{try{const r=await fetch(req,{cache:'no-store'});if(r.ok)return r;}catch(e){}const cache=await caches.open(CACHE);return (await cache.match(urlFor('./version.json')))||new Response('{}',{status:503,headers:{'Content-Type':'application/json'}});})());return;}
 if(req.mode==='navigate'&&(u.pathname===new URL('./',scope).pathname||u.pathname===new URL('./index.html',scope).pathname)){
  event.respondWith((async()=>{return (await getCore('./index.html'))||(await getCore('./offline.html'))||new Response('Brak kopii offline. Otwórz aplikację online.',{status:503});})());return;
 }
 const path=byURL.get(u.href);if(path)event.respondWith((async()=>{return (await getCore(path))||new Response('Brak zasobu tej wersji. Otwórz aplikację online i sprawdź aktualizację.',{status:503});})());
});
