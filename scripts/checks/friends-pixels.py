"""friends-pixels.py — presence at a desktop geometry (display DSF 1,
app zoom 125: 1920x969, uiScale 125 / textScale 111 / iconBump 4): the
online dot is whole device px over a ring of its surface, the rail pile's
faces step whole px, the card's status dot is whole px and teal-bright.
Headless 9224 ONLY; run it directly:
    VICEM_CDP=http://127.0.0.1:9224 python scripts/checks/friends-pixels.py
Writes 10x NEAREST crops to %TEMP%/vicem-shots/friends-pixels-*.png.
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


def lum(img, x, y):
    r, g, b = img.getpixel((x, y))[:3]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def crop10(src, name, x, y, w, h):
    im = Image.open(src).convert("RGB")
    c = im.crop((x, y, x + w, y + h)).resize((w * 10, h * 10), Image.NEAREST)
    p = os.path.join(OUT, name)
    c.save(p)
    return p


def pf(ok, text):
    out.append(f"{'PASS' if ok else 'FAIL'} {text}")


ZOOM = 1.25
BOX = "(() => { const e = %s; if (!e) return null; const r = e.getBoundingClientRect(); const k = Math.abs(r.width / e.offsetWidth - 1) < 0.02 ? %s : 1; return { l: r.left * k, t: r.top * k, r: r.right * k, b: r.bottom * k, w: r.width * k, h: r.height * k }; })()"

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
    orig = ev("(async()=>{const s=(ms)=>new Promise(r=>setTimeout(r,ms)); for(let i=0;i<150&&!(window.__vicem&&document.querySelector('.vm-topbar-item, .vm-nav-item'));i++) await s(100); for(let i=0;i<50&&document.querySelector('.vm-splash');i++) await s(100); const v=window.__vicem; const o=v.settings.load(); v.settings.save({...o, nav:'top', theme:'vice', uiScale:125, textScale:111, iconBump:4, hoverCards:true}); v.appearance.applyAppearance(v.settings.load()); v.players.setPresence('vacay_mike','vice-nights'); v.players.setPresence('noor','vice-nights'); v.players.setPresence('sofiar', null); for(let i=0;i<100&&!document.querySelector('.vm-friends-row');i++) await s(100); await s(600); return o})()")
    # ---- the rail row: the dot on a pile face, the pile's step
    row = ev(BOX % ("document.querySelector('.vm-friends-row')", ZOOM))
    faces = ev("[...document.querySelectorAll('.vm-friends-row .vm-pile-face .vm-avatar')].map((e) => { const r = e.getBoundingClientRect(); const k = Math.abs(r.width / e.offsetWidth - 1) < 0.02 ? %s : 1; return { l: r.left * k, w: r.width * k }; })" % ZOOM)
    step = faces[1]["l"] - faces[0]["l"]
    whole = lambda v: abs(v - round(v)) < 0.02  # noqa: E731
    pf(len(faces) == 2 and whole(faces[0]["w"]) and whole(step), f"the rail pile's faces and step are whole device px ({faces[0]['w']:.2f} px faces, step {step:.2f})")
    dot = ev("(() => { const a = getComputedStyle(document.querySelector('.vm-friends-row .vm-pile-face .vm-player-ava.vm-on'), '::after'); return { w: parseFloat(a.width), bw: parseFloat(a.borderLeftWidth), bg: a.backgroundColor }; })()")
    pf(whole(dot["w"] * ZOOM) and whole(dot["bw"] * ZOOM), f"the online dot is whole device px ({dot['w'] * ZOOM:.2f} over a {dot['bw'] * ZOOM:.2f} ring)")
    p1 = shot("friends-pixels-rail.png")
    crop10(p1, "friends-pixels-rail-row.png", round(row["l"]) - 4, round(row["t"]) - 4, round(row["w"]) + 8, round(row["h"]) + 8)
    # the dot hangs off the tile's bottom-right corner (Discord's), a (w + 2·ring)
    # box whose right/bottom edges are the tile's: its centre is ring + w/2 in
    im = Image.open(p1).convert("RGB")
    face_r = ev(BOX % ("document.querySelector('.vm-friends-row .vm-pile-face .vm-player-ava.vm-on')", ZOOM))
    w, bw = dot["w"] * ZOOM, dot["bw"] * ZOOM
    dx, dy = round(face_r["r"] - (bw + w / 2)), round(face_r["b"] - (bw + w / 2))
    surface = lum(im, round(row["l"]) + 6, round(row["t"]) + 6)
    pf(lum(im, dx, dy) > 120, f"the dot is teal-bright at its centre (luminance {lum(im, dx, dy):.0f} on a surface of {surface:.0f})")
    rx = round(face_r["r"] - bw / 2)
    pf(abs(lum(im, rx, dy) - surface) < 25, f"the ring reads as the row's surface ({lum(im, rx, dy):.0f} vs {surface:.0f})")

    # ---- the card's status line
    ev("[...document.querySelectorAll('.vm-topbar-item')].find((x)=>x.title==='Servers').click(); 'ok'")
    time.sleep(1.0)
    ev("[...document.querySelectorAll('.vm-srv-row')].find((r)=>r.textContent.includes('Vice City Nights'))?.click(); 'ok'")
    time.sleep(0.9)
    ev("document.querySelectorAll('.vm-cmt .vm-player-handle')[1].scrollIntoView({ block: 'center' }); 'ok'")
    time.sleep(0.5)
    hid = ev("document.querySelectorAll('.vm-cmt .vm-player-handle')[1].dataset.player")
    ev(f"window.__vicem.players.setPresence({json.dumps(hid)}, 'vice-nights').then(() => 'ok')")
    ev("document.querySelectorAll('.vm-cmt .vm-player-handle')[1].focus(); 'ok'")
    time.sleep(0.6)
    sd = ev("(() => { const d = document.querySelector('.vm-pc-status .vm-presence-dot'); if (!d) return null; const r = d.getBoundingClientRect(); return { l: r.left * %s, t: r.top * %s, w: r.width * %s, h: r.height * %s }; })()" % (ZOOM, ZOOM, ZOOM, ZOOM))  # legacy zoom: layout x zoom, no ratio test (offsetWidth is an integer — useless on a 5px dot)
    pf(sd is not None and whole(sd["w"]), f"the status dot is whole device px ({sd['w'] if sd else 0:.2f})")
    pf(ev("document.querySelector('.vm-pc-status')?.classList.contains('on')"), "the status line reads online")
    p2 = shot("friends-pixels-card.png")
    if sd:
        crop10(p2, "friends-pixels-card-status.png", round(sd["l"]) - 8, round(sd["t"]) - 8, 160, round(sd["h"]) + 16)
        im2 = Image.open(p2).convert("RGB")
        cx, cy = round(sd["l"] + sd["w"] / 2), round(sd["t"] + sd["h"] / 2)
        pf(lum(im2, cx, cy) > 120, f"the status dot is teal-bright at its centre (luminance {lum(im2, cx, cy):.0f})")
        card_r = ev(BOX % ("document.querySelector('.vm-player-card')", ZOOM))
        card_bg = lum(im2, round(card_r["r"]) - 5, cy)  # the card's own surface, at its right padding
        edge = lum(im2, round(sd["l"]) - 2, cy)  # two device px before the dot: the surface, not a halo
        pf(abs(edge - card_bg) < 12, f"no halo: two px before the dot is still the card's surface (luminance {edge:.0f} vs card {card_bg:.0f})")
finally:
    if orig is not None:
        ev("(o => { const v = window.__vicem; v.settings.save(o); v.appearance.applyAppearance(v.settings.load()); v.players.setPresence('vacay_mike', 'kelly-cnr'); v.players.setPresence('noor', 'vice-nights'); })(" + json.dumps(orig) + ")")
    cdp.cmd("Emulation.clearDeviceMetricsOverride")
for line in out:
    print(line)
print(f"{sum(l.startswith('PASS') for l in out)} PASS, {sum(l.startswith('FAIL') for l in out)} FAIL · crops in {OUT}")
