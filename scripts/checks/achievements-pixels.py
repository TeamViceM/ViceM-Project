"""achievements-pixels.py — the achievement tile and the unlock toast at a
desktop geometry where corners leak (display DSF 1, app zoom 125: 1920x969, uiScale 125 /
textScale 111 / iconBump 4): the tile is whole device px, its inner highlight
is one device px, a locked tile carries no filter (opacity only), and the
toast's tile sits in its slot at whole px. RESETS the personal stores
(the suite's scratch store only). Headless 9224 ONLY; run directly:
    VICEM_CDP=http://127.0.0.1:9224 python scripts/checks/achievements-pixels.py
Writes 10x NEAREST crops to %TEMP%/vicem-shots/achievements-pixels-*.png.
Pointer maths: legacy-zoom rects are layout units; visual px = layout x zoom."""
import base64, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.stdout.reconfigure(encoding="utf-8")
from cdp import pick_page, CDP  # noqa: E402
from PIL import Image  # noqa: E402

OUT = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "Temp", "vicem-shots")
os.makedirs(OUT, exist_ok=True)

page = pick_page()
cdp = CDP(page["webSocketDebuggerUrl"])


def ev(expr):
    r = cdp.cmd("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)
    if "exceptionDetails" in r:
        raise SystemExit(r["exceptionDetails"])
    return r["result"].get("value")


def shot(name):
    path = os.path.join(OUT, name)
    with open(path, "wb") as f:
        f.write(base64.b64decode(cdp.cmd("Page.captureScreenshot", format="png")["data"]))
    return path


def pf(ok, text):
    out.append(f"{'PASS' if ok else 'FAIL'} {text}")


ZOOM = 1.25
BOX = "(() => { const e = %s; if (!e) return null; const r = e.getBoundingClientRect(); const k = Math.abs(r.width / e.offsetWidth - 1) < 0.02 ? %s : 1; return { l: r.left * k, t: r.top * k, w: r.width * k, h: r.height * k }; })()"

cdp.cmd("Emulation.clearDeviceMetricsOverride")
cdp.cmd("Emulation.setDeviceMetricsOverride", width=1920, height=969, deviceScaleFactor=1, mobile=False)
out = []
orig = None
try:
    cdp.cmd("Page.navigate", url="http://localhost:1420/")
    time.sleep(1.5)
    ev("localStorage.setItem('vicem.onboarded','1'); 'ok'")
    cdp.cmd("Page.navigate", url="http://localhost:1420/")
    time.sleep(1.5)
    # a clean record first (an earlier check leaves joins behind), then a join
    # fires First join + the server's first — the toast carries a tile
    orig = ev("(async()=>{const s=(ms)=>new Promise(r=>setTimeout(r,ms)); for(let i=0;i<150&&!(window.__vicem&&document.querySelector('.vm-topbar-item, .vm-nav-item'));i++) await s(100); for(let i=0;i<50&&document.querySelector('.vm-splash');i++) await s(100); const v=window.__vicem; const o=v.settings.load(); v.settings.save({...o, nav:'top', theme:'vice', uiScale:125, textScale:111, iconBump:4}); v.appearance.applyAppearance(v.settings.load()); for(let i=0;i<100&&!(window.__vicem.achievements&&v.players);i++) await s(50); await s(600); v.players.reset(); v.players.sync(); await s(400); v.players.join('keys-racing'); v.players.sync(); return o})()")
    time.sleep(0.5)
    t = ev(BOX % ("document.querySelector('.vm-toast-achievement .vm-ach-tile')", ZOOM))
    whole = lambda v: abs(v - round(v)) < 0.02  # noqa: E731
    pf(t is not None and whole(t["w"]) and whole(t["h"]), f"the toast's tile is whole device px ({t['w'] if t else 0:.2f})")
    pf(ev("!!document.querySelector('.vm-toast-label') && /Achievement unlocked/.test(document.querySelector('.vm-toast-label').textContent)"), "the toast carries the ACHIEVEMENT UNLOCKED microlabel")
    p0 = shot("achievements-pixels-toast.png")
    if t:
        crop = Image.open(p0).convert("RGB").crop((round(t["l"]) - 8, round(t["t"]) - 10, round(t["l"] + t["w"]) + 150, round(t["t"] + t["h"]) + 10))
        crop.resize((crop.width * 4, crop.height * 4), Image.NEAREST).save(os.path.join(OUT, "achievements-pixels-toast-4x.png"))
    # the server card: Kelly County — nothing earned there, every tile locked
    ev("[...document.querySelectorAll('.vm-topbar-item')].find((x)=>x.title==='Servers').click(); 'ok'")
    time.sleep(1.0)
    ev("[...document.querySelectorAll('.vm-srv-row')].find((r)=>r.textContent.includes('Kelly County'))?.click(); 'ok'")
    time.sleep(1.4)
    locked = ev(BOX % ("document.querySelector('.vm-ach-item.locked .vm-ach-tile')", ZOOM))
    style = ev("(() => { const t = document.querySelector('.vm-ach-item.locked .vm-ach-tile'); const cs = getComputedStyle(t); const lit = getComputedStyle(document.querySelector('.vm-ach-item:not(.locked) .vm-ach-tile') || t); return { filter: cs.filter, opacity: cs.opacity, litFilter: lit.filter, spread: parseFloat((cs.boxShadow.match(/-?[0-9.]+px/g) || [])[3]) }; })()")
    pf(locked is not None and whole(locked["w"]) and whole(locked["h"]), f"the server card's tile is whole device px ({locked['w'] if locked else 0:.2f})")
    spread_dev = style["spread"] * ZOOM
    pf(abs(spread_dev - 1) < 0.02, f"the inner highlight is one device px (computed {style['spread']}px = {spread_dev:.2f} device)")
    pf(style["filter"] == "none" and style["opacity"] == "0.45", f"a locked tile is dimmed by opacity only ({style['opacity']}, filter {style['filter']})")
    pf(style["litFilter"] == "none", "a lit tile carries no filter either")
    p1 = shot("achievements-pixels-card.png")
    if locked:
        crop = Image.open(p1).convert("RGB").crop((round(locked["l"]) - 6, round(locked["t"]) - 6, round(locked["l"] + locked["w"]) + 170, round(locked["t"] + locked["h"]) + 6))
        crop.resize((crop.width * 4, crop.height * 4), Image.NEAREST).save(os.path.join(OUT, "achievements-pixels-locked-4x.png"))
    # Keys Racing: earned tiles lit, and the whole-pixel box at the card's entrance
    ev("[...document.querySelectorAll('.vm-srv-row')].find((r)=>r.textContent.includes('Keys Racing'))?.click(); 'ok'")
    time.sleep(1.4)
    lit = ev(BOX % ("document.querySelector('.vm-ach-item:not(.locked) .vm-ach-tile')", ZOOM))
    # the left edge sits wherever the column puts it; the painter snaps an
    # untransformed box, so only the SIZE has to be whole
    pf(lit is not None and whole(lit["w"]) and whole(lit["h"]), f"an earned tile is whole device px on both axes ({lit['w'] if lit else 0:.2f} × {lit['h'] if lit else 0:.2f}; left {lit['l'] if lit else 0:.2f}, snapped by the painter)")
    p2 = shot("achievements-pixels-lit.png")
    if lit:
        crop = Image.open(p2).convert("RGB").crop((round(lit["l"]) - 6, round(lit["t"]) - 6, round(lit["l"] + lit["w"]) + 170, round(lit["t"] + lit["h"]) + 6))
        crop.resize((crop.width * 4, crop.height * 4), Image.NEAREST).save(os.path.join(OUT, "achievements-pixels-lit-4x.png"))
finally:
    if orig is not None:
        ev("(o => { const v = window.__vicem; v.players.reset(); v.settings.save(o); v.appearance.applyAppearance(v.settings.load()); })(" + json.dumps(orig) + ")")
    cdp.cmd("Emulation.clearDeviceMetricsOverride")
for line in out:
    print(line)
print(f"{sum(l.startswith('PASS') for l in out)} PASS, {sum(l.startswith('FAIL') for l in out)} FAIL · crops in {OUT}")
