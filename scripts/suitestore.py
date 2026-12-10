#!/usr/bin/env python3
"""suitestore.py — the check suite runs on its OWN store, not the player's.

The personal stores live in ONE file under the
ViceM home — `<home>\\store.json`, served at /v1/store — shared by the player's
browser, the window and the headless the suite drives. The checks were written
against default settings and clean stores (they reset keys, the leak audit
saves default settings without restoring them), so running them on the player's
own store would wipe it: their layout overwritten with defaults, their played
map emptied.

This swaps the store around a suite run, through the routes (no restart):

    python scripts/suitestore.py save      the player's map → %TEMP%\\vicem-suite-store.json,
                                           then an empty store with onboarded = true
    python scripts/suitestore.py restore   the saved map back (an upsert), then every
                                           key the suite added removed — and first the
                                           headless page taken off the app, so nothing
                                           left running can write into the player's store
                                           (cdp.py --goto about:blank does the same by hand)

scripts/suite.sh calls save first and restore from its EXIT trap. While the
suite runs, nothing else should write the store (a browser tab's write would
land in the scratch store and be overwritten by the restore).
"""
import json
import os
import sys
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")
BASE = os.environ.get("VICEM_SERVE_URL", "http://127.0.0.1:8901")
SAVED = os.path.join(os.environ.get("TEMP", "."), "vicem-suite-store.json")


def call(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(BASE + path, method=method, data=data, headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as r:
        text = r.read()
        return json.loads(text) if text else None


def save():
    current = call("GET", "/v1/store")
    with open(SAVED, "w", encoding="utf-8") as f:
        json.dump(current, f)
    for key in current:
        call("DELETE", f"/v1/store/{key}")
    call("PUT", "/v1/store/vicem.onboarded", True)
    print(f"[suitestore] the player's {len(current)} keys are set aside; the suite starts from an empty store")


def park():
    """Take the headless page off the app BEFORE the player's keys go back. A
    page left on the launcher keeps running it with the scratch state in
    memory, and its next write — the boot seed alone — lands in the player's
    own store. Only a browser VICEM_CDP names (the variable the checks read):
    never a default, which would be the player's own debug window."""
    host = os.environ.get("VICEM_CDP")
    if not host:
        return
    try:
        from websocket import create_connection

        targets = json.load(urllib.request.urlopen(f"{host}/json", timeout=5))
        page = next((t for t in targets if t["type"] == "page" and t["url"].startswith("http://localhost:1420")), None)
        if page is None:
            return
        ws = create_connection(page["webSocketDebuggerUrl"], timeout=10, suppress_origin=True)
        ws.send(json.dumps({"id": 1, "method": "Page.navigate", "params": {"url": "about:blank"}}))
        ws.recv()
        ws.close()
        print("[suitestore] the headless page is off the app — nothing of the suite can write from here")
    except Exception as e:  # a page that would not park must never stop the restore
        print(f"[suitestore] the headless page could not be taken off the app: {e}")


def restore():
    if not os.path.exists(SAVED):
        print("[suitestore] nothing was set aside — not restoring")
        return
    park()
    with open(SAVED, encoding="utf-8") as f:
        saved = json.load(f)
    now = call("GET", "/v1/store")
    call("POST", "/v1/store", saved)
    for key in [k for k in now if k not in saved]:
        call("DELETE", f"/v1/store/{key}")
    os.remove(SAVED)
    print(f"[suitestore] the player's {len(saved)} keys are back; {len([k for k in now if k not in saved])} suite keys removed")


if __name__ == "__main__":
    {"save": save, "restore": restore}[sys.argv[1]]()
