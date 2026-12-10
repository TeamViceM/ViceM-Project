#!/usr/bin/env python3
"""watch-window.py — read-only watcher of a game run started FROM THE WINDOW
(Tauri). The window hosts the whole service in-process: there is no HTTP port
to poll, so this reads the runtime status through the WebView's own handle over
CDP (VICEM_CDP=http://127.0.0.1:9226 — `VICEM_WINDOW_CDP=1 pnpm tauri:dev`).
Start it BEFORE Play is clicked; it ends when the run ends (or after 25 min).

    VICEM_CDP=http://127.0.0.1:9226 python scripts/watch-window.py
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding="utf-8")
from cdp import pick_page, CDP  # noqa: E402

page = pick_page()
cdp = CDP(page["webSocketDebuggerUrl"])


def status():
    r = cdp.cmd("Runtime.evaluate", returnByValue=True, awaitPromise=True, expression=(
        "window.__vicem.runtime.status().then((s) => ({ phase: s.session.phase, el: s.session.elapsedMs,"
        " beats: s.session.plugin && s.session.plugin.beats, conn: s.session.plugin && s.session.plugin.connected,"
        " fps: s.session.telemetry.fps, frame: s.session.telemetry.frameMs, story: s.session.telemetry.storyLoad,"
        " last: s.sessions[0] && { how: s.sessions[0].how, el: s.sessions[0].elapsedMs, beats: s.sessions[0].plugin && s.sessions[0].plugin.beats, exit: s.sessions[0].exitCode, fake: s.sessions[0].fake } }))"
    ))
    return r["result"].get("value")


t0 = time.time()
running = False
last_beats = None
while time.time() - t0 < 25 * 60:
    s = status()
    el = time.time() - t0
    if s["phase"] == "running":
        running = True
        b = s.get("beats")
        if b is not None and (b < 3 or b % 10 == 0) and b != last_beats:
            print(f"{el:6.1f}s RUNNING · beats {b} · {s['el']} ms · fps {s.get('fps')} · frame {s.get('frame')} ms · story {s.get('story')}", flush=True)
        last_beats = b
    elif running:
        l = s.get("last") or {}
        print(f"{el:6.1f}s IDLE · the run: {l.get('how')} · exit {l.get('exit')} · {l.get('el')} ms · plugin beats {l.get('beats')} · fake {l.get('fake')}", flush=True)
        break
    time.sleep(1.5)
else:
    print("no run came in 25 minutes — giving up", flush=True)
