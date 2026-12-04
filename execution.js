// Local-only execution layer. The canonical itinerary is unchanged.
export const OFFLINE_CACHE='miami-icon-v0.9.4-r11';
export const CORE_FILES=['./','./index.html','./styles.css?v=094-r11','./app.js?v=094-r11','./trip-data.js','./execution.js?v=094-r11','./manifest.webmanifest','./version.json','./icon-192.png','./icon-512.png','./offline.html'];
const PREFIX='miami:exec:v1:';
export const dayNumber=d=>Number(d.date.slice(-2));
const pad=n=>String(n).padStart(2,'0');
export const clockString=m=>`${pad(Math.floor(m/60))}:${pad(m%60)}`;
export function wallClock(epoch,zone){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(epoch)).map(x=>[x.type,x.value]));
  return {date:`${parts.year}-${parts.month}-${parts.day}`,minute:Number(parts.hour)*60+Number(parts.minute),label:zone==='America/New_York'?'Miami (strefa lokalna)':'czas domowy'};
}
export function parseShipAnchor(value,now){
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value||'');if(!m)return null;
  const [y,mo,d,h,mi]=m.slice(1).map(Number),wall=Date.UTC(y,mo-1,d,h,mi);
  if(h>23||mi>59||!Number.isFinite(wall)||new Date(wall).toISOString().slice(0,16)!==value)return null;
  return {wall,epoch:now};
}
export function shipClock(anchor,now){
  if(!anchor||!Number.isFinite(anchor.wall)||!Number.isFinite(anchor.epoch))return null;
  const delta=now-anchor.epoch;if(delta<0||delta>12*3600e3)return null;
  const date=new Date(anchor.wall+delta);if(!Number.isFinite(date.getTime()))return null;
  return {date:date.toISOString().slice(0,10),minute:date.getUTCHours()*60+date.getUTCMinutes(),label:'Czas statku — ręcznie potwierdzony'};
}
export function timeBasis(d,phase,now,anchor){
  const n=dayNumber(d);
  if(n>=13&&n<=18||n===12&&phase==='onboard')return shipClock(anchor,now);
  if(n===9)return null; // mixed time zones, no inferred phase or flight status
  return wallClock(now,'America/New_York');
}
const min=s=>{if(!/^\d{2}:\d{2}$/.test(s||''))return null;const [h,m]=s.split(':').map(Number);return h<24&&m<60?h*60+m:null;};
// Planning targets, not a guarantee of official deadlines. Never infer completion from GPS or time.
export function deadline(d,phase,clock,allAboard){
  if(!clock||clock.date!==d.date)return null;
  const n=dayNumber(d);let target=null,label='',note='',isReturn=false;
  if(n===10){target=15*60;label='Cel rozpoczęcia powrotu';note='G20: wcześniej przy utrudnieniach.';}
  if(n===11){target=15*60+15;label='Cel rozpoczęcia powrotu';note='Pakowanie 17:00–18:00; Vizcaya warunkowo.';}
  if(n===12&&phase==='city'){target=570;label='Cel wyjazdu do portu';note='Wcześniej przy utrudnieniach; terminal i slot wg Royal.';}
  if(n===12&&phase==='terminal'){target=690;label='Planowany początek slotu odprawy';note='Aktualny slot i instrukcje Royal mają pierwszeństwo.';}
  if(n===12&&phase==='onboard'){target=1110;label='Cel dojścia do teatru';note='Wieczorny show tylko po muster i jeśli rodzina gotowa.';}
  if(n===13){target=1110;label='Cel dojścia na STARBURST';note='Show wg Royal; zdrowie rodziny ważniejsze.';}
  if(n===17){target=1140;label='Cel dojścia na AQUA ACTION!';note='Show wg Royal; zdrowie rodziny ważniejsze.';}
  if(n>=14&&n<=16){
    if(phase==='before'){target={14:510,15:480,16:570}[n];label='Planowany start wycieczki';note='UWAGA: zbiórka z biletu Royal może być wcześniej. Nie czekaj na ten zegar.';}
    else if(phase==='during'||phase==='after'){target={14:900,15:810,16:960}[n];label='Cel wejścia na statek';isReturn=true;note='Podczas wycieczki pozostań z grupą i informuj przewodnika.';}
  }
  if(n===18){if(phase==='ashore'||phase==='before'){target=915;label='Cel wejścia na statek';isReturn=true;note='Powrót rozpocznij najpóźniej 14:45 lub wcześniej wg Royal.';}else if(phase==='onboard'){target=1100;label='Cel dojścia na Wizard of Oz';note='Najpierw pakowanie i posiłek; show 19:00.';}}
  if(n===20&&phase==='city'){target=870;label='Cel wyjazdu na MIA';note='Terminal 15:30–16:00. Minimum to 3 h przed odlotem, nie cel.';}
  if(n===20&&phase==='airport'){target=1175;label='Planowany wylot';note='Gate, zamknięcie odprawy i boardingu są wcześniejsze. Sprawdź LOT teraz.';}
  if(target===null)return null;
  if(isReturn){const a=min(allAboard);if(a!==null){target=Math.min(target,Math.max(0,a-30));note+=' All-aboard wpisany ręcznie; wcześniejszy cel obowiązuje.';}else note+=' All-aboard niepotwierdzony — sprawdź w Royal; zegar to tylko cel planu.';}
  return {target,label,note,remaining:target-clock.minute,isReturn};
}
export function positionInfo(position,now){
  const c=position?.coords,stamp=position?.timestamp;
  if(!c||!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude)||Math.abs(c.latitude)>90||Math.abs(c.longitude)>180||!Number.isFinite(c.accuracy)||c.accuracy<0||!Number.isFinite(stamp)||now-stamp<0||now-stamp>300000)return null;
  return {lat:c.latitude,lon:c.longitude,accuracy:Math.round(c.accuracy),age:Math.floor((now-stamp)/1000)};
}
export function stateKey(d,row){return PREFIX+'done:'+d.date+':'+row;}
export function makeStorage(store){
 const memory=new Map();let ok=true;
 return {get(key){if(memory.has(key))return memory.get(key);try{return store.getItem(key);}catch(e){ok=false;return null;}},set(key,value){memory.set(key,value);try{store.setItem(key,value);return true;}catch(e){ok=false;return false;}},remove(key){memory.set(key,null);try{store.removeItem(key);return true;}catch(e){ok=false;return false;}},get persistent(){return ok;}};
}
export async function inspectOffline(controller,cacheStorage,scope){
 if(!controller||!cacheStorage)return {ready:false,reason:'Brak aktywnego service workera lub Cache Storage.'};
 try{
   const names=await cacheStorage.keys();if(!names.includes(OFFLINE_CACHE))return {ready:false,reason:'Cache tej wersji nie istnieje.'};
   const c=await cacheStorage.open(OFFLINE_CACHE);const matches=await Promise.all(CORE_FILES.map(f=>c.match(new URL(f,scope).href)));
   const missing=CORE_FILES.filter((_,i)=>!matches[i]?.ok);if(missing.length)return {ready:false,reason:`Brakuje ${missing.length} zasobów. Otwórz aplikację online.`};
   const v=await matches[CORE_FILES.indexOf('./version.json')].json();if(v.version!=='0.9.4'||v.build!==11)return {ready:false,reason:'Niezgodna wersja w cache.'};
   const active=await new Promise(resolve=>{const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();resolve(null);},1500);channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data);};try{controller.postMessage({type:'OFFLINE_STATUS'},[channel.port2]);}catch(e){clearTimeout(timer);channel.port1.close();resolve(null);}});
   if(active?.cache!==OFFLINE_CACHE)return {ready:false,reason:'Inny lub niepotwierdzony aktywny service worker.'};
   return {ready:true,reason:`Cache tej wersji: ${CORE_FILES.length}/${CORE_FILES.length} zasobów. Wykonaj próbę w trybie samolotowym.`};
 }catch(e){return {ready:false,reason:'Nie można odczytać cache. Tryb offline niepotwierdzony.'};}
}

