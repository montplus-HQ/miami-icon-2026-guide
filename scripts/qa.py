from pathlib import Path
import json, re, sys
from html.parser import HTMLParser

ROOT=Path(__file__).resolve().parents[1]
errors=[]
warnings=[]

required=[
    "index.html","styles.css","app.js","trip-data.js","manifest.webmanifest",
    "service-worker.js","version.json","offline.html","icon-192.png","icon-512.png"
]
for name in required:
    if not (ROOT/name).exists():
        errors.append(f"Missing required file: {name}")

def load_json(name):
    try:
        return json.loads((ROOT/name).read_text(encoding="utf-8"))
    except Exception as e:
        errors.append(f"{name} invalid JSON: {e}")
        return {}

manifest=load_json("manifest.webmanifest")
version=load_json("version.json")
index=(ROOT/"index.html").read_text(encoding="utf-8") if (ROOT/"index.html").exists() else ""
app=(ROOT/"app.js").read_text(encoding="utf-8") if (ROOT/"app.js").exists() else ""
data=(ROOT/"trip-data.js").read_text(encoding="utf-8") if (ROOT/"trip-data.js").exists() else ""
styles=(ROOT/"styles.css").read_text(encoding="utf-8") if (ROOT/"styles.css").exists() else ""

if manifest:
    for key in ("name","short_name","start_url","display","icons"):
        if key not in manifest: errors.append(f"manifest missing: {key}")
    if manifest.get("display")!="standalone":
        warnings.append("manifest display is not standalone")
    if len(manifest.get("shortcuts",[]))<3:
        warnings.append("manifest shortcuts missing or incomplete")

if version and not re.fullmatch(r"\d+\.\d+\.\d+",str(version.get("version",""))):
    errors.append("version.json version must be semver x.y.z")

for day in range(9,21):
    date=f"2026-12-{day:02d}"
    if date not in data:
        errors.append(f"Trip day missing from trip-data.js: {date}")

for token in ("TRYB DZISIAJ","NA ŻYWO","PLAN B","NIEPRZEKRACZALNE","PLAN SIĘ ZMIENIŁ"):
    if token not in index+app:
        errors.append(f"Required UI layer missing: {token}")

bad_route="Government Center → Green Line southbound → Earlington Heights"
good_route="Government Center → Green Line northbound"
if bad_route in data+index:
    errors.append("CRITICAL ROUTE ERROR: Dec20 Government Center → Earlington Heights cannot be southbound.")
if good_route not in data+index or "kierunku Palmetto" not in data+index:
    errors.append("Dec20 transit backup must state Green Line northbound toward Palmetto to Earlington Heights.")

for token in ("id=\"planbDialog\"","id=\"wakeBtn\"","id=\"dayDetail\"","type=\"module\" src=\"app.js?v=094-r12\""):
    if token not in index:
        errors.append(f"Modern UI hook missing: {token}")
if "typeof (await r.json()).version==='string'" not in app: errors.append("Connectivity probe must validate version.json payload (captive portal 200 pages)")
for token in ("updateViaCache:'none'","window.navigation","document.startViewTransition","navigator.wakeLock","renderDayDetail"):
    if token not in app:
        errors.append(f"Modern behavior missing: {token}")


# Service worker integrity: HASHES must match the files on disk and CORE_FILES, or offline install fails.
import hashlib, shutil, subprocess
sw_text=(ROOT/"service-worker.js").read_text(encoding="utf-8")
sw_hashes=dict(re.findall(r'"(\./[^"]*)": "([0-9a-f]{64})"',sw_text))
for key,h in sw_hashes.items():
    name=key.split("?")[0]; name="index.html" if name=="./" else name[2:]
    f=ROOT/name
    if not f.exists(): errors.append(f"service-worker HASHES lists missing file: {key}")
    elif hashlib.sha256(f.read_bytes()).hexdigest()!=h:
        errors.append(f"service-worker HASH stale for {key}: run python3 scripts/update-hashes.py")
exec_js=(ROOT/"execution.js").read_text(encoding="utf-8")
m=re.search(r"CORE_FILES=\[(.*?)\]",exec_js)
if m and set(re.findall(r"'([^']+)'",m.group(1)))!=set(sw_hashes): errors.append("CORE_FILES in execution.js differs from service-worker HASHES")
cache_m=re.search(r"const CACHE='([^']+)'",sw_text)
if cache_m and f"v{version.get('version')}-r{version.get('build')}" not in cache_m.group(1): errors.append("service-worker CACHE name does not match version.json version/build")
for key in sw_hashes:
    if "?v=" in key and key.split("?v=")[1] not in index: warnings.append(f"cache-busting query of {key} not referenced in index.html")
