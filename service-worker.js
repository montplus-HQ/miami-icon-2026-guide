// Versioned shell: install or repair only byte-verified assets from this release.
const CACHE='miami-icon-v0.9.4-r3';
const HASHES={
  "./": "08a263aed54f8965d92e2574e06e6caa3afd010304b13b3d9040f6c1ade270fb",
  "./index.html": "08a263aed54f8965d92e2574e06e6caa3afd010304b13b3d9040f6c1ade270fb",
  "./styles.css?v=094-r3": "8de475927d9a24d05d05d49e8c3615540423a7d86087441d166900ea18f7bb6b",
  "./app.js?v=094-r3": "a3a5bdeddccd2a579acddf03209574276e6aaeadc51ab30511757d5f7087d88c",
  "./trip-data.js": "948837e7c8cbfccfb011dbc14ca09c72e514345fb1e7e13f5772d04cecbddf51",
  "./execution.js?v=094-r3": "0bea92d452e426a30cbebe781409b25562e3be2fb70f4e2ce20ccf2ce7b51886",
  "./manifest.webmanifest": "1109f246974eb2fc5032d395749929a69541dc0b69822bda3b7d9de7d89aac3e",
  "./version.json": "198f47f69de06ef5109c8bf34362ab2df5fce25902335ccda02bbea642b69b7c",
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
