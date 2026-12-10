"""identity-pixels.py — the Identity pixel pass + the pointer path, at a
desktop geometry where corners leak (display DSF 1, app zoom 125: 1920x969, uiScale 125 /
textScale 111 / iconBump 4). Headless 9224 ONLY; run it directly:
    VICEM_CDP=http://127.0.0.1:9224 python scripts/checks/identity-pixels.py
Prints PASS/FAIL lines like the JS checks, and writes 10x NEAREST crops of the
card's top-left corner, the slot's ring and the menu's right edge to
%TEMP%/vicem-shots/identity-pixels-*.png for a look.

What it measures: the player card's border rows/columns in device px (a crisp
edge = one row of border luminance, not two blended ones), the account slot's
hover ring (whole device px — 2 CSS px = 2.5 device px would smear), the
menu's right edge flush with the slot's, and the pointer path a JS check
can't drive: dwell opens the card, the bridge onto it keeps it, leaving
closes it. Pointer maths: legacy-zoom rects are layout units, the pointer
takes VISUAL px = layout x zoom."""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.stdout.reconfigure(encoding="utf-8")
from cdp import pick_page, CDP  # noqa: E402
from PIL import Image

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
    data = cdp.cmd("Page.captureScreenshot", format="png")["data"]
    import base64
    with open(path, "wb") as f:
        f.write(base64.b64decode(data))
    return path


def lum(img, x, y):
    r, g, b = img.getpixel((x, y))[:3]
    return round(0.2126 * r + 0.7152 * g + 0.0722 * b)


def crop10(src, name, x, y, w=14, h=14):
    im = Image.open(src).convert("RGB")
    c = im.crop((x, y, x + w, y + h)).resize((w * 10, h * 10), Image.NEAREST)
    p = os.path.join(OUT, name)
    c.save(p)
    return p


def pf(ok, text):
    out.append(f"{'PASS' if ok else 'FAIL'} {text}")


def move(x, y):
    # legacy zoom: layout x zoom = visual; the pointer takes visual px
    cdp.cmd("Input.dispatchMouseEvent", type="mouseMoved", x=x, y=y)


def center_visual(sel):
    return ev(f"(() => {{ const el = document.querySelector({json.dumps(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); const z = {ZOOM}; return {{ x: (r.left + r.width / 2) * z, y: (r.top + r.height / 2) * z }}; }})()")


