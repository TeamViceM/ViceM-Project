"""events-pixels.py — the events strip's pile and paging arrow at a desktop
geometry where corners leak (display DSF 1, app zoom 125: 1920x969, uiScale 125 / textScale
111 / iconBump 4). Headless 9224 ONLY; run it directly:
    VICEM_CDP=http://127.0.0.1:9224 python scripts/checks/events-pixels.py
Prints PASS/FAIL lines like the JS checks, and writes 10x NEAREST crops of the
pile and of the arrow before/after its turn to %TEMP%/vicem-shots/events-pixels-*.png.

What it measures: the pile's faces step and ring in DEVICE px (the step is
9 device px of overlap, the ring 2 — a CSS-px ring at 125% would be 2.5 and
smear), the pile's box lands on whole device px, the count's right edge is
where it was, and the arrow's glyph after the turn is the start glyph
mirrored (the same chevron turned over — not another icon). Pointer maths:
legacy-zoom rects are layout units; visual px = layout x zoom."""
import base64, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.stdout.reconfigure(encoding="utf-8")
from cdp import pick_page, CDP  # noqa: E402
from PIL import Image, ImageChops, ImageOps, ImageStat  # noqa: E402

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
# rects in device px: legacy zoom reports layout units, visual = layout x zoom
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
    orig = ev("(async()=>{const s=(ms)=>new Promise(r=>setTimeout(r,ms)); for(let i=0;i<150&&!(window.__vicem&&document.querySelector('.vm-topbar-item, .vm-nav-item'));i++) await s(100); for(let i=0;i<50&&document.querySelector('.vm-splash');i++) await s(100); const v=window.__vicem; const o=v.settings.load(); v.settings.save({...o, nav:'top', theme:'vice', uiScale:125, textScale:111, iconBump:4}); v.appearance.applyAppearance(v.settings.load()); for(let i=0;i<100&&!document.querySelector('.vm-pile-face');i++) await s(100); await s(500); return o})()")
    ev("document.querySelector('.vm-events').scrollIntoView({ block: 'center' }); 'ok'")
    time.sleep(0.5)

    # ---- the pile on a three-face card (not the live one: its action is Join)
    idx = ev("[...document.querySelectorAll('.vm-ev-card')].findIndex((c) => c.querySelectorAll('.vm-pile-face').length === 3 && c.querySelector('.vm-rsvp-btn'))")
    card = f"document.querySelectorAll('.vm-ev-card')[{idx}]"
    title = ev(card + ".querySelector('.vm-ev-title').textContent")
    count_text = ev(card + ".querySelector('.vm-ev-count').textContent")
    out.append(f"card {idx}: {title} · {count_text}")
    # whole device px: the pile's width and the step between faces
    pile = ev(BOX % (card + ".querySelector('.vm-pile')", ZOOM))
    faces = ev(f"[...{card}.querySelectorAll('.vm-pile-face .vm-avatar')].map((e) => {{ const r = e.getBoundingClientRect(); const k = Math.abs(r.width / e.offsetWidth - 1) < 0.02 ? {ZOOM} : 1; return {{ l: r.left * k, w: r.width * k }}; }})")
    count = ev(BOX % (card + ".querySelector('.vm-ev-count')", ZOOM))
    cardBox = ev(BOX % (card, ZOOM))
    step = faces[1]["l"] - faces[0]["l"]
    out.append(f"pile {pile['w']:.2f} device px wide, faces {faces[0]['w']:.2f}, step {step:.2f}; pile left {pile['l']:.2f}, count right {count['r']:.2f}, card right {cardBox['r']:.2f}")
    whole = lambda v: abs(v - round(v)) < 0.02  # noqa: E731
    pf(whole(faces[0]["w"]) and whole(step) and whole(pile["w"]), "the faces, their step and the pile's width land on whole device px")
    # (absolute x can't be whole here: five cards share the row, so each card's
    # own box is fractional at 125% — the eye reads the step and the ring)
    pf(abs(cardBox["r"] - count["r"] - 11 * ZOOM) < 1.5, f"the count hugs the card's right edge as before ({cardBox['r'] - count['r']:.2f} device px)")
    p1 = shot("events-pixels-strip.png")
    im = Image.open(p1).convert("RGB")
    # the luminance walk along the faces' centre line, at each face's RIGHT
    # edge — where its ring is painted over the next face (the face on top
    # overlaps the next one's left 9 device px). The ring is 2 device px
    # nominal; its box is fractional here (five cards share the row, so no
    # card edge is whole at 125% — the fill snaps, the ring starts at the
    # unsnapped edge), so the claim is what the eye reads: a SOLID dark
    # column along the whole overlap (no blended speck), 1–2 columns wide,
    # never three (a CSS-px ring would be 2.5 and smear)
    cy = round(pile["t"] + pile["h"] / 2)
    rows = []
    for dy in (-6, -3, 0, 3):  # the upper half of the overlap: a face may wear its online dot at the bottom-right corner
        line = []
        for i in range(1, len(faces)):
            x = round(faces[i - 1]["l"] + faces[i - 1]["w"])
            line.append([lum(im, xx, cy + dy) for xx in range(x - 1, x + 4)])
        rows.append(line)
    centre = rows[2]
    out.append(f"luminance across each face boundary on the centre line (x-1..x+3): {[[round(v) for v in r] for r in centre]}")
    dark = lambda v: v < 70  # noqa: E731
    solid = lambda line: all(1 <= sum(dark(v) for v in r) <= 2 and min(r) < 40 and not dark(r[0]) and not dark(r[4]) for r in line)  # noqa: E731
    pf(all(solid(line) for line in rows), "each face wears a solid 1–2 device px ring where it overlaps the next one, along the whole overlap")
    crop10(p1, "events-pixels-pile.png", round(pile["l"]) - 6, round(pile["t"]) - 6, round(pile["w"]) + 24, round(pile["h"]) + 12)

    # ---- the cursor tip: resting on a face names it at the pointer (a real
    # pointer — the tip is pointer-only by design), it follows, and it leaves
    def move(x, y):
        cdp.cmd("Input.dispatchMouseEvent", type="mouseMoved", x=x, y=y)

    def tip_box():
        return ev(BOX % ("document.querySelector('.vm-cursor-tip')", ZOOM))

    face = ev(BOX % (card + ".querySelector('.vm-pile-face:nth-child(2) .vm-avatar')", ZOOM))
    name = ev(card + ".querySelector('.vm-pile-face:nth-child(2)').dataset.tip")
    fx, fy = face["l"] + face["w"] / 2, face["t"] + face["h"] / 2
    move(600, 900)
    time.sleep(0.3)
    move(fx, fy)  # visual px = device px at DSF 1
    time.sleep(0.35)
    tb = tip_box()
    shown = ev("(document.querySelector('.vm-cursor-tip') || {}).textContent || ''")
    pf(tb is not None and shown == name, f"resting on a face names it at the pointer ({shown!r} for {name!r})")
    if tb:
        # the tag sits 12 × 14 CSS px off the pointer → 15 × 17.5 device px at 125
        pf(abs(tb["l"] - (fx + 12 * ZOOM)) < 1.5 and abs(tb["t"] - (fy + 14 * ZOOM)) < 1.5, f"the tip sits just off the pointer in LAYOUT px ({tb['l'] - fx:.1f}, {tb['t'] - fy:.1f} device px for 15, 17.5)")
        pf(tb["l"] >= 0 and tb["t"] >= 0 and tb["r"] <= 1920 and tb["b"] <= 969, "the tip is on screen (clamped into the viewport)")
    p4 = shot("events-pixels-tip.png")
    if tb:
        crop10(p4, "events-pixels-tip-10x.png", round(fx) - 10, round(fy) - 10, round(tb["r"] - fx) + 30, round(tb["b"] - fy) + 16)
    move(fx + 6, fy + 4)  # still on the 25px face: the tag tracks the pointer
    time.sleep(0.12)
    tb2 = tip_box()
    pf(tb2 is not None and tb and abs((tb2["l"] - tb["l"]) - 6) < 1 and abs((tb2["t"] - tb["t"]) - 4) < 1, "the tip follows the pointer")
    time.sleep(0.9)  # past the dwell: the list opens under the trigger; the tip stays
    pf(ev("!!document.querySelector('.vm-who-list')") and tip_box() is not None, "the list opens under the resting pointer and the tip stays up")
    move(max(10, fx - 300), max(10, fy - 200))  # off the face and off the list: the grace, then gone
    time.sleep(0.5)
    pf(tip_box() is None, "leaving the face takes the tip away")
    pf(not ev("!!document.querySelector('.vm-who-list')"), "and leaving the trigger closes the list")

    # ---- the arrow: the start glyph, the end glyph, and the end glyph mirrored.
    # The head is scrolled into view and the scroll given time to settle (a
    # rect read mid-scroll put both crops off the button — and two empty
    # crops mirror to zero), and each crop must actually contain the button
    ev("document.querySelector('.vm-events .vm-section-head').scrollIntoView({ block: 'center' }); 'ok'")
    time.sleep(1.4)
    arrow = "[...document.querySelectorAll('.vm-ev-arrow')][1]"

    def glyph_shot(name):
        a = ev(BOX % (arrow, ZOOM))
        p = shot(name + ".png")
        x, y, w, h = round(a["l"]), round(a["t"]), round(a["w"]), round(a["h"])
        g = Image.open(p).convert("RGB").crop((x, y, x + w, y + h))
        crop10(p, name + "-10x.png", x, y, w, h)
        return a, g

    a0, g0 = glyph_shot("events-pixels-arrow-start")
    s0 = ImageStat.Stat(g0.convert("L"))
    pf(s0.stddev[0] > 4, f"the start crop holds the button (luminance σ {s0.stddev[0]:.1f}, mean {s0.mean[0]:.0f})")
    ev(arrow + ".click(); 'ok'")
    time.sleep(1.8)
    a1, g1 = glyph_shot("events-pixels-arrow-end")
    s1 = ImageStat.Stat(g1.convert("L"))
    pf(s1.stddev[0] > 4, f"the end crop holds the button (luminance σ {s1.stddev[0]:.1f}, mean {s1.mean[0]:.0f})")
    flipped = ev(arrow + ".classList.contains('back')")
    pf(flipped, "at the end the same button carries the back state")
    pf(abs(a0["l"] - a1["l"]) < 0.02 and abs(a0["w"] - a1["w"]) < 0.02, f"the box did not move or resize across the turn ({a0['l']:.2f} → {a1['l']:.2f}, {a0['w']:.2f} → {a1['w']:.2f})")
    # the glyph's stroke centre (luminance-weighted x of the bright pixels)
    # must not move across the turn — the chevrons in Icon sit one unit off
    # centre toward where they point, so a mirror about the BOX would slide it
    # 2 CSS px; the turn is about the glyph's own centre. Then the same ink:
    # as many bright pixels, as wide a stroke box, and the start mirrored
    # (about the glyph's centre) matches the end
    def ink(g):
        px = g.load()
        w, h = g.size
        n = 0
        xs = []
        for y in range(h):
            for x in range(w):
                r, gg, b = px[x, y][:3]
                v = 0.2126 * r + 0.7152 * gg + 0.0722 * b
                if v > 100:
                    n += 1
                    xs.append(x)
        # the stroke box's centre (a chevron's mass is not symmetric: its tip
        # join is heavier than its two caps, so a luminance centroid would
        # read the two glyphs as apart even when their boxes coincide)
        return {"cx": (min(xs) + max(xs)) / 2, "n": n, "w": max(xs) - min(xs) + 1, "x0": min(xs)}
    k0, k1 = ink(g0), ink(g1)
    pf(abs(k0["cx"] - k1["cx"]) < 0.5, f"the glyph turns about its own centre — no sideways slide (stroke box centre {k0['cx']:.1f} → {k1['cx']:.1f} of {g0.size[0]})")
    centre = (g0.size[0] - 1) / 2
    pf(abs(k0["cx"] - centre) <= 1.5, f"and that centre is the button's (glyph box centre {k0['cx']:.1f}, button centre {centre:.1f})")
    # ±3: the page's scroll phase shifts one glyph's raster by a pixel or two
    pf(abs(k0["n"] - k1["n"]) <= 3 and abs(k0["w"] - k1["w"]) <= 1, f"the same ink — both glyphs crisp, the same weight: {k0['n']} → {k1['n']} bright px, stroke box {k0['w']} → {k1['w']} wide")
    diff = [abs(a - b) for pa, pb in zip(ImageOps.mirror(g0).getdata(), g1.getdata()) for a, b in zip(pa, pb)]
    mean = sum(diff) / len(diff)
    out.append(f"mean |mirror(start) − end| over the button: {mean:.2f}")
    pf(mean < 2.5, "the end glyph is the start glyph mirrored in place — one chevron turned over, not another icon")
    # the way back lands at the start and turns forward again
    ev(arrow + ".click(); 'ok'")
    time.sleep(1.6)
    pf(ev(f"!{arrow}.classList.contains('back') && document.querySelector('.vm-events-row').scrollLeft <= 1"), "the way back returns to the start and the glyph turns forward again")
finally:
    if orig is not None:
        ev("(o => { const v = window.__vicem; v.settings.save(o); v.appearance.applyAppearance(v.settings.load()); })(" + json.dumps(orig) + ")")
    ev("window.__vicem.events.offset(0).then(() => 'ok')")
    cdp.cmd("Emulation.clearDeviceMetricsOverride")
for line in out:
    print(line)
print(f"{sum(l.startswith('PASS') for l in out)} PASS, {sum(l.startswith('FAIL') for l in out)} FAIL · crops in {OUT}")