if shutil.which("node"):
    for t in sorted((ROOT/"scripts").glob("test-*.mjs")):
        r=subprocess.run(["node",str(t)],capture_output=True,text=True)
        if r.returncode!=0: errors.append(f"{t.name} failed: {(r.stdout+r.stderr).strip()[-300:]}")
else: warnings.append("node not found: test-*.mjs skipped")

secret_patterns={
    "Google API key":r"AIza[0-9A-Za-z\-_]{30,}",
    "GitHub token":r"gh[pousr]_[0-9A-Za-z]{20,}",
    "OpenAI-style key":r"\bsk-[0-9A-Za-z\-_]{20,}",
}
combined="\n".join([index,app,data,styles,(ROOT/"execution.js").read_text(encoding="utf-8") if (ROOT/"execution.js").exists() else ""])
for label,pat in secret_patterns.items():
    if re.search(pat,combined):
        errors.append(f"Possible secret found: {label}")


# Public repo: block personal details that were deliberately anonymized (hotel, home city, flight/show times, child mentions).
public_files=[p for p in ROOT.rglob("*") if p.is_file() and ".git" not in p.parts and "scripts" not in p.parts and p.suffix in {".js",".html",".md",".txt",".json",".webmanifest",".css"}]
private_patterns={
    "hotel name/address":r"(?i)yotel|227 NE 2nd|\bVela\b",
    "home city":r"Gdańsk|Gdańska",
    "child / child seat":r"(?i)fotelik|car seat|dziecko|dziecka|dzieci\b|\bwózek|trójk",
    "flight times":r"(?i)\b(19:35|17:35|16:35|08:50|14:10)\b|\b1175\b|\b1055\b",
    "cabin number":r"(?i)kabin\w*\s+[A-Z]?\d?-?\d{4}\b",
    "show times":r"\b(19:15|19:45)\b",
    "prices paid":r"\$\d{2,3}\.\d{2}",
    "e-mail address":r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}",
}
for f in public_files:
    text=f.read_text(encoding="utf-8",errors="ignore")
    for label,pat in private_patterns.items():
        m=re.search(pat,text)
        if m: errors.append(f"Privacy: {label} in {f.relative_to(ROOT)}: {m.group(0)!r}")

# Do not put actual personal data or booking IDs in this PUBLIC test script.
# Generic pattern checks are not a complete privacy audit; compare locally to private sources before a release.
for pattern in (r"(?i)\b(?:numer rezerwacji|booking reference|numer kabiny|numer apartamentu)\s*[:=]\s*[A-Z0-9-]{4,}",):
    if re.search(pattern,combined):
        errors.append("Potential private identifier in public runtime")

class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__(); self.ids=set(); self.hrefs=[]
    def handle_starttag(self,tag,attrs):
        d=dict(attrs)
        if "id" in d: self.ids.add(d["id"])
        if tag=="a" and "href" in d: self.hrefs.append(d["href"])

p=LinkParser(); p.feed(index)
for href in p.hrefs:
    if href.startswith("http://"):
        errors.append(f"Insecure external link: {href}")

sw=(ROOT/"service-worker.js").read_text(encoding="utf-8") if (ROOT/"service-worker.js").exists() else ""
for name in ("index.html","styles.css","app.js","trip-data.js","manifest.webmanifest","version.json","offline.html","icon-192.png","icon-512.png"):
    if name not in sw:
        errors.append(f"service-worker core does not mention: {name}")
if "SKIP_WAITING" not in sw:
    errors.append("service-worker missing update activation handler")
if "navigationPreload.disable" not in sw:
    errors.append("service-worker missing explicit navigation preload policy")

print("Miami + Icon guide QA")
print("=====================")
for w in warnings: print("WARN:",w)
for e in errors: print("ERROR:",e)
if errors:
    print(f"\nFAILED: {len(errors)} error(s)")
    sys.exit(1)
print("\nPASS: modular app shell, trip coverage, route invariant, PWA hooks and privacy checks are OK.")
