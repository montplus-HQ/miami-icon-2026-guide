"""Rewrite HASHES in service-worker.js from the files on disk. Run after every edit of a cached file."""
from pathlib import Path
import hashlib, re
ROOT=Path(__file__).resolve().parents[1]
sw=(ROOT/"service-worker.js").read_text(encoding="utf-8")
def digest(key):
    name=key.split("?")[0]
    name="index.html" if name=="./" else name[2:]
    return hashlib.sha256((ROOT/name).read_bytes()).hexdigest()
def repl(m):
    return f'  "{m.group(1)}": "{digest(m.group(1))}"'
new=re.sub(r'  "(\./[^"]*)": "[0-9a-f]{64}"',repl,sw)
(ROOT/"service-worker.js").write_text(new,encoding="utf-8")
print("HASHES updated" if new!=sw else "HASHES already current")
