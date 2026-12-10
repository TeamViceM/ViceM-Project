# Auto theme: the emulated prefers-color-scheme decides. Run from scripts/checks:
#   python appearance-auto.py          (VICEM_CDP=http://127.0.0.1:9223 for Canary)
import json
import os
import sys
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from websocket import create_connection  # noqa: E402

HOST = os.environ.get("VICEM_CDP", "http://127.0.0.1:9222")
page = [t for t in json.load(urllib.request.urlopen(f"{HOST}/json")) if t["type"] == "page" and t["url"].startswith("http")][0]
ws = create_connection(page["webSocketDebuggerUrl"], timeout=30, suppress_origin=True)
mid = 0


def cmd(method, **params):
    global mid
    mid += 1
    ws.send(json.dumps({"id": mid, "method": method, "params": params}))
    while True:
        msg = json.loads(ws.recv())
        if msg.get("id") == mid:
            return msg.get("result", {})


def ev(expr):
    return cmd("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)["result"].get("value")


SETUP = "(async()=>{const a=window.__vicem.appearance; window.__o=window.__vicem.settings.load(); a.applyAppearance({...window.__o, theme:'auto'}); return 1})()"
RESTORE = "(async()=>{window.__vicem.appearance.applyAppearance(window.__o); return 1})()"
bg = lambda: ev("getComputedStyle(document.documentElement).getPropertyValue('--bg-0').trim()")  # noqa: E731

ev(SETUP)
cmd("Emulation.setEmulatedMedia", features=[{"name": "prefers-color-scheme", "value": "light"}])
light = bg()
cmd("Emulation.setEmulatedMedia", features=[{"name": "prefers-color-scheme", "value": "dark"}])
dark = bg()
cmd("Emulation.setEmulatedMedia", features=[])
ev(RESTORE)
print(f"{'PASS' if light == '#f3f4f7' else 'FAIL'} auto/light -> {light}")
print(f"{'PASS' if dark == '#0b0c10' else 'FAIL'} auto/dark -> {dark}")
