import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {CORE_FILES,OFFLINE_CACHE,inspectOffline} from '../execution.js';
const scope='https://example.test/guide/',origin='https://example.test',url=p=>new URL(p,scope).href,sw=readFileSync(new URL('../service-worker.js',import.meta.url),'utf8');
let network=true,wrong='',fetches=0,claimed=false,preloadDisabled=false;const handlers={},stores=new Map();
function store(name){if(!stores.has(name))stores.set(name,new Map());return stores.get(name);}
const cacheStorage={async keys(){return [...stores.keys()];},async delete(n){return stores.delete(n);},async open(n){const data=store(n);return{async match(k){const r=data.get(typeof k==='string'?k:k.url);return r?.clone();},async put(k,r){data.set(typeof k==='string'?k:k.url,r.clone());}};}};
const self={registration:{scope,navigationPreload:{async disable(){preloadDisabled=true;}}},location:{origin},clients:{async claim(){claimed=true;}},skipWaiting(){},addEventListener(n,f){handlers[n]=f;}};
async function fetchStub(req){fetches++;if(!network)throw Error('offline');const u=new URL(typeof req==='string'?req:req.url);const name=u.pathname.split('/').pop()||'index.html';if(name===wrong)return new Response('WRONG VERSION');try{return new Response(readFileSync(new URL('../'+name,import.meta.url)));}catch(e){return new Response('not found',{status:404});}}
vm.runInNewContext(sw,{self,caches:cacheStorage,crypto:webcrypto,fetch:fetchStub,Request,Response,URL,Map,Set,Uint8Array,Array,Promise,Error});
async function event(name,props={}){let value;handlers[name]({...props,waitUntil:p=>value=p,respondWith:p=>value=p});return await value;}
let total=0;const ok=s=>{total++;console.log('PASS',s);};
// Wrong bytes must not activate a partially downloaded release.
wrong='app.js';await assert.rejects(event('install'),/Wrong release content/);assert.equal(store(OFFLINE_CACHE).size,0);ok('install rejects mismatched bytes, no cached writes');wrong='';await event('install');assert.equal(store(OFFLINE_CACHE).size,11);ok('all 11 byte-verified core responses cached');
store('miami-icon-v0.9.3-r2');store('unrelated-app');await event('activate');assert(claimed&&preloadDisabled);assert(!stores.has('miami-icon-v0.9.3-r2'));assert(stores.has('unrelated-app'));ok('activation clears old own cache only');
let ready=await inspectOffline({postMessage(msg,[port]){assert.equal(msg.type,'OFFLINE_STATUS');port.postMessage({cache:OFFLINE_CACHE});}},cacheStorage,scope);assert(ready.ready);ok('readiness verifies active worker and all 11 entries');
network=false;let r=await event('fetch',{request:{url:url('./index.html?day=2026-12-20&view=planb'),method:'GET',mode:'navigate'}});assert(r.ok);assert.match(await r.text(),/v0.9.4/);r=await event('fetch',{request:{url:url('./execution.js?v=094-r11'),method:'GET',mode:'cors'}});assert(r.ok);assert.match(await r.text(),/setupExecution/);r=await event('fetch',{request:{url:url('./version.json?ts=10'),method:'GET',mode:'cors'}});assert.equal((await r.json()).version,'0.9.4');ok('offline navigation, versioned module and version fallback');
store(OFFLINE_CACHE).delete(url('./execution.js?v=094-r11'));ready=await inspectOffline({postMessage(){}},cacheStorage,scope);assert(!ready.ready&&ready.reason.includes('Brakuje 1'));r=await event('fetch',{request:{url:url('./execution.js?v=094-r11'),method:'GET',mode:'cors'}});assert.equal(r.status,503);ok('missing cached file detected and fail-closed offline');
network=true;wrong='execution.js';let reply;await event('message',{data:{type:'REPAIR_OFFLINE'},ports:[{postMessage:x=>reply=x}]});assert.equal(reply.ok,false);assert.equal(store(OFFLINE_CACHE).size,10);ok('repair refuses bytes from another release');wrong='';await event('message',{data:{type:'REPAIR_OFFLINE'},ports:[{postMessage:x=>reply=x}]});assert.equal(reply.ok,true);assert.equal(store(OFFLINE_CACHE).size,11);ok('repair restores exact missing file');
let result=await event('fetch',{request:{url:'https://other.example/track',method:'GET',mode:'cors'}});assert.equal(result,undefined);ok('external traffic not intercepted or cached');console.log('SW simulation checks:',total,'fetch stubs:',fetches);
network=false;await assert.rejects(event('fetch',{request:{url:url('./version.json?probe=1'),method:'GET',mode:'cors'}}),/offline/);ok('connectivity probe is never served from cache');
