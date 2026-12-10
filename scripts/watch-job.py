"""Run one of ViceM's long jobs through its route and watch the status until it
ends — the build from source or the pre-warm. Prints every phase change, the
progress, then the record. `python -u job.py build|prewarm`."""
import json
import sys
import time
import urllib.request

B = "http://127.0.0.1:8901"
which = sys.argv[1] if len(sys.argv) > 1 else "build"


def post(p, body=None):
    r = urllib.request.Request(B + p, data=json.dumps(body or {}).encode(), headers={"content-type": "application/json"}, method="POST")
    try:
        return json.loads(urllib.request.urlopen(r, timeout=15).read())
    except urllib.error.HTTPError as e:
        return {"error": e.read().decode(errors="replace"), "status": e.code}


def get(p):
    return json.loads(urllib.request.urlopen(B + p, timeout=10).read())


print(post(f"/v1/runtime/{which}"), flush=True)
t0 = time.time()
last = None
while time.time() - t0 < 1500:
    s = get("/v1/runtime")
    if which == "build":
        p = s["buildProgress"]
        line = f"{p['phase']} · {int(time.time() - t0)} s · {p['logTail'][-1][:110] if p['logTail'] else ''}" if p else None
    else:
        p = s["prewarmProgress"]
        line = f"file {p['file']} · {p['pct']}% of bytes · {p['shaders']} shaders · pipelines {p['pipelines']} · {int(time.time() - t0)} s" if p else None
    if line != last:
        print(f"{time.time()-t0:6.0f}s {line}", flush=True)
        last = line
    if p is None:
        break
    time.sleep(2)
s = get("/v1/runtime")
rec = s["build"] if which == "build" else s["prewarm"]
print("record:", json.dumps(rec), flush=True)
if which == "build":
    print("install:", json.dumps(s["entries"][0]["install"]), flush=True)
log = rec["log"]
try:
    lines = open(log, encoding="utf-8", errors="replace").read().splitlines()
    print(f"--- {log}: {len(lines)} lines; the last 6:")
    for l in lines[-6:]:
        print("   ", l[:200])
except OSError as e:
    print("log:", e)
