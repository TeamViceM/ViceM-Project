"""Watch a run over the wire — READ-ONLY: GET /v1/runtime, GET /v1/sessions,
POST /v1/presence (a query). Never launch, stop or expire anything. Prints the
first time it sees each fact, then the summary, then the plugin's own log."""
import json
import os
import sys
import time
import urllib.request

B = "http://127.0.0.1:8901"


def get(p):
    return json.loads(urllib.request.urlopen(B + p, timeout=5).read())


def post(p, body):
    r = urllib.request.Request(B + p, data=json.dumps(body).encode(), headers={"content-type": "application/json"}, method="POST")
    return json.loads(urllib.request.urlopen(r, timeout=5).read())


# ViceM's home - VICEM_HOME, else the default the dev loop and the window both use
HOME = os.environ.get("VICEM_HOME") or os.path.join(os.environ.get("LOCALAPPDATA", ""), "ViceM")
LOG = os.path.join(HOME, "plugin", "vicem-sixm.log")
log_before = open(LOG, encoding="utf-8", errors="replace").read().splitlines()
print(f"watching · the plugin log has {len(log_before)} lines · waiting for a session", flush=True)
t0 = time.time()
seen = set()
running = False
last_beats = None
while time.time() - t0 < 1500:
    try:
        s = get("/v1/runtime")
    except Exception as e:  # the server is never down for long; keep watching
        print(f"{time.time()-t0:6.1f}s read failed: {e}", flush=True)
        time.sleep(1)
        continue
    el = time.time() - t0
    ph = s["session"]["phase"]
    if ph == "running" and not running:
        running = True
        print(f"{el:6.1f}s RUNNING · fake={s['session']['fake']} · offered? {s['mods']}", flush=True)
    if ph == "running":
        p = s["session"].get("plugin")
        if p and p.get("connected") and "hello" not in seen:
            seen.add("hello")
            print(f"{el:6.1f}s PLUGIN CONNECTED · beats {p['beats']}", flush=True)
        if p and p.get("titleImage") and "title" not in seen:
            seen.add("title")
            print(f"{el:6.1f}s TITLE {p['titleImage']}", flush=True)
        if "sess" not in seen or "title" not in seen:
            for x in get("/v1/sessions"):
                if x.get("playerId") == "me":
                    h = x["hello"]
                    if "sess" not in seen:
                        seen.add("sess")
                        print(f"{el:6.1f}s SESSION pid {h['pid']} · exe {h['exe']} · sha {h['exeSha256'][:16]} · plugin {h['plugin']} · {x['runtimeId']} / {x['profileId']} · beats {x['beats']}", flush=True)
                    if x.get("title") and "wire-title" not in seen:
                        seen.add("wire-title")
                        print(f"{el:6.1f}s WIRE TITLE {x['title']}", flush=True)
        if "presence" not in seen:
            pr = post("/v1/presence", {"ids": ["me"]})
            if any(q.get("id") == "me" and q.get("inGame") for q in pr):
                seen.add("presence")
                print(f"{el:6.1f}s PRESENCE in game", flush=True)
        b = p["beats"] if p else None
        if b is not None and b != last_beats and (b < 3 or b % 5 == 0):
            print(f"{el:6.1f}s   beats {b} · elapsed {s['session']['elapsedMs']} ms", flush=True)
        last_beats = b
    elif running:
        l = s["sessions"][0]  # the newest row = the run that just ended
        print(f"{el:6.1f}s IDLE · {l['how']} · exit {l['exitCode']} · {l['elapsedMs']} ms · plugin {l['plugin']} · offered {l['pluginOffered']} · fake {l['fake']} · WARN {l['warn']} ERROR {l['error']}", flush=True)
        pr = post("/v1/presence", {"ids": ["me"]})
        print(f"         presence after: {[q for q in pr if q.get('id') == 'me']} · sessions {len(get('/v1/sessions'))}", flush=True)
        break
    time.sleep(0.5)
else:
    print("no session came in 25 minutes — giving up", flush=True)
time.sleep(1.5)
after = open(LOG, encoding="utf-8", errors="replace").read().splitlines()
print("--- the plugin's own log, the new lines:", flush=True)
for line in after[len(log_before):]:
    print("   ", line, flush=True)
if len(after) == len(log_before):
    print("    (none)", flush=True)