// UI controller: one panel, explicit user phase, local progress and on-demand location.
export function setupExecution({getDay,phaseOptions,openPlanB,onStorage}){
 const $=s=>document.querySelector(s),store=makeStorage({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)});
 let addressMessageDt='',selectedDate='',phase='unknown',anchor=null,gps=null,gpsMessage='GPS nieuruchomiony. Pozycja tylko w pamięci, bez automatycznego wysyłania.',gpsRequest=0,allAboard='',offlineResult='Nie sprawdzono.',addressMessage='',offlineRequest=0;
 function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
 const progress=(d,row)=>store.get(stateKey(d,row))==='1';
 function progressHTML(d){return d.core.map((r,i)=>`<li class="exec-step"><label><input type="checkbox" data-progress-index="${i}" data-progress-day="${d.date}" ${progress(d,r)?'checked':''}><span>${esc(r)}</span></label></li>`).join('');}
 function setDay(){const d=getDay();if(!d)return;if(selectedDate!==d.date){selectedDate=d.date;phase=phaseOptions(d)[0][0];allAboard='';$('#execPhase').innerHTML=phaseOptions(d).map(([v,t])=>`<option value="${esc(v)}">${esc(t)}</option>`).join('');$('#execPhase').value=phase;$('#allAboard').value='';}const n=dayNumber(d);$('#execShip').hidden=!(n>=13&&n<=18||n===12&&phase==='onboard');$('#execAllAboard').hidden=!(n>=14&&n<=16||n===18);tick();}
 function tick(){const d=getDay();if(!d)return;const now=Date.now(),clock=timeBasis(d,phase,now,anchor),t=deadline(d,phase,clock,allAboard),n=dayNumber(d),done=d.core.filter(r=>progress(d,r)).length;
  $('#execClock').textContent=clock?`${clockString(clock.minute)} • ${clock.date} • ${clock.label}`:n===9?'Dzień lotu — godziny lokalne wg dokumentów lotu.':'Potwierdź aktualną datę i czas statku z Royal (pole „Czas statku” na dole tego ekranu).';
  $('#execDeadline').textContent=t?`${t.label}: ${clockString(t.target)} • ${t.remaining>0?`${Math.floor(t.remaining/60)} h ${t.remaining%60} min`:t.remaining===0?'czas docelowy teraz':`cel minął ${Math.abs(t.remaining)} min temu`}`:clock&&clock.date!==d.date?'Podgląd innego dnia — bez odliczania.':'Wybierz rzeczywisty etap; odliczanie tylko dla właściwego dnia i podstawy czasu.';
  $('#execDeadline').className=t&&t.remaining<=60?'exec-warning':'exec-deadline';$('#execDeadlineNote').textContent=t?t.note:'Zegar telefonu może być błędny. Potwierdź czas i terminy u przewoźnika. Brak odliczania nie oznacza braku obowiązków.';
  {const tb=$('#timingBox');if(tb&&tb.dataset){const st=t?'active':'idle';if(tb.dataset.state!==st){tb.dataset.state=st;tb.open=!!t;}}}
  $('#execProgress').textContent=`${done}/${d.core.length} oznaczonych jako wykonane (ręcznie).`;
  const next=d.core.find(r=>!progress(d,r));$('#execNext').textContent=t&&t.remaining<=60?'Priorytet: sprawdź krytyczny termin i uruchom Plan B; nie rozpoczynaj dodatkowych atrakcji.':next?next:'Wszystkie punkty odhaczone. Nadal sprawdź godziny nieprzekraczalne.';
  const pos=positionInfo(gps,now);$('#gpsStatus').textContent=pos?`Odczyt: ${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)} • dokładność ok. ${pos.accuracy} m • ${pos.age} s temu. Nie potwierdza wejścia na statek.`:gps?'Odczyt starszy niż 5 min lub nieprawidłowy. Odśwież GPS.':gpsMessage;$('#gpsMap').disabled=!pos;
  $('#offlineStatus').textContent=offlineResult;$('#storageStatus').textContent=store.persistent?'Postęp i opcjonalny adres zapisują się lokalnie w tej przeglądarce.':'Zapis lokalny niedostępny — postęp tylko w pamięci tej sesji.';
  $('#privateStatus').textContent=addressMessage|| (store.get(PREFIX+'address')?'Adres zapisany lokalnie. Otwórz mapę tylko jeśli chcesz go przekazać Mapom.':'Brak lokalnie zapisanego adresu.');$('#privateMap').disabled=!store.get(PREFIX+'address');
  $('#privateStatusDt').textContent=addressMessageDt||(store.get(PREFIX+'address_dt')?'Adres zapisany lokalnie.':'Brak lokalnie zapisanego adresu.');$('#privateMapDt').disabled=!store.get(PREFIX+'address_dt');
 }
 function mark(d,i,checked){const r=d.core[i];if(!r)return;const key=stateKey(d,r);if(checked)store.set(key,'1');else store.remove(key);tick();onStorage?.();}
 function updatePhase(v){const d=getDay();if(!phaseOptions(d).some(x=>x[0]===v))return;phase=v;setDay();}
 function showOffline(){const ticket=++offlineRequest;offlineResult='Sprawdzam pamięć offline…';tick();inspectOffline(navigator.serviceWorker?.controller,window.caches,new URL('./',location.href).href).then(r=>{if(ticket===offlineRequest){offlineResult=r.reason+' Ostatnia kontrola: '+new Date().toLocaleTimeString('pl-PL')+'.';tick();}});}
 function repairOffline(){const ctl=navigator.serviceWorker?.controller;if(!ctl||!navigator.onLine){offlineResult='Do naprawy potrzebne jest połączenie z internetem i aktywny service worker.';tick();return;}const ticket=++offlineRequest,channel=new MessageChannel();offlineResult='Próbuję odbudować brakujące zasoby tej wersji…';tick();const timer=setTimeout(()=>{channel.port1.close();if(ticket===offlineRequest){offlineResult='Nie potwierdzono naprawy; ponów kontrolę cache.';tick();}},20000);channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();if(ticket===offlineRequest){if(e.data?.ok)showOffline();else{offlineResult='Naprawa nieudana. Sprawdź aktualizację i ponów online; nie polegaj na cache.';tick();}}};try{ctl.postMessage({type:'REPAIR_OFFLINE'},[channel.port2]);}catch(e){clearTimeout(timer);channel.port1.close();offlineResult='Nie można rozpocząć naprawy cache.';tick();}}
 $('#execPhase').addEventListener('change',e=>updatePhase(e.target.value));
 $('#shipConfirm').addEventListener('click',()=>{const a=parseShipAnchor($('#shipInput').value,Date.now());if(!a){$('#shipFeedback').textContent='Wpisz poprawną aktualną datę i godzinę Royal.';return;}anchor=a;$('#shipFeedback').textContent='Potwierdzone na maksymalnie 12 h w tej sesji; ponów po zmianie czasu statku lub przeładowaniu.';tick();});
 $('#allAboard').addEventListener('change',e=>{allAboard=min(e.target.value)===null?'':e.target.value;tick();});
 $('#execPlanB').addEventListener('click',()=>openPlanB(phase));
 $('#gpsRead').addEventListener('click',()=>{const ticket=++gpsRequest;gps=null;if(!navigator.geolocation){gpsMessage='Geolokalizacja niedostępna. Użyj ręcznego etapu i map.';tick();return;}gpsMessage='Oczekiwanie na zgodę / odczyt…';tick();navigator.geolocation.getCurrentPosition(p=>{if(ticket!==gpsRequest)return;gps=p;gpsMessage='';tick();},e=>{if(ticket!==gpsRequest)return;gps=null;gpsMessage=e.code===1?'Brak zgody na GPS. Plan działa ręcznie.':e.code===3?'Przekroczono czas odczytu GPS. Spróbuj ponownie na otwartej przestrzeni.':'GPS niedostępny. Użyj trybu ręcznego.';tick();},{enableHighAccuracy:true,maximumAge:0,timeout:15000});});
 $('#gpsClear').addEventListener('click',()=>{gpsRequest++;gps=null;gpsMessage='Pozycja usunięta z pamięci.';tick();});
 $('#gpsMap').addEventListener('click',()=>{const p=positionInfo(gps,Date.now());if(p)location.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.lat+','+p.lon);});
 $('#offlineCheck').addEventListener('click',showOffline);$('#offlineRepair').addEventListener('click',repairOffline);
 const addrBinding=(sfx,key,msgSet)=>{
  $('#privateSave'+sfx).addEventListener('click',()=>{const v=$('#privateAddress'+sfx).value.trim().slice(0,300);if(!v){msgSet('Wpisz sam adres, bez kodów wejścia i danych rezerwacji.');tick();return;}const ok=store.set(PREFIX+key,v);$('#privateAddress'+sfx).value='';msgSet(ok?'Adres zapisany na tym urządzeniu.':'Adres tylko w pamięci tej sesji.');window.dispatchEvent?.(new Event('miami:address'));tick();});
  $('#privateClear'+sfx).addEventListener('click',()=>{const ok=store.remove(PREFIX+key);$('#privateAddress'+sfx).value='';msgSet(ok?'Adres usunięty z aplikacji na tym urządzeniu.':'Usunięto z pamięci sesji; usunięcia z pamięci przeglądarki nie potwierdzono.');window.dispatchEvent?.(new Event('miami:address'));tick();});
  $('#privateMap'+sfx).addEventListener('click',()=>{const v=store.get(PREFIX+key);if(v)location.href='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(v);});
 };
 addrBinding('','address',m=>{addressMessage=m;});addrBinding('Dt','address_dt',m=>{addressMessageDt=m;});
 document.addEventListener('change',e=>{const el=e.target.closest?.('[data-progress-index]');if(!el)return;const d=getDay();if(d?.date===el.dataset.progressDay)mark(d,Number(el.dataset.progressIndex),el.checked);});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')tick();});
 window.addEventListener('pageshow',tick);window.addEventListener('online',tick);window.addEventListener('offline',tick);setInterval(()=>{if(document.visibilityState==='visible')tick();},15000);
 navigator.serviceWorker?.addEventListener('controllerchange',showOffline);
 const api={getAddress:k=>store.get(PREFIX+k)||'',setDay,tick,progressHTML,showOffline,getPhase:()=>phase,planBTime(d,selectedPhase,t){const c=timeBasis(d,selectedPhase,Date.now(),anchor),dl=deadline(d,selectedPhase,c,d.date===selectedDate?allAboard:'');return dl&&dl.remaining<=60?Math.min(t,30):t;},planBNotice(d,selectedPhase){const c=timeBasis(d,selectedPhase,Date.now(),anchor),dl=deadline(d,selectedPhase,c,d.date===selectedDate?allAboard:'');return dl&&dl.remaining<=60?`Cel ${dl.label.toLowerCase()} ${clockString(dl.target)} blisko lub minął. Nie traktuj odliczania jako potwierdzenia aktualnej odprawy, zbiórki lub all-aboard.`:'';}};
 setDay();showOffline();return api;
}
