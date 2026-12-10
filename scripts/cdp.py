#!/usr/bin/env python3
"""cdp.py — drive the launcher's debug Chrome (remote-debugging-port 9222).

The chrome-devtools MCP in this workspace can miss the browser if Chrome
launches after the MCP session starts; this script talks to CDP directly so
the UI-tweaking loop (screenshot -> edit -> hot-reload -> screenshot) never
depends on it.

Start the browser once:
    chrome.exe --remote-debugging-port=9222 --user-data-dir=%TEMP%/chrome-vicem-debug

Usage:
    python scripts/cdp.py shot.png                     # viewport screenshot
    python scripts/cdp.py shot.png --full              # full-page screenshot
    python scripts/cdp.py shot.png --size 1440x900     # force a viewport size
    python scripts/cdp.py --eval "document.title"      # evaluate JS, print JSON
    python scripts/cdp.py --goto /servers              # navigate the SPA
"""
import argparse
import atexit
import base64
import json
import os
import time
import urllib.request

from websocket import create_connection

# VICEM_CDP=http://127.0.0.1:9223 points the script at a second browser
# (e.g. Chrome Canary — modern Chromium behaves differently on CSS zoom)
DEBUG_HOST = os.environ.get("VICEM_CDP", "http://127.0.0.1:9222")


def pick_page(match=None):
    targets = json.load(urllib.request.urlopen(f"{DEBUG_HOST}/json"))
    # the launcher's page first; a page parked on about:blank (nothing of the
    # app runs there — see --goto about:blank) is taken when it is the only one,
    # so a parked browser can still be driven back onto the app
    pages = [t for t in targets if t["type"] == "page" and t["url"].startswith("http")]
    if match:
        pages = [t for t in pages if match in t["url"]]
    if not pages:
        pages = [t for t in targets if t["type"] == "page" and t["url"] == "about:blank"]
    if not pages:
        raise SystemExit("no http page target found — is the launcher open?")
    return pages[0]