cdp.cmd("Emulation.clearDeviceMetricsOverride")
cdp.cmd("Emulation.setDeviceMetricsOverride", width=1920, height=969, deviceScaleFactor=1, mobile=False)
ZOOM = 1.25
out = []
try:
    cdp.cmd("Page.navigate", url="http://localhost:1420/")
    time.sleep(1.5)
    ev("localStorage.setItem('vicem.onboarded','1'); 'ok'")
    cdp.cmd("Page.navigate", url="http://localhost:1420/")
    time.sleep(1.5)
    orig = ev("(async()=>{const s=(ms)=>new Promise(r=>setTimeout(r,ms)); for(let i=0;i<150&&!(window.__vicem&&document.querySelector('.vm-topbar-item, .vm-nav-item'));i++) await s(100); for(let i=0;i<50&&document.querySelector('.vm-splash');i++) await s(100); const v=window.__vicem; const o=v.settings.load(); v.settings.save({...o, nav:'top', theme:'vice', uiScale:125, textScale:111, iconBump:4}); v.appearance.applyAppearance(v.settings.load()); await s(500); return o})()")
    ev("[...document.querySelectorAll('.vm-topbar-item')].find((x)=>x.title==='Servers').click(); 'ok'")
    time.sleep(0.9)
    ev("[...document.querySelectorAll('.vm-srv-row')].find((r)=>r.textContent.includes('Vice City Nights')).click(); 'ok'")
    time.sleep(0.9)

    # ---- the card, opened by a real dwell on a reviewer's handle (scrolled
    # into view first — the community column is a scroller of its own)
    ev("document.querySelectorAll('.vm-cmt .vm-player-handle')[1].scrollIntoView({ block: 'center' }); 'ok'")
    time.sleep(0.4)
    h = ev("(() => { const h = document.querySelectorAll('.vm-cmt .vm-player-handle')[1]; const r = h.getBoundingClientRect(); const z = getComputedStyle(document.documentElement).zoom; const k = Math.abs(r.width / h.offsetWidth - 1) < 0.02 ? parseFloat(z) : 1; return { x: (r.left + r.width / 2) * k, y: (r.top + r.height / 2) * k }; })()")
    under = ev(f"(() => {{ const e = document.elementFromPoint({h['x']}, {h['y']}); return e ? e.className || e.tagName : null; }})()")
    out.append(f"pointer at ({h['x']:.1f}, {h['y']:.1f}) visual px; elementFromPoint → {under}; inner {ev('innerWidth')}x{ev('innerHeight')}")
    move(h["x"], h["y"])
    time.sleep(0.15)
    pf(not ev("!!document.querySelector('.vm-player-card')"), "a pointer resting 150ms on a handle opens nothing (the dwell is a beat)")
    time.sleep(0.8)
    opened = ev("!!document.querySelector('.vm-player-card')")
    pf(opened, "the 0.6s dwell opens the card")
    if not opened:
        raise RuntimeError("the dwell did not open the card — see the diagnostics above")
    box = ev("(() => { const c = document.querySelector('.vm-player-card'); if (!c) return null; const r = c.getBoundingClientRect(); const z = getComputedStyle(document.documentElement).zoom; const k = Math.abs(r.width / c.offsetWidth - 1) < 0.02 ? parseFloat(z) : 1; return { l: r.left * k, t: r.top * k, r: r.right * k, b: r.bottom * k, w: r.width * k, h: r.height * k }; })()")
    # the bridge: onto the card keeps it, away closes it
    move(box["l"] + box["w"] / 2, box["t"] + box["h"] / 2)
    time.sleep(0.4)
    pf(ev("!!document.querySelector('.vm-player-card')"), "moving onto the card keeps it open (the bridge)")
    move(600, 900)
    time.sleep(0.5)
    pf(not ev("!!document.querySelector('.vm-player-card')"), "leaving the card closes it")
    # reopen for the pixel read (keyboard path — deterministic)
    ev("document.querySelectorAll('.vm-cmt .vm-player-handle')[1].focus(); 'ok'")
    time.sleep(0.5)
    box = ev("(() => { const c = document.querySelector('.vm-player-card'); if (!c) return null; const r = c.getBoundingClientRect(); const z = getComputedStyle(document.documentElement).zoom; const k = Math.abs(r.width / c.offsetWidth - 1) < 0.02 ? parseFloat(z) : 1; return { l: r.left * k, t: r.top * k, r: r.right * k, b: r.bottom * k, w: r.width * k, h: r.height * k }; })()")
    p1 = shot("identity-pixels-card.png")
    im = Image.open(p1).convert("RGB")
    L, T, R, B = (round(box[k]) for k in "ltrb")
    # the border (--line-strong over bg) reads as a bump in luminance: a crisp
    # edge is ONE row above the page level; a fractional edge blends over two.
    # The card is a vertical mini profile: its top is the BANNER
    # (bright art), so the top edge is read for information only and the
    # assertion samples the foot edge and the left edge down in the dark body.
    col = [lum(im, L + 60, y) for y in range(T - 3, T + 4)]
    row = [lum(im, x, T + 40) for x in range(L - 3, L + 4)]
    foot = [lum(im, R - 40, y) for y in range(B - 3, B + 4)]  # R-40: the footer's empty right end, clear of its chevron
    body = [lum(im, x, B - 20) for x in range(L - 3, L + 4)]
    out.append(f"card top edge luminance rows (y-3..y+3): {col}")
    out.append(f"card left edge luminance cols (x-3..x+3) at the banner: {row}")
    out.append(f"card foot edge luminance rows (y-3..y+3): {foot}")
    out.append(f"card left edge luminance cols (x-3..x+3) at the body: {body}")
    out.append(f"card box in device px: l {box['l']:.2f} t {box['t']:.2f} r {box['r']:.2f} b {box['b']:.2f} (w {box['w']:.2f})")
    # a crisp edge is ONE peak row (the compositor snaps a layout box — the
    # rect may be fractional); a smeared one spreads the border over two
    def peak(vals):
        return sum(1 for v in vals if v > 40) == 1
    pf(peak(foot) and peak(body), "the card's border is one crisp device row / column (not blended over two)")
    crop10(p1, "identity-pixels-card-corner.png", L - 4, T - 4)
    ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); 'ok'")
    time.sleep(0.3)

    # ---- the slot's hover ring
    c = center_visual(".vm-topbar-account")
    move(c["x"], c["y"])
    time.sleep(0.5)
    p2 = shot("identity-pixels-slot.png")
    sb = ev("(() => { const s = document.querySelector('.vm-topbar-account'); const r = s.getBoundingClientRect(); const z = getComputedStyle(document.documentElement).zoom; const k = Math.abs(r.width / s.offsetWidth - 1) < 0.02 ? parseFloat(z) : 1; return { l: r.left * k, t: r.top * k, r: r.right * k, b: r.bottom * k, w: r.width * k }; })()")
    im2 = Image.open(p2).convert("RGB")
    # down the slot's LEFT edge, not across its top: the level pill lifts over
    # the ring's top on hover and the level ring itself sits just inside it
    # — the left edge is a flat vertical band of the
    # hover ring alone, away from both
    cx, cy = round(sb["l"]), round((sb["t"] + sb["b"]) / 2)
    ring_rows = [lum(im2, x, cy) for x in range(cx - 6, cx + 7)]
    out.append(f"slot box in device px: l {sb['l']:.2f} t {sb['t']:.2f} w {sb['w']:.2f}; ring luminance columns down the left edge (x-6..x+6): {ring_rows}")
    ring = [v for v in ring_rows if 15 < v < 40]  # the pink-soft ring (≈25) over the page (≈12); above 40 is the level ring's own track (≈50+, XP + badges)
    # ±2 is the circle's own AA at the top of its arc (the slot sits at a half
    # device px, so the top row's coverage varies by layout); a quarter-pixel
    # edge — 3 CSS px at 125% — read 21 vs 25
    pf(len(ring) >= 2 and max(ring) - min(ring) <= 2, f"the slot's hover ring is uniform — no dimmer edge row ({ring})")
    crop10(p2, "identity-pixels-slot-ring.png", cx - 7, cy - 7)

    # ---- the menu, flush with the slot's right edge
    ev("document.querySelector('.vm-topbar-account').click(); 'ok'")
    time.sleep(0.5)
    p3 = shot("identity-pixels-menu.png")
    mb = ev("(() => { const m = document.querySelector('.vm-account-menu'); const r = m.getBoundingClientRect(); const z = getComputedStyle(document.documentElement).zoom; const k = Math.abs(r.width / m.offsetWidth - 1) < 0.02 ? parseFloat(z) : 1; return { l: r.left * k, r: r.right * k, t: r.top * k, w: r.width * k }; })()")
    out.append(f"menu right {mb['r']:.2f} vs slot right {sb['r']:.2f} (device px); menu l {mb['l']:.2f} t {mb['t']:.2f} w {mb['w']:.2f}")
    pf(abs(mb['r'] - sb['r']) <= 0.5, "the menu's right edge is flush with the slot's")
    im3 = Image.open(p3).convert("RGB")
    mr = round(mb["r"])
    mcols = [lum(im3, x, round(mb['t']) + 20) for x in range(mr - 3, mr + 4)]
    out.append(f"menu right edge luminance cols (x-3..x+3): {mcols}")
    pf(sum(1 for v in mcols if v > 40) == 1, "the menu's right border is one crisp device column")
    crop10(p3, "identity-pixels-menu-edge.png", mr - 7, round(mb["t"]) + 14)
    ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); 'ok'")
except Exception as e:
    out.append(f"ERROR {e}")
finally:
    ev("(async()=>{ const v=window.__vicem; v.settings.save(%s); v.appearance.applyAppearance(v.settings.load()); return 'restored'; })()" % json.dumps(orig))
    cdp.cmd("Emulation.clearDeviceMetricsOverride")  # an override can outlive the process — never leave one
    cdp.cmd("Page.navigate", url="http://localhost:1420/")
for line in out:
    print(line)
