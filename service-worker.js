// Versioned shell: install or repair only byte-verified assets from this release.
const CACHE='miami-icon-v0.9.4-r1';
const HASHES={
  "./": "99de3e199f3b4eae4f199b79c5144a3054148acf0d02eb5861febd5860178271",
  "./index.html": "99de3e199f3b4eae4f199b79c5144a3054148acf0d02eb5861febd5860178271",
  "./styles.css?v=094-r1": "6bf78e0f11d4fd9b32d38da8c4b2fdd9c61dfd71be587ab98d86ea42dae79c40",
  "./app.js?v=094-r1": "74437be53e0dca16d3719a0b11261705c5e01e9da4e734aa1ce6c1147cbc2420",
  "./trip-data.js": "4e823886ac01f66c60777131271c1dc846a5c413abc811eb51ec44c998e360dc",
  "./execution.js?v=094-r1": "19ff9702af9efcc94de8ce10a15a39a320733c675a673b936b172eafa7f7a842",
  "./manifest.webmanifest": "1109f246974eb2fc5032d395749929a69541dc0b69822bda3b7d9de7d89aac3e",
  "./version.json": "01c7464e3cbb66692105c8a2136da45233824706c9e79f8d2ab0dbf02a445c2f",
  "./icon-192.png": "0595b892146afc179f19813d8f51cf0fe376612b9fceb013e7f67bcbf22b86c2",
  "./icon-512.png": "4cd93edbe5a23a3eee352a202c0d5066e67738d4b3a0c2ee36c718a0461c8628",
  "./offline.html": "0d82b4170c8b803f8f0c4aa7b0bf02bd669c2b6bf1217804e5704091b7481568"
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
 if(u.pathname===new URL('./version.json',scope).pathname){event.respondWith((async()=>{try{const r=await fetch(req,{cache:'no-store'});if(r.ok)return r;}catch(e){}const cache=await caches.open(CACHE);return (await cache.match(urlFor('./version.json')))||new Response('{}',{status:503,headers:{'Content-Type':'application/json'}});})());return;}
 if(req.mode==='navigate'&&(u.pathname===new URL('./',scope).pathname||u.pathname===new URL('./index.html',scope).pathname)){
  event.respondWith((async()=>{return (await getCore('./index.html'))||(await getCore('./offline.html'))||new Response('Brak kopii offline. Otwórz aplikację online.',{status:503});})());return;
 }
 const path=byURL.get(u.href);if(path)event.respondWith((async()=>{return (await getCore(path))||new Response('Brak zasobu tej wersji. Otwórz aplikację online i sprawdź aktualizację.',{status:503});})());
});