class CDP:
    def __init__(self, ws_url):
        # suppress_origin: Chrome 111+ rejects CDP websockets that send an
        # Origin header unless --remote-allow-origins is passed at launch.
        # VICEM_CDP_TIMEOUT (seconds) for long check scripts — the default
        # covers a screenshot; the events check waits on 10s polls.
        self.ws = create_connection(ws_url, timeout=int(os.environ.get("VICEM_CDP_TIMEOUT", "30")), suppress_origin=True)
        self.mid = 0

    def cmd(self, method, **params):
        self.mid += 1
        mid = self.mid
        self.ws.send(json.dumps({"id": mid, "method": method, "params": params}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("shot", nargs="?", help="output .png path")
    ap.add_argument("--full", action="store_true", help="capture beyond the viewport")
    ap.add_argument("--size", help="force viewport, e.g. 1440x900")
    ap.add_argument("--eval", help="JS to evaluate; result printed as JSON")
    ap.add_argument("--eval-file", help="JS file to evaluate (a check script) — no command-line length limit")
    ap.add_argument("--goto", help="path to navigate to (same origin)")
    ap.add_argument("--hover", help="CSS selector to move the real pointer onto first (a true :hover state)")
    args = ap.parse_args()
    if args.eval_file:
        # a check script is read here rather than passed as an argument: the
        # Windows command line caps at ~32K chars and events.js outgrew it
        with open(args.eval_file, encoding="utf-8") as f:
            args.eval = f.read()

    page = pick_page()
    cdp = CDP(page["webSocketDebuggerUrl"])

    if args.goto:
        # no leading slash — Git Bash's MSYS path mangling rewrites one to a
        # Windows path before this script ever sees it
        # "about:blank" alone is taken literally: it takes the page OFF the app.
        # A page left on the app keeps running it — and when a scratch cycle has
        # closed, its next write (the boot seed alone) lands in the player's own
        # store. Park the page BEFORE the keys go back. (Built into the URL like
        # any path, it loaded the app at /about:blank through the SPA fallback.)
        where = args.goto.strip("/")
        cdp.cmd("Page.navigate", url="about:blank" if where == "about:blank" else f"http://localhost:1420/{where}")

    # a stale --size override from an earlier run poisons --full's content
    # measurement (it would size the shot to the overridden viewport) —
    # always start clean, THEN apply this run's --size. And this run's
    # override must not outlive it either: a check run after an ad-hoc
    # --size probe inherited that viewport (the lightbox check's geometry
    # is tuned to the window's own). atexit covers SystemExit paths too.
    cdp.cmd("Emulation.clearDeviceMetricsOverride")
    # focus emulation: the headless document loses system focus easily (a
    # --size probe, a second CDP client, another window) and a programmatic
    # .focus() then moves activeElement WITHOUT dispatching focus events —
    # React's onFocus never ran, and the checks that open a card by focusing a
    # name fails on the window state, not on the app. With this the
    # page believes it is focused: document.hasFocus() is true, focus fires.
    cdp.cmd("Emulation.setFocusEmulationEnabled", enabled=True)

    def _unoverride():
        try:
            cdp.cmd("Emulation.clearDeviceMetricsOverride")
        except Exception:
            pass

    atexit.register(_unoverride)
    if args.size:
        w, h = (int(x) for x in args.size.split("x"))
        cdp.cmd("Emulation.setDeviceMetricsOverride", width=w, height=h,
                deviceScaleFactor=1, mobile=False)

    if args.hover:
        # a real mouse move is the only way to reach :hover styles — JS can't
        # force them. Waits for the element (a fresh --goto is still mounting),
        # scrolls it into view, parks the pointer at its center. Pointer
        # coords are VISUAL px: legacy Chromium (rects unzoomed, ratio ≈ 1)
        # needs the html zoom factored in; standardized zoom reports rects
        # visual already (ratio ≈ zoom).
        center = None
        hovered = False
        for attempt in range(40):
            # the splash overlay sits over a freshly mounted app and would
            # take the pointer — wait it out, then keep re-aiming until the
            # element really is under the pointer (late layout shifts)
            res = cdp.cmd("Runtime.evaluate", returnByValue=True, expression=f"""(() => {{
                const el = document.querySelector({json.dumps(args.hover)});
                if (!el || el.closest('.vm-splash') || document.querySelector('.vm-splash')) return null;
                el.scrollIntoView({{ block: 'center' }});
                const r = el.getBoundingClientRect();
                const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
                const k = Math.abs(r.width / el.offsetWidth - 1) < 0.02 ? z : 1;
                return {{ x: (r.left + r.width / 2) * k, y: (r.top + r.height / 2) * k, hovered: el.matches(':hover') }};
            }})()""")["result"]["value"]
            if res:
                center = res
                cdp.cmd("Input.dispatchMouseEvent", type="mouseMoved", x=center["x"], y=center["y"])
                time.sleep(0.25)
                hovered = cdp.cmd("Runtime.evaluate", returnByValue=True, expression=f"document.querySelector({json.dumps(args.hover)})?.matches(':hover')")["result"]["value"]
                if hovered:
                    break
            time.sleep(0.25)
        if not center:
            raise SystemExit(f"--hover: no element matched {args.hover!r}")
        if not hovered:
            print(f"warning: --hover {args.hover!r}: pointer moved but :hover did not land")
        time.sleep(0.5)  # let hover transitions settle
        if not center:
            raise SystemExit(f"--hover: no element matched {args.hover!r}")
        cdp.cmd("Input.dispatchMouseEvent", type="mouseMoved", x=center["x"], y=center["y"])
        time.sleep(0.5)  # let hover transitions settle

    if args.eval:
        result = cdp.cmd("Runtime.evaluate", expression=args.eval,
                         returnByValue=True, awaitPromise=True)
        print(json.dumps(result.get("result", {}).get("value"), indent=2, default=str))

    if args.shot:
        cdp.cmd("Page.enable")
        if args.full:
            metrics = cdp.cmd("Page.getLayoutMetrics")
            size = metrics["cssContentSize"]
            cdp.cmd("Emulation.setDeviceMetricsOverride",
                    width=int(size["width"] + 1), height=int(size["height"] + 1),
                    deviceScaleFactor=1, mobile=False)
        data = cdp.cmd("Page.captureScreenshot",
                       captureBeyondViewport=bool(args.full))
        with open(args.shot, "wb") as f:
            f.write(base64.b64decode(data["data"]))
        print(f"saved {args.shot}")


if __name__ == "__main__":
    main()
