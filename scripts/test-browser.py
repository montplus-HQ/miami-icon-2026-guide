from pathlib import Path
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import tempfile, shutil, tarfile, zipfile, io, json
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def end_headers(self):
        self.send_header('Cache-Control','no-store');super().end_headers()
class Server:
    def __init__(self,path):
        self.s=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(path)))
        self.t=Thread(target=self.s.serve_forever,daemon=True);self.t.start();self.url=f'http://localhost:{self.s.server_port}/'
    def close(self): self.s.shutdown();self.s.server_close()

def view(page,name):
    page.locator(f'.bottom [data-app-view="{name}"]').click();expect(page.locator('body')).to_have_attribute('data-view',name)

def check_ready(page):
    view(page,'more')
    page.wait_for_function("navigator.serviceWorker.controller !== null",timeout=12000)
    page.locator('#offlineCheck').click(timeout=10000)
    expect(page.locator('#offlineStatus')).to_contain_text('11/11',timeout=10000);view(page,'today')

def choose_day(page,n):
    page.locator('#previewDay').select_option(str(n-9));expect(page.locator('#todayTitle')).to_contain_text(f'{n} XII',timeout=5000)

def run():
    server=Server(ROOT);passed=[];errors=[];external=[]
    def ok(name): passed.append(name);print('PASS',name,flush=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
        ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,timezone_id='Europe/Warsaw',geolocation={'latitude':25.76,'longitude':-80.19,'accuracy':22},permissions=['geolocation'],service_workers='allow')
        page=ctx.new_page();page.set_default_timeout(7000)
        page.on('pageerror',lambda e: errors.append(str(e)));page.on('request',lambda r:external.append(r.url) if not r.url.startswith(server.url) else None)
        page.goto(server.url+'?day=2026-12-10&view=today',wait_until='domcontentloaded');check_ready(page)
        expect(page.locator('#execDeadline')).to_contain_text('Podgląd innego dnia');ok('fresh install + real SW + 11/11 cache + preview guard')
        for n in range(9,21):
            choose_day(page,n);expect(page.locator('#dayDetail .exec-step')).to_have_count([4,7,7,9,8,7,6,7,9,11,6,7][n-9]);expect(page.locator('#execProgress')).to_contain_text('/');
        ok('render all 12 days, 88 rows with checkboxes')
        choose_day(page,10);view(page,'day');page.locator('#dayDetail .exec-step input').first.check();expect(page.locator('#execProgress')).to_contain_text('1/7');page.reload(wait_until='domcontentloaded');expect(page.locator('#dayDetail .exec-step input').first).to_be_checked();expect(page.locator('#execProgress')).to_contain_text('1/7');page.locator('#dayDetail .exec-step input').first.uncheck();expect(page.locator('#execProgress')).to_contain_text('0/7');ok('manual progress persisted and reversible')
        view(page,'more');page.get_by_text('GPS na żądanie',exact=True).click();page.locator('#gpsRead').click();expect(page.locator('#gpsStatus')).to_contain_text('dokładność ok. 22 m');expect(page.locator('#gpsMap')).to_be_enabled();page.locator('#gpsClear').click();expect(page.locator('#gpsStatus')).to_contain_text('usunięta');expect(page.locator('#gpsMap')).to_be_disabled();ok('GPS with synthetic fix, accuracy, clearing; no external request')
        page.get_by_text('Moje adresy (tylko na tym telefonie)',exact=True).click();page.locator('#privateAddress').fill('TEST ADDRESS ONLY');page.locator('#privateSave').click();expect(page.locator('#privateMap')).to_be_enabled();page.reload(wait_until='domcontentloaded');page.get_by_text('Moje adresy (tylko na tym telefonie)',exact=True).click();expect(page.locator('#privateMap')).to_be_enabled();page.locator('#privateClear').click();expect(page.locator('#privateMap')).to_be_disabled();ok('private address opt-in local save and deletion')
        # Actual Chromium offline mode, not merely a mock of navigator.onLine.
        ctx.set_offline(True);page.reload(wait_until='domcontentloaded');expect(page.locator('#todayTitle')).to_contain_text('10 XII');check_ready(page);choose_day(page,20);page.locator('#execPhase').select_option('city');page.locator('#execPlanB').click();expect(page.locator('#planbDialog')).to_be_visible();expect(page.locator('#planbPhase')).to_have_value('city');expect(page.locator('#result')).to_contain_text('Priorytet: terminal MIA');expect(page.locator('#result')).to_contain_text('14:30');page.locator('#closePlanB').click();expect(page.locator('#planbDialog')).not_to_be_visible();ok('offline reload + day switch + real Plan B UI (MIA)')
        ctx.set_offline(False);assert not external,external;ok('no automatic request outside app origin')
        # Missing cache entry must not show ready, no false green state.
        page.evaluate("async()=>{const c=await caches.open('miami-icon-v0.9.4-r11');await c.delete(new URL('./execution.js?v=094-r11',location.href));}")
        view(page,'more');page.locator('#offlineCheck').click();expect(page.locator('#offlineStatus')).to_contain_text('Brakuje 1');ok('incomplete cache detected')
        ctx.close()
        # Clock tests with controlled time; real browser, synthetic time.
        c2=browser.new_context(viewport={'width':390,'height':844},timezone_id='Europe/Warsaw');p2=c2.new_page();p2.on('pageerror',lambda e:errors.append(str(e)));p2.clock.install(time=datetime(2026,12,16,19,35,tzinfo=timezone.utc));p2.goto(server.url+'?day=2026-12-16&view=today');expect(p2.locator('#execClock')).to_contain_text('Potwierdź aktualną datę');p2.locator('#execPhase').select_option('after');p2.locator('#shipInput').fill('2026-12-16T14:35');p2.locator('#shipConfirm').click();expect(p2.locator('#execDeadline')).to_contain_text('16:00');expect(p2.locator('#execDeadline')).to_contain_text('1 h 25 min');p2.locator('#allAboard').fill('15:30');expect(p2.locator('#execDeadline')).to_contain_text('15:00');p2.locator('#execPlanB').click();expect(p2.locator('#planbPhase')).to_have_value('after');p2.locator('#energy').select_option('good');p2.locator('#timeleft').select_option('120');expect(p2.locator('#result')).to_contain_text('Wróć teraz na statek');expect(p2.locator('#result')).to_contain_text('cel wejścia na statek 15:00');ok('ship clock, earlier all-aboard, Plan B time cap in browser');c2.close()
        # GPS denial and unavailable localStorage must not break navigation.
        c3=browser.new_context();c3.add_init_script("Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(ok,fail)=>fail({code:1})}});Storage.prototype.getItem=Storage.prototype.setItem=Storage.prototype.removeItem=function(){throw new Error('test blocked');};")
        p3=c3.new_page();p3.on('pageerror',lambda e:errors.append(str(e)));p3.goto(server.url+'?day=2026-12-10&view=more');expect(p3.locator('#storageStatus')).to_contain_text('Zapis lokalny niedostępny');p3.get_by_text('GPS na żądanie',exact=True).click();p3.locator('#gpsRead').click();expect(p3.locator('#gpsStatus')).to_contain_text('Brak zgody');p3.locator('.bottom [data-app-view="day"]').click();p3.locator('#dayDetail .exec-step input').first.check();expect(p3.locator('#execProgress')).to_contain_text('1/7');ok('GPS denied + storage blocked fallback');c3.close();browser.close()
    server.close();assert not errors,errors
    print(json.dumps({'passed':passed,'pageErrors':errors,'externalAutomaticRequests':external},ensure_ascii=False),flush=True)
if __name__=='__main__':run()
