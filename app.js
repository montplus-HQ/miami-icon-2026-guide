import { trip, decisionAlerts, routeProfiles, hotels, guideExtras, localEvents } from './trip-data.js';

import { setupExecution, makeStorage } from './execution.js?v=094-r12';
const APP_VERSION='0.9.4';
const APP_BUILD=12;
let execution=null;
const alertStorage=makeStorage({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)});
const $=s=>document.querySelector(s);
let selectedIndex=0;
let selectedView='today';
let swRegistration=null;
let deferredInstallPrompt=null;
let suppressDialogNavigation=false;
let wakeLock=null;
let wakeLockWanted=false;

function mapsUrl(dest,mode='walking'){return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(dest)+'&travelmode='+mode;}
function gmaps(dest,mode='walking'){return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(dest)+'&travelmode='+mode+'&dir_action=navigate';}
function stateHref(idx,view='today'){
  const u=new URL(location.href); u.hash=''; u.search='';
  u.searchParams.set('view',view);
  if(trip[idx]) u.searchParams.set('day',trip[idx].date);
  return u.pathname+u.search;
}
function dayIndexByPhoneDate(){
  const local=new Date();
  const key=`${local.getFullYear()}-${String(local.getMonth()+1).padStart(2,'0')}-${String(local.getDate()).padStart(2,'0')}`;
  return trip.findIndex(x=>x.date===key);
}
function readUrlState(url=new URL(location.href)){
  let idx=trip.findIndex(x=>x.date===url.searchParams.get('day'));
  if(idx<0){const phoneIdx=dayIndexByPhoneDate();idx=phoneIdx>=0?phoneIdx:0;}
  const allowed=new Set(['today','day','live','planb','more']);
  const raw=url.searchParams.get('view');
  return {idx,view:allowed.has(raw)?raw:'today'};
}
function prefersReducedMotion(){return window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;}
function withViewTransition(update){
  if(document.startViewTransition&&!prefersReducedMotion()) return document.startViewTransition(update);
  update(); return null;
}
function navigateApp(idx,view,{replace=false}={}){
  const url=new URL(stateHref(idx,view),location.origin);
  if('navigation' in window&&window.navigation&&typeof window.navigation.navigate==='function'){
    window.navigation.navigate(url.href,{history:replace?'replace':'push',state:{day:trip[idx]?.date,view}});
  }else{
    history[replace?'replaceState':'pushState']({day:trip[idx]?.date,view},'',url.href);
    withViewTransition(()=>applyState(idx,view));
  }
}
function setupNavigation(){
  if('navigation' in window&&window.navigation&&window.navigation.addEventListener){
    window.navigation.addEventListener('navigate',event=>{
      const dest=new URL(event.destination.url);
      const sameDocument=dest.origin===location.origin&&dest.pathname===location.pathname;
      if(!sameDocument||!event.canIntercept) return;
      event.intercept({handler:async()=>{const s=readUrlState(dest);withViewTransition(()=>applyState(s.idx,s.view));}});
    });
  }else{
    window.addEventListener('popstate',()=>{const s=readUrlState();withViewTransition(()=>applyState(s.idx,s.view));});
  }
}
function copyText(text,btn){
  if(navigator.clipboard&&window.isSecureContext) navigator.clipboard.writeText(text).then(()=>flashCopy(btn)).catch(()=>fallbackCopy(text,btn));
  else fallbackCopy(text,btn);
}
function fallbackCopy(text,btn){
  const ta=document.createElement('textarea'); ta.value=text; document.body.appendChild(ta); ta.select();
  document.execCommand('copy'); ta.remove(); flashCopy(btn);
}
function flashCopy(btn){const old=btn.textContent;btn.textContent='✓ Skopiowano';setTimeout(()=>btn.textContent=old,1200);}
function operationalHtml(d){
  const p=routeProfiles[d.date]; if(!p) return '';
  const royalDay=Number(d.date.slice(-2))>=13&&Number(d.date.slice(-2))<=18;
  const primaryHref=royalDay?'https://www.royalcaribbean.com/booked':(p.privateAnchor?privHref(d,p,'anchor'):gmaps(p.anchor,p.primary));
  const returnHref=royalDay?'https://www.royalcaribbean.com/booked':(p.privateReturn?privHref(d,p,'return'):gmaps(p.return,p.primary==='transit'?'transit':'driving'));
  return `<details class="card"><summary>🧭 Trasa krok po kroku</summary>
    <div class="quickbar"><a class="btn primary" href="${primaryHref}">${p.primary_label}</a><a class="btn" href="${returnHref}">${navReturnLabel(d,p)}</a><a class="btn green" data-app-view="live" href="${stateHref(selectedIndex,'live')}">🔴 Na żywo</a></div>
    <div class="pillrow">${p.pills.map(x=>`<span class="pill">${x}</span>`).join('')}</div>
    <div class="routebox">${p.offline.map((s,i)=>`<div class="step"><span class="n">${i+1}</span><div class="small">${s}</div></div>`).join('')}</div>
    ${royalDay?`<div class="copyline">Meeting point, czas statku i terminal wg Royal; mapa portu orientacyjna.</div>`:p.privateAnchor?`<div class="copyline">Adres noclegu w prywatnym planie Android.</div>`:`<div class="copyline"><span class="copytxt">${p.anchor}</span><button class="checkbtn mini" data-copy-address=${JSON.stringify(p.anchor)}>📋 Kopiuj adres</button></div>`}</details>`;
}
function liveLinks(items){
  const links={
    'Miami transit':['🚋 Transit','https://www.google.com/maps/dir/?api=1&destination=Miami%2C%20FL&travelmode=transit'],
    'Google Maps transit':['🚋 Transit','https://www.google.com/maps/dir/?api=1&destination=Miami%2C%20FL&travelmode=transit'],
    'Uber':['🚕 Uber','https://m.uber.com/ul/'],'Pogoda':['🌦 Pogoda','https://weather.com/weather/today/l/Miami+FL'],
    'Trolley':['🚎 Trolley','https://www.miami.gov/Transportation-Roadways/Trolley-Information'],
    'South Beach Trolley':['🚎 Trolley','https://www.miamibeachfl.gov/city-hall/transportation/trolley/'],
    'Royal App':['🚢 Royal','https://www.royalcaribbean.com/booked'],'Showtimes':['🎭 Show','https://www.royalcaribbean.com/booked'],
    'Dining availability':['🍽 Dining','https://www.royalcaribbean.com/booked'],'Meeting point':['📍 Royal','https://www.royalcaribbean.com/booked'],
    'Port status':['⚓ Port','https://www.royalcaribbean.com/booked'],'PortMiami':['⚓ PortMiami','https://www.miamidade.gov/portmiami/'],
    'MIA status':['✈️ MIA','https://www.miami-airport.com/'],'Taxi / Google Maps':['🚕 Mapa','https://www.google.com/maps'],
    'Warunki morza':['🌊 Pogoda','https://weather.com/'],'All aboard':['🚢 Royal','https://www.royalcaribbean.com/booked']
  };
  return items.map(x=>links[x]||['🔗 '+x,'https://www.google.com/search?q='+encodeURIComponent(x)]).map(x=>`<a class="btn green" href="${x[1]}">${x[0]}</a>`).join('');
}
function isAlertChecked(id){return alertStorage.get('travelAlert:'+id)==='1';}
function toggleAlert(id){
  const key='travelAlert:'+id; if(isAlertChecked(id)) alertStorage.remove(key); else alertStorage.set(key,'1');
  renderTodayCompact(selectedIndex); renderDayDetail(selectedIndex);
}
function alertHtml(d){
  const list=decisionAlerts[d.date]||[]; if(!list.length) return '';
  return `<section class="card"><div class="kicker">⚠️ ALERTY DECYZYJNE</div><h2>${list.length} rzecz do sprawdzenia</h2>
  ${list.map(a=>{const checked=isAlertChecked(a.id);return `<div class="alertbox ${checked?'checked':''}"><div class="alerthead"><div><span class="badge ${a.level==='red'?'red':''}">${a.level==='red'?'NIEPRZEKRACZALNE':'SPRAWDŹ NA ŻYWO'}</span><div class="alerttitle" style="margin-top:7px">${a.title}</div></div><button class="checkbtn" data-alert-id="${a.id}">${checked?'↩ Przywróć':'✓ Sprawdzone'}</button></div><div class="small" style="margin-top:8px">${a.text}<br><b>${a.action}</b></div><div class="row"><a class="btn green" href="${a.url}">🔎 ${a.source}</a></div></div>`;}).join('')}</section>`;
}
function renderDayGrid(){
  $('#daygrid').innerHTML=trip.map((d,i)=>{const wd=(d.label.split('•')[1]||'').trim().slice(0,3);return `<a class="daychip ${i===selectedIndex?'active':''}" data-day-index="${i}" data-app-view="day" href="${stateHref(i,'day')}" aria-label="${d.label} — ${d.title}"${i===selectedIndex?' aria-current="date"':''}><b>${dayNum(d)}</b><span>${wd}</span></a>`;}).join('');
  const act=$('#daygrid .active');if(act&&act.scrollIntoView)act.scrollIntoView({block:'nearest',inline:'center'});
}
function guideHtml(d){
  const g=guideExtras[d.date];
  if(!g) return '';
  const hotel=g.hotel&&hotels[g.hotel] ? hotels[g.hotel] : null;
  const list=(title,items)=>items&&items.length?`<div class="guide-block"><h3>${title}</h3><ul class="core">${items.map(x=>'<li>'+x+'</li>').join('')}</ul></div>`:'';
  const sources=g.sources&&g.sources.length?`<div class="row">${g.sources.map(s=>`<a class="btn" href="${s[1]}">↗ ${s[0]}</a>`).join('')}</div>`:'';
  return `${hotel?`<section class="card"><div class="kicker">🏨 HOTEL BAZOWY • ${hotel.status}</div><h2>${hotel.name}</h2><div class="small"><b>${hotel.stay}</b> • ${hotel.address}<br><b>Śniadanie:</b> ${hotel.breakfast}<br><b>Transport:</b> ${hotel.transit}<br>${hotel.strategy}</div></section>`:''}
  <details class="card"><summary>📖 Przewodnik dnia: co warto wiedzieć</summary><p class="small">${g.intro}</p>
    ${list('💡 Ciekawostki',g.trivia)}
    ${list('🎟 Aktualne wydarzenia / watchlist',g.events)}
    ${list('🧠 Podpowiedzi',g.tips)}
    ${list('🛍 Strategia zakupowa',g.shopping)}
    ${sources}
  </details>`;
}
function localEventsHtml(d){
  const g=localEvents[d.date]; if(!g) return '';
  const items=g.items.map(e=>`<div class="choice evt"><b>${e.t}</b><div class="small">${e.when} • ${e.where}</div><div class="small">${e.why}</div><div class="small"><span class="badge ${e.conf==='Wysoka'?'':'red'}">${e.conf==='Wysoka'?'✓ Potwierdzone':'Niepewne: '+e.conf}</span> ${e.kind==='standing'?'<span class="badge">stała atrakcja</span>':''}${e.kind==='curio'?'<span class="badge red">tylko ciekawostka</span>':''}</div><div class="row"><a class="btn green" href="${e.src[1]}">🔗 ${e.src[0]} (online)</a></div></div>`).join('');
  return `<details class="card"><summary>🎟 Wydarzenia lokalne: ${g.items.length?'propozycje ('+g.items.length+')':'brak na ten dzień'}</summary><p class="small">${g.note}</p>${items}<p class="small">Dane zebrane 04.12 z publicznych źródeł; przed wyjściem potwierdź godziny i bilety (linki wymagają internetu).</p></details>`;
}
function renderDayDetail(idx){
  const d=trip[idx],host=$('#dayDetail'); if(!d||!host) return;
  const foods=d.food.map(f=>`<div class="choice"><b>${f[0]} • ${f[1]}</b><div class="small">${f[2]}</div>${f[3]&&f[3]!=="Icon of the Seas"?`<div class="row"><a class="btn" href="${mapsUrl(f[3],'walking')}">🚶 Maps</a></div>`:""}</div>`).join('');
  const maps=d.maps.map(m=>`<a class="btn primary" href="${mapsUrl(m[1],m[2])}">🗺 ${m[0]}</a>`).join('');
  host.innerHTML=`<section class="hero"><div class="kicker">${d.label} • ${d.status}</div><h1>${d.title}</h1><div class="muted">${d.theme}</div><div class="status">${d.hard}</div></section>
  <section class="card"><div class="kicker">PLAN DNIA (stan na 04.12)</div><p class="small">${d.timeNote}</p><ul class="core">${execution?execution.progressHTML(d):d.core.map(x=>'<li>'+x+'</li>').join('')}</ul></section>
  <section class="card"><div class="kicker">KOLEJNOŚĆ DNIA (plan, nie dane na żywo)</div><h2>${d.now}</h2><div class="small">Następnie: ${d.next}</div><div class="row">${maps}</div></section>
  ${alertHtml(d)}
  <section class="card live"><div class="kicker">🔴 NA ŻYWO</div><div class="netnote"></div><h2>Sprawdź tylko to, co może zmienić decyzję</h2><div class="row">${liveLinks(d.live)}</div></section>
  <details class="card"><summary>🍽 Jedzenie A / B</summary>${foods}</details>
  ${operationalHtml(d)}
  ${localEventsHtml(d)}
  ${guideHtml(d)}
  <section class="card hard"><div class="kicker">PLAN B</div><h2>⚠️ Gdy dzień przestaje działać</h2><div class="small">${d.planb}</div><div class="row"><button class="btn yellow" data-open-planb>Otwórz Plan B dla tego dnia</button></div></section>`;
}
function fillSelectors(){
  const options=trip.map((d,i)=>`<option value="${i}">${d.label} — ${d.title}</option>`).join('');
  $('#previewDay').innerHTML=options; $('#planbDay').innerHTML=options;
}
function checklistHtml(d){
  const rows=(execution?execution.progressHTML(d):d.core.map(x=>'<li>'+x+'</li>').join('')).split('</li>').filter(x=>x.trim()).map(x=>x+'</li>');
  const head=rows.slice(0,5).join(''),rest=rows.slice(5);
  return `<ul class="core checklist">${head}</ul>${rest.length?`<details class="fold"><summary>Pokaż pozostałe punkty (${rest.length})</summary><ul class="core checklist">${rest.join('')}</ul></details>`:''}`;
}
function renderPhaseChips(){
  const host=$('#phaseChips');if(!host)return;const d=trip[selectedIndex];if(!d)return;
  const cur=execution?execution.getPhase():'unknown';
  host.innerHTML=phaseOptions(d).filter(x=>x[0]!=='unknown').map(([v,t])=>`<button type="button" class="chip" role="radio" aria-checked="${v===cur}" data-phase="${v}">${t}</button>`).join('');
}
function renderTodayCompact(idx){
  const d=trip[idx]; if(!d) return; const p=routeProfiles[d.date]||{};
  const alertCount=(decisionAlerts[d.date]||[]).filter(a=>!isAlertChecked(a.id)).length;
  const royalDay=Number(d.date.slice(-2))>=13&&Number(d.date.slice(-2))<=18;
  const primaryHref=royalDay?'https://www.royalcaribbean.com/booked':(p.privateAnchor?privHref(d,p,'anchor'):gmaps(p.anchor||d.title,p.primary||'walking'));
  const returnHref=royalDay?'https://www.royalcaribbean.com/booked':(p.privateReturn?privHref(d,p,'return'):gmaps(p.return||p.anchor||d.title,(p.primary==='transit'?'transit':'driving')));
  const foods=d.food.slice(0,2).map(f=>`${f[0]} • ${f[1]}`).join(' / ');
  const ev=(localEvents[d.date]||{items:[]}).items;
  $('#todayTitle').textContent=d.label+' — '+d.title; {const k=$('#todayKicker');if(k)k.textContent=dayIndexByPhoneDate()===idx?'⭐ TRYB DZISIAJ':'📅 PODGLĄD DNIA (nie dziś wg telefonu)';} $('#previewDay').value=idx; $('#planbDay').value=idx;
  $('#prevDay').disabled=idx<=0; $('#nextDay').disabled=idx>=trip.length-1;
  $('#todayActions').innerHTML=`<div class="today-card hardline"><span class="harddot"></span><div><div class="kicker">NIEPRZEKRACZALNE</div><strong>${d.hard}</strong></div></div>
  <div class="quickbar2"><a class="btn primary full" href="${primaryHref}">${p.privateAnchor?(privAddr(d)?"🧭 Nawiguj do noclegu":"🧭 Adres z prywatnego planu"):royalDay?"🚢 Royal / bilet":p.primary_label}</a>
    <div class="two"><a class="btn" href="${returnHref}">${navReturnLabel(d,p)}</a><a class="btn green" data-app-view="live" href="${stateHref(idx,'live')}">🔴 Na żywo</a></div></div>`;
  $('#todayBody').innerHTML=`  <div class="today-card"><div class="kicker">PLAN DNIA — odhaczaj w trakcie</div>${checklistHtml(d)}</div>
  ${alertCount?`<a class="foldlink" data-app-view="day" href="${stateHref(idx,'day')}"><span>⚠️ ${alertCount} ${alertCount===1?'rzecz':'rzeczy'} do sprawdzenia</span><i>›</i></a>`:''}
  <details class="fold"><summary>🍽 Jedzenie: ${foods||'w cenie / elastycznie'}</summary><p class="small">Pełne warianty A/B są w widoku „Dzień”.</p></details>
  ${ev.length?`<details class="fold"><summary>🎟 Wydarzenia lokalne (${ev.length})</summary>${ev.map(e=>`<p class="small"><b>${e.t}</b><br>${e.when} • ${e.where}</p>`).join('')}<p class="small">Szczegóły, pewność i linki: widok „Dzień”. Przed wyjściem potwierdź godziny i bilety.</p></details>`:''}
  <a class="foldlink" data-app-view="day" href="${stateHref(idx,'day')}"><span>📅 Cały dzień: trasa, jedzenie, przewodnik</span><i>›</i></a>`;
  renderPhaseChips();
}
function syncNav(){document.querySelectorAll('.nav[data-app-view]').forEach(el=>{const on=el.dataset.appView===(selectedView==='planb'?'today':selectedView);el.classList.toggle('active',on);if(on)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});}
function applyState(idx,view,{scroll=true}={}){
  selectedIndex=idx; selectedView=view; document.body.dataset.view=view==='planb'?'today':view;
  renderTodayCompact(idx); renderDayGrid(); renderDayDetail(idx); execution?.setDay(); renderPhaseChips(); syncNav();
  if(view==='planb') openPlanBSheet(idx,false); else closePlanBSheet(false);
  if(scroll&&view!=='planb') window.scrollTo(0,0);
}
function dayNum(d){return Number(d.date.slice(-2));}
function privAddr(d){return (execution?execution.getAddress(dayNum(d)>=19?'address_dt':'address'):'').trim();}
function privHref(d,p,which){const a=privAddr(d);return a?gmaps(a,which==='return'?(p.primary==='transit'?'transit':'driving'):(p.primary||'transit')):'https://www.google.com/maps';}
function navReturnLabel(d,p){const n=dayNum(d);return p.privateReturn?(privAddr(d)?"↩ Nawiguj do noclegu":"↩ Adres z prywatnego planu"):n===20?"✈ MIA — terminal odlotów":n===12?"⚓ PortMiami — potwierdź terminal":n>=13&&n<=18?"🚢 Royal — czas / all-aboard":"↩ Powrót / baza";}
function phaseOptions(d){const n=dayNum(d),u=[["unknown","Nie ustalono / wybierz etap"]];if(n===9)return [...u,["before","Przed przylotem / w podróży"],["airport","Na lotnisku w Miami"],["lodging","Już w noclegu"]];if(n===12)return [...u,["city","Przed transferem / w drodze"],["terminal","W terminalu, przed wejściem"],["onboard","Już na statku"]];if(n>=14&&n<=16)return [...u,["before","Przed zbiórką Royal SHOREX"],["during","W trakcie wycieczki Royal"],["after","Po wycieczce, poza statkiem"],["onboard","Już na statku"]];if(n===18)return [...u,["before","Na statku przed wyspą"],["ashore","Na CocoCay"],["onboard","Już po powrocie na statek"]];if(n===19)return [...u,["onboard","Jeszcze na statku / w terminalu"],["bags","Bagaże jeszcze z nami"],["stored","Bagaże zabezpieczone w hotelu"]];if(n===20)return [...u,["city","Jeszcze w mieście / w drodze"],["airport","Już w terminalu odlotów"]];return [["normal","Zwiedzanie / dzień na statku"]];}
function buildReplan(d,p,e,t,phase="unknown"){
 const n=dayNum(d),short=e!=="good"||!Number.isFinite(t)||t<=60,royal="https://www.royalcaribbean.com/booked",maps="https://www.google.com/maps";
 const result=(title,decision,keep,drop,href,label)=>({title,decision,keep,drop,dayRule:d.planb,href,label});
 const R=(title,decision,keep,drop)=>result(title,decision,keep,drop,royal,"Royal App / rezerwacje");
 const M=(title,decision,keep,drop)=>result(title,decision,keep,drop,maps,"Mapy — dokładny adres z prywatnego planu");
 const drop="Atrakcje dodatkowe i zbędne przejazdy.";
 if(!phaseOptions(d).some(x=>x[0]===phase))phase="unknown";
 if(n===20){
  if(phase==="airport")return result("Jesteście na MIA","Zostań w terminalu. Odprawa LOT, kontrola i gate; posiłek podporządkuj odprawie.","Lot i dokumenty; nie wychodź na miasto.", "Program miejski.","https://www.lot.com/","LOT — odprawa / lot");
  if(phase==="city")return result("Priorytet: terminal MIA","Jeśli bagaże są w hotelu, odbierz je niezwłocznie. Wyjazd cel 14:30 (wcześniej przy słabym LIVE lub małej energii), terminal 15:30–16:00. Jeśli czas zagrożony, odpuść wszystko i jedź na MIA; nie później niż 15:00 bez potwierdzonego krótkiego dojazdu.","Lot, dokumenty i bagaże; minimum 3 h przed odlotem, nie cel.","Zakupy, dodatkowy lunch i spacer przy ryzyku.",gmaps("Miami International Airport, Miami, FL","transit"),"MIA — trasa (środek transportu wg LIVE)");
  return result("Ustal etap lotu","Jeśli w mieście: bagaże i wyjazd na MIA cel 14:30, wcześniej przy ryzyku. Jeśli już na MIA: zostań w terminalu, odprawa i gate. Wybierz etap przed dalszą nawigacją.","Lot wg dokumentów; terminal cel 15:30–16:00.","Zwiedzanie przy ryzyku dla lotu.","https://www.miami-airport.com/","MIA — informacje");
 }
 if(n===12){
  if(phase==="city")return result("Priorytet: zaokrętowanie","Przygotuj bagaż i dokumenty, potwierdź terminal i slot w Royal, jedź transferem. Cel wyjazdu 09:30, przy złym LIVE nawet 09:00. Przy ryzyku spóźnienia kontaktuj Royal.","Terminal cel 10:30–11:00; wcześniejszy slot 11:30–12:00 do kontroli, odpłynięcie 16:30.","Wszystkie atrakcje miejskie.",gmaps("PortMiami, Miami, FL","driving"),"PortMiami — potwierdź właściwy terminal");
  if(phase==="terminal")return R("Zakończ odprawę","Zostań przy właściwym terminalu, postępuj wg obsługi Royal i aktualnego slotu. Po wejściu wykonaj muster.","Dokumenty, wejście na statek, DAY-1 BAG.","Zwiedzanie i powrót do hotelu.");
  if(phase==="onboard")return R("Formalności na statku","Najpierw muster, jeśli niewykonany. Potem posiłek i odpoczynek; wieczorny show jeśli rodzina gotowa.","Muster i bezpieczeństwo; Headliner wg Royal App.",drop);
  return R("Ustal etap zaokrętowania","Jeśli w mieście: jedź do potwierdzonego terminalu. W terminalu: odprawa. Na statku: muster. Nie zgadujemy, że już jesteście onboard.","Wyjazd cel 09:30; slot 11:30–12:00 do kontroli; odpłynięcie 16:30.","Zwiedzanie przed wejściem.");
 }
 if(n>=14&&n<=16){const [start,back]=({14:["08:30","15:00"],15:["08:00","13:30"],16:["09:30","16:00"]})[n];
  if(phase==="before")return R("Priorytet: zbiórka Royal","Sprawdź bilet i meeting point Royal TERAZ, według czasu statku. Zbiórka może być wcześniej niż "+start+". Jeśli ktoś nie może uczestniczyć, kontaktuj SHOREX; nie zakładaj zwrotu.","Wycieczka "+start+", dokumenty i instrukcje Royal. Nie opóźniaj zbiórki dla posiłku.","Niezależna wycieczka i transport.");
  if(phase==="during")return R("Jesteście z organizatorem Royal","Zostań z grupą. Potrzebę odpoczynku, skrócenia programu lub opóźnienie zgłoś przewodnikowi; nie oddalaj się samodzielnie.","Instrukcje Royal, bezpieczny powrót i aktualny all-aboard.","Samodzielny powrót i dodatkowe postoje poza grupą.");
  if(phase==="after")return R("Priorytet: wejście na statek",short?"Wróć teraz na statek, bez nowych atrakcji.":"Pozostań tylko przy terminalu, jeśli LIVE potwierdza zapas. Przy najmniejszym ryzyku wróć teraz na statek.","Cel onboard "+back+" lub wcześniej: co najmniej 30 min przed aktualnym all-aboard. Jeśli cel zagrożony, idź do potwierdzonego terminalu i kontaktuj Royal.","Dalszy przejazd i oddalanie się od portu; lunch na statku jako fallback.");
  if(phase==="onboard")return R("Już na statku","Zostań na pokładzie; posiłek i odpoczynek. Nie wychodź ponownie tylko po dodatkowy spacer.","Aktualny all-aboard i odpłynięcie.","Dodatkowe zwiedzanie portu.");
  return R("Ustal etap wycieczki","Przed zbiórką: bilet Royal i meeting point; w trakcie: pozostań z grupą; po wycieczce: wróć na statek do "+back+" lub wcześniej wg all-aboard. Wybierz etap, nie zakładaj zakończenia wycieczki.","SHOREX "+start+", czas statku i aktualny all-aboard.",drop);
 }
 if(n===18){
  if(phase==="ashore")return R("CocoCay: priorytet powrotu",short?"Rozpocznij powrót na statek teraz.":"Pozostań blisko pomostu tylko przy potwierdzonym zapasie. Zacznij powrót na statek najpóźniej 14:45, wcześniej przy ryzyku.","Onboard cel 15:15 lub wcześniej: co najmniej 30 min przed aktualnym all-aboard; pakowanie, posiłek, Wizard 19:00.",drop);
  if(phase==="onboard")return R("Po powrocie: pakowanie","Prysznic, pakowanie i termin wystawienia walizek z Royal. Posiłek 17:00–18:05; Wizard wg Royal App, jeśli rodzina gotowa.","Dokumenty, ubrania na rano, bagaż i zejście 19.12.","Ponowne zejście i dodatkowe atrakcje.");
  if(phase==="before")return R("Przed zejściem: oceń zapas",short?"Przy małej energii zostań na statku albo wybierz krótki pobyt blisko pomostu po sprawdzeniu czasu.":"Zejście tylko przy potwierdzonym zapasie do powrotu.","Onboard cel 15:15 lub wcześniej wg all-aboard; pakowanie i Wizard 19:00.",drop);
  return R("Ustal etap CocoCay","Jeśli na wyspie: wróć na statek do 15:15 lub wcześniej wg all-aboard. Jeśli na statku po powrocie: pakowanie i posiłek; nie schodź ponownie.","Powrót, pakowanie, Wizard wg Royal App.",drop);
 }
 if(n===19){
  if(phase==="onboard")return R("Priorytet: zejście i bagaż","Postępuj wg przydzielonego slotu Royal. Odbierz bagaże i jedź do hotelu; muzeum dopiero po ich zabezpieczeniu.","Dokumenty, wszystkie bagaże, hotel.","Frost przy opóźnieniu.");
  if(phase==="stored")return result("Bagaże zabezpieczone",short?"Skróć Frost albo zrezygnuj; check-in od 15:00 i odpoczynek.":"Frost tylko jeśli nadal wystarcza czas; wróć na check-in od 15:00.","Bagaże i nocleg.",drop,maps,"Mapy — dokładny adres z prywatnego planu");
  if(phase==="unknown")return R("Ustal etap zejścia","Jeśli jeszcze na statku, zejście wg Royal. Jeśli bagaże z Wami, najpierw hotel i potwierdzony luggage hold. Bez potwierdzenia nie idź do Frost.","Check-in od 15:00; skróć muzeum przy opóźnieniu.",drop);
  return result("Najpierw bagaże","Jedź do hotelu i potwierdź luggage hold. Bez zabezpieczenia bagaży nie idź do Frost.","Check-in od 15:00; skróć muzeum przy opóźnieniu.","Muzeum przed zabezpieczeniem bagażu.",maps,"Mapy — dokładny adres z prywatnego planu");
 }
 if(n===9){if(phase==="lodging")return M("Dotarliście","Posiłek w pobliżu lub na wynos, następnie odpoczynek.","Nocleg i regeneracja.",drop);if(phase==="airport")return M("Najpierw bagaż i nocleg","Po immigration i odbiorze bagażu sprawdź instrukcje wejścia; wybierz transfer prywatny lub sprawdzony transit. Kolacja po dotarciu.","Adres prywatny, dokumenty, bagaż, bezpieczny transfer.",drop);return result("Podróż i odpoczynek","Przed lądowaniem: realizuj lot; po lądowaniu: immigration, bagaż i transfer; po wejściu: posiłek. Wybierz etap.","Lot i nocleg; opóźnienie przesuwa bloki po przylocie.","Atrakcje po locie.","https://www.miami-airport.com/","MIA — informacje");}
 if(n===13||n===17){const show=n===13?"STARBURST":"AQUA ACTION!";return R(short?"Skróć dzień na statku":"Plan elastyczny na statku",short?"Odpocznij; pomiń dodatkowe atrakcje i przygotuj wczesny posiłek.":"Kontynuuj tylko jeśli energia i dostępność pozwalają; kolacja i dojście przed show.","Rezerwacja "+show+"; przy złym samopoczuciu można opuścić show. Sprawdź przydział dining i instrukcje Royal.",drop);}
 if(n===10)return M(short?"Skróć South Beach / Wynwood":"Warunkowo South Beach",short?"Jeżeli jeszcze w Wynwood, zostań w dzielnicy. Jeśli już na plaży, sprawdź dojazd i wróć wcześniej.":"Sprawdź G20 w obu kierunkach; >75 min lub istotny objazd oznacza Wynwood zamiast South Beach.","Cel rozpoczęcia powrotu 15:00, przy ryzyku wcześniej; adres prywatny.",drop);
 return M(short?"Pomiń Vizcaya":"Little Havana + warunkowa Vizcaya",short?"Wybierz najbliższy bezpieczny klaster i wróć do Wynwood; nie rozpoczynaj Vizcaya.":"Vizcaya tylko jeśli dojazd do 13:45, energia i LIVE pozwalają. Inaczej Wynwood.","Powrót 15:15–17:00, pakowanie 17:00–18:00 i przygotowanie transferu 12.12.",drop);
}
function replan(){
 const idx=Number($('#planbDay').value),d=trip[idx];if(!d)return;const p=routeProfiles[d.date]||{},phase=$('#planbPhase').value,requestedTime=Number($('#timeleft').value),available=execution?execution.planBTime(d,phase,requestedTime):requestedTime,r=buildReplan(d,p,$('#energy').value,available,phase),notice=execution?.planBNotice(d,phase)||'';
 $('#result').innerHTML='<div class="result"><div class="kicker">PLAN B • '+d.label+'</div><h3>'+r.title+'</h3><div class="planbline planbdecision"><b>Decyzja teraz:</b> '+r.decision+(notice?'<p class="exec-warning">'+notice+'</p>':'')+'</div><div class="planbline"><b>Nieprzekraczalne:</b> '+d.hard+'</div><details class="fold"><summary>Zostaje / odpuszczamy / reguła dnia</summary><div class="planbline"><b>Zostaje:</b> '+r.keep+'</div><div class="planbline"><b>Odpuszczamy:</b> '+r.drop+'</div><div class="planbline"><b>Reguła dnia:</b> '+r.dayRule+'</div></details><div class="planbactions"><a class="btn" href="'+r.href+'">'+r.label+'</a><a class="btn green" data-app-view="day" href="'+stateHref(idx,'day')+'">Pełny harmonogram</a></div></div>';
}
let planBContextDate="";
function updatePlanBContext(idx){const d=trip[idx];$('#planbContext').innerHTML=d?'<b>'+d.label+' — '+d.title+'</b><br><span class="small">'+d.hard+'</span>':'Wybierz dzień.';if(!d)return;const sel=$('#planbPhase'),options=phaseOptions(d),prior=sel.value;sel.innerHTML=options.map(x=>'<option value="'+x[0]+'">'+x[1]+'</option>').join('');sel.value=planBContextDate===d.date&&options.some(x=>x[0]===prior)?prior:options[0][0];if(planBContextDate!==d.date)$('#result').innerHTML="";planBContextDate=d.date;renderPlanBControls();}
function segFor(containerId,selectId,items){
  const host=$(containerId),sel=$(selectId);if(!host||!sel)return;
  const had=host.contains(document.activeElement),fv=had?document.activeElement.dataset.segValue:null;
  host.innerHTML=items.map(([v,t])=>`<button type="button" class="chip" role="radio" aria-checked="${String(sel.value)===String(v)}" data-seg-select="${selectId}" data-seg-value="${v}">${t}</button>`).join('');
  if(had){const b=[...host.querySelectorAll('[data-seg-value]')].find(x=>x.dataset.segValue===fv);if(b)b.focus({preventScroll:true});}
}
function renderPlanBControls(){
  const d=trip[Number($('#planbDay').value)];
  if(d) segFor('#planbPhaseChips','#planbPhase',phaseOptions(d).map(x=>[x[0],x[1]]));
  segFor('#energySeg','#energy',[['good','🙂 Dobrze'],['mid','😐 Średnio'],['low','🫠 Koniec baterii']]);
  segFor('#timeSeg','#timeleft',[['30','30 min'],['60','ok. 1 h'],['120','2 h+']]);
}
function openPlanBSheet(idx=selectedIndex,navigate=true){
  const dlg=$('#planbDialog'); if(!dlg.open){planBContextDate='';$('#result').innerHTML='';}
  $('#planbDay').value=idx; updatePlanBContext(idx);
  if(!dlg.open&&execution){const ph=execution.getPhase();if(phaseOptions(trip[idx]).some(x=>x[0]===ph)){$('#planbPhase').value=ph;renderPlanBControls();}}
  replan();
  if(!dlg.open){if(typeof dlg.showModal==='function') dlg.showModal(); else dlg.setAttribute('open','');}
  if(navigate&&selectedView!=='planb') navigateApp(idx,'planb');
}
function closePlanBSheet(navigate=true){
  const dlg=$('#planbDialog'); if(dlg&&dlg.open){suppressDialogNavigation=!navigate;if(typeof dlg.close==='function') dlg.close(); else dlg.removeAttribute('open');}
}
async function requestWakeLock(){
  if(!('wakeLock' in navigator)||document.visibilityState!=='visible') return;
  try{wakeLock=await navigator.wakeLock.request('screen');wakeLock.addEventListener('release',()=>{wakeLock=null;updateWakeButton();});}
  catch(e){wakeLock=null;wakeLockWanted=false;}
  updateWakeButton();
}
async function toggleWakeLock(){
  wakeLockWanted=!wakeLockWanted;
  if(wakeLockWanted) await requestWakeLock(); else if(wakeLock){await wakeLock.release();wakeLock=null;}
  updateWakeButton();
}
function updateWakeButton(){
  const b=$('#wakeBtn');if(!b)return;const active=!!wakeLock&&!wakeLock.released;
  b.textContent=active?'☀️ Ekran aktywny: wł.':'☀️ Ekran aktywny: wył.';b.classList.toggle('wake-on',active);b.setAttribute('aria-pressed',active?'true':'false');
}
function setupWakeLock(){
  const b=$('#wakeBtn');if('wakeLock' in navigator){b.hidden=false;b.addEventListener('click',toggleWakeLock);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&wakeLockWanted&&!wakeLock) requestWakeLock();});}
}
let netOk=navigator.onLine,lastNetOk=navigator.onLine?Date.now():0,netTimer=0;
function fmtTime(t){return t?new Date(t).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'}):'brak';}
function updateNetworkBadge(){const b=$('#netBadge');if(!b)return;b.textContent=netOk?'● ONLINE':'● OFFLINE';b.classList.toggle('offline',!netOk);b.title=netOk?'':'Ostatnia potwierdzona łączność: '+fmtTime(lastNetOk);
  document.documentElement.classList.toggle('net-down',!netOk);
  document.documentElement.style.setProperty('--netmsg',JSON.stringify('⚠️ Brak internetu (ostatnia łączność: '+fmtTime(lastNetOk)+'). Linki „Na żywo” mogą się nie otworzyć — użyj zapisanego planu.'));}
// navigator.onLine is true on ship Wi-Fi without internet, so confirm with a real request.
async function probeNetwork(){
  let ok=false;
  if(navigator.onLine){const c=new AbortController(),t=setTimeout(()=>c.abort(),5000);try{const r=await fetch('./version.json?probe='+Date.now(),{cache:'no-store',signal:c.signal});ok=r.ok&&typeof (await r.json()).version==='string';}catch(e){ok=false;} /* a captive portal's 200 page is not JSON */clearTimeout(t);}
  const was=netOk;netOk=ok;if(ok)lastNetOk=Date.now();updateNetworkBadge();if(ok&&!was)checkGuideVersion();return ok;
}
function versionParts(v){return String(v).split('.').map(x=>parseInt(x,10)||0);}
function isNewerVersion(remote,local){const a=versionParts(remote),b=versionParts(local);for(let i=0;i<Math.max(a.length,b.length);i++){const x=a[i]||0,y=b[i]||0;if(x>y)return true;if(x<y)return false;}return false;}
async function checkGuideVersion(){
  if(swRegistration?.waiting){$('#updateText').textContent='Gotowa aktualizacja aplikacji. Odśwież teraz.';$('#updateBanner').classList.add('show');}
  if(!netOk)return;try{const r=await fetch('./version.json?ts='+Date.now(),{cache:'no-store'});if(!r.ok)return;const v=await r.json();if(v&&v.version&&(isNewerVersion(v.version,APP_VERSION)||(v.version===APP_VERSION&&Number(v.build||0)>APP_BUILD))){$('#updateText').textContent=`Nowa wersja: ${v.version}${v.note?' — '+v.note:''}`;$('#updateBanner').classList.add('show');}}catch(e){}
}
let updateRequested=false;
async function applyUpdate(){updateRequested=true;try{if(swRegistration){await swRegistration.update();if(swRegistration.waiting){swRegistration.waiting.postMessage({type:'SKIP_WAITING'});return;}}}catch(e){}location.reload();}
function setupInstall(){
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstallPrompt=e;if(!standalone())$('#installBox').style.display='block';});
  const standalone=()=>window.matchMedia&&(window.matchMedia('(display-mode: standalone)').matches||navigator.standalone);
  $('#installBtn').addEventListener('click',async()=>{if(!deferredInstallPrompt)return;deferredInstallPrompt.prompt();await deferredInstallPrompt.userChoice;deferredInstallPrompt=null;$('#installBox').style.display='none';});
  $('#installLaterBtn').addEventListener('click',()=>$('#installBox').style.display='none');
}
async function setupServiceWorker(){
  if(!('serviceWorker' in navigator)||!(location.protocol==='https:'||location.hostname==='localhost'))return;
  try{swRegistration=await navigator.serviceWorker.register('./service-worker.js',{updateViaCache:'none'});navigator.serviceWorker.addEventListener('controllerchange',()=>{if(updateRequested)location.reload();});swRegistration.addEventListener('updatefound',()=>{const worker=swRegistration.installing;if(worker)worker.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)checkGuideVersion();});});await swRegistration.update();checkGuideVersion();}catch(e){}
}
function setupEvents(){
  document.addEventListener('click',e=>{
    const appLink=e.target.closest('[data-app-view]');if(appLink){e.preventDefault();const idx=Number(appLink.dataset.dayIndex??selectedIndex);navigateApp(Number.isNaN(idx)?selectedIndex:idx,appLink.dataset.appView||'today',{replace:appLink.classList.contains('nav')||appLink.classList.contains('daychip')});return;}
    const alertBtn=e.target.closest('[data-alert-id]');if(alertBtn){toggleAlert(alertBtn.dataset.alertId);return;}
    const copyBtn=e.target.closest('[data-copy-address]');if(copyBtn){copyText(copyBtn.dataset.copyAddress,copyBtn);return;}
    if(e.target.closest('[data-open-planb]')){openPlanBSheet(selectedIndex,true);return;}
  });
  $('#previewDay').addEventListener('change',e=>navigateApp(Number(e.target.value),'today',{replace:true}));
  $('#prevDay').addEventListener('click',()=>{if(selectedIndex>0)navigateApp(selectedIndex-1,'today',{replace:true});});
  $('#nextDay').addEventListener('click',()=>{if(selectedIndex<trip.length-1)navigateApp(selectedIndex+1,'today',{replace:true});});
  document.addEventListener('click',e=>{const chip=e.target.closest('[data-phase]');if(!chip)return;const sel=$('#execPhase');sel.value=chip.dataset.phase;sel.dispatchEvent(new Event('change',{bubbles:true}));renderPhaseChips();});
  // The same checklist exists in "Dziś" and "Dzień": keep both views in sync without re-rendering (keeps focus).
  document.addEventListener('change',e=>{const el=e.target.closest?.('[data-progress-index]');if(!el)return;document.querySelectorAll('[data-progress-index="'+el.dataset.progressIndex+'"][data-progress-day="'+el.dataset.progressDay+'"]').forEach(o=>{if(o!==el)o.checked=el.checked;});});
  $('#planbDay').addEventListener('change',e=>{const idx=Number(e.target.value);updatePlanBContext(idx);if(selectedView==='planb')navigateApp(idx,'planb',{replace:true});renderPlanBControls();replan();});
  document.addEventListener('click',e=>{const b=e.target.closest('[data-seg-select]');if(!b)return;const sel=$(b.dataset.segSelect);sel.value=b.dataset.segValue;sel.dispatchEvent(new Event('change',{bubbles:true}));});
  $('#planbPhase').addEventListener('change',()=>{renderPlanBControls();replan();});
  $('#energy').addEventListener('change',()=>{renderPlanBControls();replan();});
  $('#timeleft').addEventListener('change',()=>{renderPlanBControls();replan();});
  $('#replanBtn').addEventListener('click',replan);$('#planbNav').addEventListener('click',()=>openPlanBSheet(selectedIndex,true));$('#closePlanB').addEventListener('click',()=>closePlanBSheet(true));
  $('#planbDialog').addEventListener('close',()=>{if(suppressDialogNavigation){suppressDialogNavigation=false;return;}if(selectedView==='planb')navigateApp(selectedIndex,'today',{replace:true});});
  $('#applyUpdateBtn').addEventListener('click',applyUpdate);$('#dismissUpdateBtn').addEventListener('click',()=>$('#updateBanner').classList.remove('show'));
  window.addEventListener('online',probeNetwork);window.addEventListener('offline',()=>{netOk=false;updateNetworkBadge();});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')probeNetwork();});clearInterval(netTimer);netTimer=setInterval(probeNetwork,60000);
}
let themeMem=null;
function themeMode(){if(themeMem)return themeMem;try{return localStorage.getItem('miami:theme')||'auto';}catch(e){return 'auto';}}
function applyTheme(){
  const mode=themeMode(),light=mode==='light'||(mode==='auto'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.setAttribute('data-theme',light?'light':'dark');
  const t=document.querySelector('meta[name=theme-color]');if(t)t.content=light?'#eef2f7':'#0b1220';
  const host=$('#themeChips');if(host){
    if(!host.children.length)host.innerHTML=[['auto','Auto'],['light','Jasny'],['dark','Ciemny']].map(([v,l])=>`<button type="button" class="chip" role="radio" data-theme-mode="${v}">${l}</button>`).join('');
    host.querySelectorAll('[data-theme-mode]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.themeMode===mode)));
  }
}
function setupTheme(){
  applyTheme();
  document.addEventListener('click',e=>{const b=e.target.closest('[data-theme-mode]');if(!b)return;themeMem=b.dataset.themeMode;try{localStorage.setItem('miami:theme',themeMem);}catch(err){}applyTheme();});
  if(window.matchMedia)try{window.matchMedia('(prefers-color-scheme: light)').addEventListener('change',applyTheme);}catch(e){}
}
function refreshAddressLinks(){renderTodayCompact(selectedIndex);renderDayDetail(selectedIndex);}
function init(){window.addEventListener('miami:address',refreshAddressLinks);
  setupTheme();fillSelectors();setupNavigation();setupEvents();setupWakeLock();setupInstall();updateNetworkBadge();
  execution=setupExecution({trip,getDay:()=>trip[selectedIndex],phaseOptions,openPlanB:phase=>{openPlanBSheet(selectedIndex,true);if(phaseOptions(trip[selectedIndex]).some(x=>x[0]===phase))$('#planbPhase').value=phase;renderPlanBControls();replan();}});
  const state=readUrlState(),normalized=stateHref(state.idx,state.view);
  if(location.pathname+location.search!==normalized)history.replaceState({day:trip[state.idx].date,view:state.view},'',normalized);
  applyState(state.idx,state.view,{scroll:false});setupServiceWorker();probeNetwork();
}
init();
