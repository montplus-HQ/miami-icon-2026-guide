// Versioned shell: install or repair only byte-verified assets from this release.
const CACHE='miami-icon-v0.9.5-r1';
const HASHES={
  "./": "81166220424e84d0de5d4749706bdea774fa136d477ee8d01cb4ebe403604250",
  "./index.html": "81166220424e84d0de5d4749706bdea774fa136d477ee8d01cb4ebe403604250",
  "./styles.css?v=095-r1": "f106cb2d2c261eb851ce077424c22c544c6a731ad0e10883fcc8bb203ac5c2b3",
  "./app.js?v=095-r1": "1c42f6648ed236f708143c5f1fface98def9423c3eab0ef32a7bb169e5ab1c5d",
  "./trip-data.js": "381cb5f5ceec0185a2ad5f928230a8bec7d9c2ddcdb6e9614fa3aa837f5a5b3c",
  "./execution.js?v=095-r1": "e1309106c8f8d1042fe735e9fdc12301c87a2d45f32d23a63541a2a01c94d8ae",
  "./manifest.webmanifest": "2f4401ef86bff42d98c066efdec138dc9c21e194a144e598814d7ffe4734e14c",
  "./version.json": "86f2e13fa7c457694533a3f972b106f8df2a05053d92b49d4c6b941d55bd4013",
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
