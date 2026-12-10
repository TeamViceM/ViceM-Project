#!/usr/bin/env python3
"""servers-lightbox-input.py — the showcase viewer's pointer grammar with
REAL input. Synthetic PointerEvents can't capture a pointer and .click()
carries no click count, so drags, double-clicks and the mid-glide samples
live here, driven by CDP Input.dispatchMouseEvent. Prints the same PASS/FAIL
lines as the JS checks. Restores the settings it touched.

Fixture: Vice City Nights opens on a 1280x720 picture. It is height-bound at
fit (max-height 84vh), so on the 1536x775 viewport it lays out 1157x651 and
at 2x is 2314x1302 — pan limits ±389 / ±263.5, room to pan and exact edges
to land on. The limits are derived from the live layout (the viewer's rule:
(visible size − viewport) / 2, floored at 0), not hardcoded. Leonida Life's
first picture (460x215) fits even at 2x and proves a picture that fits
stays centred.

Timing: the software-rendered headless runs at ~25 fps and Chrome spends
the first frame after a style change starting the transition, so a glide
is sampled at ~100..300ms and asserted as "strictly between its ends",
never as a specific value.

Usage (headless 9224 — it opens the viewer and reads live transforms):
    VICEM_CDP=http://127.0.0.1:9224 python scripts/checks/servers-lightbox-input.py
"""
import json
import os
import sys
import time

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from cdp import pick_page, CDP  # noqa: E402

OPEN_VIEWER = r"""(async (server) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes(server)).click();
  await sleep(800);
  document.querySelector('.vm-gallery-banner').click();
  await sleep(300);
  return document.querySelector('.vm-lightbox-count')?.textContent.trim();
})"""

SETUP = r"""(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  for (let i = 0; i < 60 && document.querySelector('.vm-splash'); i++) await sleep(100); // past App's boot apply
  await sleep(300);
  window.__orig = window.__vicem.settings.load();
  window.__open = """ + OPEN_VIEWER + r""";
  window.__vicem.appearance.applyAppearance({ ...window.__orig, nav: 'top', uiScale: 100 });
  await sleep(400);
  [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers').click();
  await sleep(600);
  return await window.__open('Vice City Nights');
})()"""

# what is on screen (computed = mid-glide values) vs where the state is heading
PROBE = r"""(() => {
  const st = document.querySelector('.vm-lightbox-stage'), im = document.querySelector('.vm-lightbox img');
  if (!st || !im) return null;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const mat = (el) => { const t = getComputedStyle(el).transform; if (!t || t === 'none') return [1, 0, 0, 1, 0, 0]; const d = new DOMMatrixReadOnly(t); return [d.a, d.b, d.c, d.d, d.e, d.f]; };
  const ms = mat(st), mi = mat(im);
  // the stage is never scaled, so its rect is the picture's centre; legacy
  // zoom (Chrome 112) reports it unzoomed — same probe as cdp.py --hover
  const r = st.getBoundingClientRect();
  const k = st.offsetWidth > 0 && Math.abs(r.width / st.offsetWidth - 1) < 0.02 ? z : 1;
  const ri = im.getBoundingClientRect();
  const t = st.style.transform.match(/-?\d+(?:\.\d+)?/g) ?? ['0', '0'];
  return {
    zoom: document.querySelector('.vm-lightbox-zoom').textContent,
    scale: Math.hypot(mi[0], mi[1]),
    angle: (Math.atan2(mi[1], mi[0]) * 180) / Math.PI,
    pan: [ms[4], ms[5]],
    target: [Number(t[0]), Number(t[1])],
    cx: (r.left + r.width / 2) * k,
    cy: (r.top + r.height / 2) * k,
    // the picture's visual box (the img's rect, in visual px)
    box: [ri.left * k, ri.top * k, (ri.left + ri.width) * k, (ri.top + ri.height) * k],
    natural: [im.naturalWidth, im.naturalHeight],
    layout: [im.offsetWidth, im.offsetHeight], // the fit size, in layout px
    inner: [innerWidth, innerHeight],
    dragging: st.classList.contains('dragging'),
    td: getComputedStyle(st).transitionDuration,
    pannable: im.classList.contains('pannable'),
    count: document.querySelector('.vm-lightbox-count').textContent.trim(),
  };
})()"""

RESET = "window.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true })); 'ok'"
ROTATE = "document.querySelector('[aria-label=\"Rotate right\"]').click(); 'ok'"
ZOOM_IN_9 = "for (let i = 0; i < 9; i++) document.querySelector('[aria-label=\"Zoom in\"]').click(); 'ok'"
RESTORE = "window.__vicem.appearance.applyAppearance(window.__orig); 'ok'"

SETTLE = 0.5  # longer than the 220ms glide plus the headless start delay
GIVE_MAX = 80


def ev(cdp, expr):
    r = cdp.cmd("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)
    if "exceptionDetails" in r:
        raise RuntimeError(json.dumps(r["exceptionDetails"])[:400])
    return r["result"].get("value")


def mouse(cdp, type_, x, y, **kw):
    cdp.cmd("Input.dispatchMouseEvent", type=type_, x=x, y=y, **kw)


def click(cdp, x, y, n=1):
    mouse(cdp, "mouseMoved", x, y)
    mouse(cdp, "mousePressed", x=x, y=y, button="left", buttons=1, clickCount=n)
    mouse(cdp, "mouseReleased", x=x, y=y, button="left", buttons=0, clickCount=n)


SLOP_MOVE = 10  # past the 4px slop in one jump: the drag starts HERE, so the
# picture is expected to follow by (dx − SLOP_MOVE, dy), not by (dx, dy)


def drag(cdp, x, y, dx, dy, steps=5):
    """press, one slop-breaking move, (dx, dy) in `steps` jumps, release."""
    mouse(cdp, "mouseMoved", x, y)
    mouse(cdp, "mousePressed", x=x, y=y, button="left", buttons=1, clickCount=1)
    mouse(cdp, "mouseMoved", x=x + SLOP_MOVE, y=y, button="left", buttons=1)
    for i in range(1, steps + 1):
        mouse(cdp, "mouseMoved", x=x + SLOP_MOVE + (dx - SLOP_MOVE) * i / steps, y=y + dy * i / steps, button="left", buttons=1)
        time.sleep(0.02)
    mouse(cdp, "mouseReleased", x=x + dx, y=y + dy, button="left", buttons=0, clickCount=1)


def press_and_drag(cdp, x, y, dx, dy, steps=5):
    """press + slop + moves, NO release — for probing mid-drag."""
    mouse(cdp, "mouseMoved", x, y)
    mouse(cdp, "mousePressed", x=x, y=y, button="left", buttons=1, clickCount=1)
    mouse(cdp, "mouseMoved", x=x + SLOP_MOVE, y=y, button="left", buttons=1)
    for i in range(1, steps + 1):
        mouse(cdp, "mouseMoved", x=x + SLOP_MOVE + (dx - SLOP_MOVE) * i / steps, y=y + dy * i / steps, button="left", buttons=1)
        time.sleep(0.02)


def release(cdp, x, y):
    mouse(cdp, "mouseReleased", x=x, y=y, button="left", buttons=0, clickCount=1)


def wheel(cdp, x, y, dy):
    cdp.cmd("Input.dispatchMouseEvent", type="mouseWheel", x=x, y=y, deltaX=0, deltaY=dy)


def near(a, b, tol=1.0):
    return abs(a - b) <= tol


def glide_samples(cdp, n=3, gap=0.1):
    out = []
    for _ in range(n):
        time.sleep(gap)
        m = ev(cdp, PROBE)
        out.append(m)
    return out


def main():
    out = []
    page = pick_page()
    cdp = CDP(page["webSocketDebuggerUrl"])
    cdp.cmd("Page.navigate", url="http://localhost:1420/")
    cdp.cmd("Emulation.setDeviceMetricsOverride", width=1536, height=775, deviceScaleFactor=1, mobile=False)
    try:
        opened = ev(cdp, SETUP)
        p = ev(cdp, PROBE)
        out.append(f"{'PASS' if opened == '1 / 6' and p['natural'] == [1280, 720] else 'FAIL'} the viewer is open on the 1280x720 picture ({opened}, {p['natural']})")
        (ow, oh), (iw, ih) = p["layout"], p["inner"]

        def lim(z):  # the viewer's rule, from the live layout
            return (max(0.0, (ow * z - iw) / 2), max(0.0, (oh * z - ih) / 2))

        LIM_X, LIM_Y = lim(2)
        out.append(f"{'PASS' if LIM_X > 300 and LIM_Y > 200 else 'FAIL'} the fixture has room to pan at 2x (fit {ow}x{oh} on {iw}x{ih}: limits ±{LIM_X:.1f}, ±{LIM_Y:.1f})")

        # ---- the glide: a click zoom samples strictly between 1 and 2 before it settles
        c0 = (p["cx"], p["cy"])
        px, py = c0[0] + 180, c0[1] - 90  # off-centre, so the pan has to travel too
        click(cdp, px, py)
        ins = glide_samples(cdp)
        gliding = any(1.01 < m["scale"] < 1.95 and m["pan"] != m["target"] for m in ins)
        out.append(f"{'PASS' if gliding else 'FAIL'} a click zoom glides (scales {[round(m['scale'], 2) for m in ins]} at 100..300ms, heading for {ins[-1]['zoom']})")
        out.append(f"{'PASS' if ins[-1]['pannable'] else 'FAIL'} the picture turns pannable the moment the zoom starts")
        time.sleep(SETTLE)
        s = ev(cdp, PROBE)
        qs = ((px - s["cx"]) / s["scale"], (py - s["cy"]) / s["scale"])
        out.append(f"{'PASS' if s['zoom'] == '200%' and near(s['scale'], 2, 0.01) and near(s['pan'][0], s['target'][0], 0.01) else 'FAIL'} it settles at 2x with the pan at its target ({s['zoom']}, scale {s['scale']:.3f})")
        out.append(f"{'PASS' if near(qs[0], 180, 1) and near(qs[1], -90, 1) else 'FAIL'} the point you clicked is still under the cursor (picture offset 180,-90 -> {qs[0]:.1f},{qs[1]:.1f} at 2x)")

        # ---- a second click fits; a double-click does not undo itself
        click(cdp, px, py)
        outs = glide_samples(cdp)
        out.append(f"{'PASS' if any(1.01 < m['scale'] < 1.95 for m in outs) and outs[-1]['zoom'] == '100%' else 'FAIL'} a click while zoomed glides back to fit (scales {[round(m['scale'], 2) for m in outs]} at 100..300ms)")
        time.sleep(SETTLE)
        s = ev(cdp, PROBE)
        out.append(f"{'PASS' if near(s['scale'], 1, 0.01) and s['pan'] == [0, 0] else 'FAIL'} back at fit, centred ({s['zoom']}, pan {s['pan']})")
        click(cdp, px, py, 1)
        time.sleep(0.06)
        click(cdp, px, py, 2)
        time.sleep(SETTLE)
        s = ev(cdp, PROBE)
        out.append(f"{'PASS' if s['zoom'] == '200%' and near(s['scale'], 2, 0.01) else 'FAIL'} a double-click zooms in ONCE and stays ({s['zoom']}, scale {s['scale']:.2f})")

        # ---- a drag follows 1:1, lifts only the stage's glide, and its release is not a click
        before = ev(cdp, PROBE)
        mouse(cdp, "mouseMoved", px, py)
        mouse(cdp, "mousePressed", x=px, y=py, button="left", buttons=1, clickCount=1)
        mouse(cdp, "mouseMoved", x=px + SLOP_MOVE, y=py, button="left", buttons=1)
        time.sleep(0.03)
        d = ev(cdp, PROBE)
        out.append(f"{'PASS' if d['dragging'] and d['td'] == '0s' else 'FAIL'} the drag lifts the stage's glide only ({d['td']}, dragging={d['dragging']})")
        for i in range(1, 6):
            mouse(cdp, "mouseMoved", x=px + SLOP_MOVE + (150 - SLOP_MOVE) * i / 5, y=py + 80 * i / 5, button="left", buttons=1)
            time.sleep(0.02)
        release(cdp, px + 150, py + 80)
        time.sleep(0.05)
        a = ev(cdp, PROBE)
        out.append(f"{'PASS' if a['zoom'] == '200%' and not a['dragging'] and a['td'] == '0.22s' else 'FAIL'} releasing ends the drag without toggling the zoom ({a['zoom']}, glide {a['td']})")
        moved = (a["cx"] - before["cx"], a["cy"] - before["cy"])
        out.append(f"{'PASS' if near(moved[0], 140, 1.5) and near(moved[1], 80, 1.5) else 'FAIL'} the picture followed the pointer 1:1 past the slop (moved {moved[0]:.1f},{moved[1]:.1f} for 140,80)")
        out.append(f"{'PASS' if near(a['pan'][0], a['target'][0], 0.01) and near(a['pan'][1], a['target'][1], 0.01) else 'FAIL'} it stays where it was dropped (screen {a['pan']} = state {a['target']})")

        # ---- pressing mid-glide: the drag picks up from what is on screen, no jump
        ev(cdp, RESET)
        time.sleep(SETTLE)
        click(cdp, px, py)  # zoom glide starts: the pan has 180px to travel
        time.sleep(0.13)
        g = ev(cdp, PROBE)  # mid-glide: screen is between rest and target
        mouse(cdp, "mousePressed", x=px, y=py, button="left", buttons=1, clickCount=1)
        mouse(cdp, "mouseMoved", x=px + 12, y=py, button="left", buttons=1)  # past the slop: freeze + bake
        time.sleep(0.03)
        f = ev(cdp, PROBE)
        between = min(g["pan"][0], g["target"][0]) - 1 <= f["pan"][0] <= max(g["pan"][0], g["target"][0]) + 1
        out.append(f"{'PASS' if f['dragging'] and near(f['pan'][0], f['target'][0], 0.01) and between else 'FAIL'} a drag that starts mid-glide picks up from the screen, not the target (glide was at {g['pan'][0]:.0f} heading to {g['target'][0]:.0f}; frozen at {f['pan'][0]:.0f})")
        time.sleep(SETTLE)  # the zoom layer keeps gliding on its own
        z = ev(cdp, PROBE)
        out.append(f"{'PASS' if near(z['scale'], 2, 0.01) and z['dragging'] and near(z['pan'][0], f['pan'][0], 0.5) else 'FAIL'} the zoom finishes on its own layer while the pan is held (scale {z['scale']:.2f}, pan {f['pan'][0]:.0f} -> {z['pan'][0]:.0f})")
        mouse(cdp, "mouseMoved", x=px + 112, y=py, button="left", buttons=1)
        time.sleep(0.03)
        h = ev(cdp, PROBE)
        out.append(f"{'PASS' if near(h['pan'][0] - f['pan'][0], 100, 0.5) else 'FAIL'} then it tracks the pointer from there (+{h['pan'][0] - f['pan'][0]:.1f} for 100)")
        release(cdp, px + 112, py)
        time.sleep(0.05)
        r = ev(cdp, PROBE)
        out.append(f"{'PASS' if r['zoom'] == '200%' and near(r['pan'][0], h['pan'][0], 0.01) and not r['dragging'] else 'FAIL'} release: no toggle, no glide ({r['zoom']})")

        # ---- a drag at fit is not a click either
        ev(cdp, RESET)
        time.sleep(SETTLE)
        p = ev(cdp, PROBE)
        drag(cdp, p["cx"], p["cy"], 80, 40)
        time.sleep(0.1)
        s = ev(cdp, PROBE)
        out.append(f"{'PASS' if s['zoom'] == '100%' else 'FAIL'} a drag at fit does not zoom ({s['zoom']})")

        # ---- limits: the picture's edge never leaves the viewport
        ev(cdp, RESET)
        time.sleep(SETTLE)
        p = ev(cdp, PROBE)
        mx, my = round(p["cx"]), round(p["cy"])  # mouse coords are integers: the zoom is exact about that pixel
        click(cdp, mx, my)  # 2×, centred to the pixel
        time.sleep(SETTLE)
        s = ev(cdp, PROBE)
        out.append(f"{'PASS' if s['zoom'] == '200%' and near(s['pan'][0], p['cx'] - mx, 0.01) and near(s['pan'][1], p['cy'] - my, 0.01) else 'FAIL'} a click at the centre zooms to 2x, centred to the clicked pixel ({s['zoom']}, pan {[round(v, 3) for v in s['pan']]})")
        press_and_drag(cdp, 200, s["cy"], 1300, 0)  # far past the right limit (512)
        time.sleep(0.05)
        d = ev(cdp, PROBE)
        want = LIM_X + GIVE_MAX  # 35% of 1280 would be 448 — the give is capped at 80
        out.append(f"{'PASS' if near(d['pan'][0], want, 1) and d['dragging'] else 'FAIL'} dragging past the limit rubber-bands to a capped give (pan {d['pan'][0]:.0f} = {LIM_X} + {GIVE_MAX})")
        out.append(f"{'PASS' if near(d['box'][0], 80, 1.5) else 'FAIL'} at most 80px of backdrop shows (picture's left edge at {d['box'][0]:.0f})")
        release(cdp, 1500, s["cy"])
        mid = glide_samples(cdp, 3, 0.08)
        out.append(f"{'PASS' if any(want - 1 > m['pan'][0] > LIM_X + 1 for m in mid) else 'FAIL'} releasing springs back on the glide (pans {[round(m['pan'][0]) for m in mid]})")
        time.sleep(SETTLE)
        a = ev(cdp, PROBE)
        out.append(f"{'PASS' if near(a['pan'][0], LIM_X, 0.01) and near(a['box'][0], 0, 1) else 'FAIL'} and lands with the picture's edge on the viewport edge (pan {a['pan'][0]:.1f}, left edge {a['box'][0]:.1f})")
        out.append(f"{'PASS' if a['zoom'] == '200%' else 'FAIL'} the over-drag did not toggle the zoom ({a['zoom']})")
        # the other side: from the right limit, press near the right edge and pull left
        drag(cdp, 1400, a["cy"], -1100, 0)
        time.sleep(SETTLE)
        b = ev(cdp, PROBE)
        out.append(f"{'PASS' if near(b['pan'][0], -LIM_X, 0.01) and near(b['box'][2], 1536, 1) else 'FAIL'} dragging past the left limit lands on the left viewport edge (pan {b['pan'][0]:.1f}, right edge {b['box'][2]:.0f})")
        # the vertical axis: the picture's centre is now at (256, 387) — press
        # above it so the pull stays inside the viewport, drag down
        drag(cdp, b["cx"], 60, 0, 700)
        time.sleep(SETTLE)
        c = ev(cdp, PROBE)
        out.append(f"{'PASS' if near(c['pan'][1], LIM_Y, 0.01) and near(c['box'][1], 0, 1) and near(c['pan'][0], -LIM_X, 0.01) else 'FAIL'} the vertical limit works the same way (pan {c['pan'][1]:.1f}, top edge {c['box'][1]:.1f}, x kept {c['pan'][0]:.0f})")
        # a drag back toward the centre answers 1:1 at once — no dead zone
        press_and_drag(cdp, c["cx"], c["cy"], 200, 0)
        time.sleep(0.05)
        d2 = ev(cdp, PROBE)
        release(cdp, c["cx"] + 200, c["cy"])
        out.append(f"{'PASS' if near(d2['pan'][0], -LIM_X + 200 - SLOP_MOVE, 2) else 'FAIL'} a drag back toward the centre moves it 1:1 at once (pan {d2['pan'][0]:.0f} for {-LIM_X + 200 - SLOP_MOVE})")

        # ---- zooming out from a panned view pulls it back inside
        ev(cdp, RESET)
        time.sleep(SETTLE)
        p = ev(cdp, PROBE)
        click(cdp, p["cx"], p["cy"])
        time.sleep(SETTLE)
        s = ev(cdp, PROBE)
        drag(cdp, 200, s["cy"], 1300, 0)  # to the limit, 512
        time.sleep(SETTLE)
        s = ev(cdp, PROBE)
        ev(cdp, "document.querySelector('[aria-label=\"Zoom out\"]').click(); 'ok'")  # 160%: the limit shrinks with the picture
        time.sleep(SETTLE)
        t = ev(cdp, PROBE)
        out.append(f"{'PASS' if t['zoom'] == '160%' and near(t['pan'][0], lim(1.6)[0], 0.01) and near(t['box'][0], 0, 1) else 'FAIL'} zooming out re-clamps the pan to the new limit ({t['zoom']}, pan {t['pan'][0]:.0f}, left edge {t['box'][0]:.0f})")

        # ---- wheel: pinned through the whole glide at a zoom with room to pan
        ev(cdp, RESET)
        time.sleep(SETTLE)
        ev(cdp, ZOOM_IN_9)  # 600%, centred: limits ±3072 / ±1772
        time.sleep(SETTLE)
        p = ev(cdp, PROBE)
        c0 = (p["cx"], p["cy"])
        wx, wy = round(c0[0] - 200), round(c0[1] + 100)
        q0 = ((wx - c0[0]) / 6, (wy - c0[1]) / 6)  # the picture point under the cursor, in picture units (at 6×)
        wheel(cdp, wx, wy, 100)  # deltaY > 0 zooms OUT: 600 -> 480%
        samples = glide_samples(cdp, 6, 0.05)
        pinned = all(near((wx - m["cx"]) / m["scale"], q0[0], 0.5) and near((wy - m["cy"]) / m["scale"], q0[1], 0.5) for m in samples)
        saw_glide = any(4.76 < m["scale"] < 4.995 for m in samples)
        out.append(f"{'PASS' if pinned and saw_glide else 'FAIL'} wheel zoom keeps the cursor point pinned through the glide (scales {[round(m['scale'], 3) for m in samples]}, picture offsets {[(round((wx - m['cx']) / m['scale'], 2), round((wy - m['cy']) / m['scale'], 2)) for m in samples[2:]]} for {q0[0]:.2f},{q0[1]:.2f})")
        s = ev(cdp, PROBE)
        out.append(f"{'PASS' if s['zoom'] == '480%' else 'FAIL'} one wheel notch is one step ({s['zoom']})")
        wheel(cdp, wx, wy, 100)  # second step from a panned view
        time.sleep(SETTLE)
        s2 = ev(cdp, PROBE)
        q2 = ((wx - s2["cx"]) / s2["scale"], (wy - s2["cy"]) / s2["scale"])
        out.append(f"{'PASS' if s2['zoom'] == '384%' and near(q2[0], q0[0], 0.5) and near(q2[1], q0[1], 0.5) else 'FAIL'} the second wheel step from a panned view keeps it pinned too ({s2['zoom']}, picture offset {q2[0]:.2f},{q2[1]:.2f} for {q0[0]:.2f},{q0[1]:.2f})")

        # ---- rotate glides
        ev(cdp, RESET)
        time.sleep(SETTLE)
        ev(cdp, ROTATE)
        rot_s = glide_samples(cdp, 3)  # frames are ~50-100ms apart here — any sample strictly between counts
        out.append(f"{'PASS' if any(2 < r['angle'] < 88 for r in rot_s) else 'FAIL'} rotate glides (angles {[round(r['angle'], 1) for r in rot_s]} at 100..300ms)")
        time.sleep(SETTLE)
        s = ev(cdp, PROBE)
        out.append(f"{'PASS' if near(s['angle'], 90, 0.1) else 'FAIL'} and settles at 90 ({s['angle']:.1f})")

        # ---- 125% UI scale (still on the 1280x720 picture): the follow stays
        # 1:1 in VISUAL px, the pan state stays in layout units
        ev(cdp, "window.__vicem.appearance.applyAppearance({ ...window.__orig, nav: 'top', uiScale: 125 }); 'ok'")
        ev(cdp, RESET)
        time.sleep(SETTLE)
        p = ev(cdp, PROBE)
        out.append(f"{'PASS' if near(p['scale'], 1, 0.01) and p['zoom'] == '100%' else 'FAIL'} at 125% the view starts at rest ({p['zoom']})")
        click(cdp, p["cx"] + 100, p["cy"])
        time.sleep(SETTLE)
        s = ev(cdp, PROBE)
        qs = ((p["cx"] + 100 - s["cx"]) / s["scale"], (p["cy"] - s["cy"]) / s["scale"])
        out.append(f"{'PASS' if s['zoom'] == '200%' and near(qs[0], 100, 1) and near(qs[1], 0, 1) else 'FAIL'} a click 100 visual px right of centre zooms to 2x about that point (picture offset {qs[0]:.1f},{qs[1]:.1f})")
        out.append(f"{'PASS' if near(s['target'][0], -80, 1) and near(s['target'][1], 0, 1) else 'FAIL'} the pan state is in layout units (100 / 1.25 = 80: {s['target']})")
        before = (s["cx"], s["cy"])
        drag(cdp, s["cx"], s["cy"], 150, 80)
        time.sleep(0.05)
        t = ev(cdp, PROBE)
        moved = (t["cx"] - before[0], t["cy"] - before[1])
        out.append(f"{'PASS' if near(moved[0], 140, 1.5) and near(moved[1], 80, 1.5) else 'FAIL'} at 125% a drag still follows 1:1 in visual px (moved {moved[0]:.1f},{moved[1]:.1f} for 140,80)")
        out.append(f"{'PASS' if near(t['target'][0] - s['target'][0], 112, 1.5) and near(t['target'][1] - s['target'][1], 64, 1.5) else 'FAIL'} the pan state moved by the drag in layout units (140/1.25 = 112: state {t['target']})")
        out.append(f"{'PASS' if near(t['pan'][0], t['target'][0], 0.01) and near(t['pan'][1], t['target'][1], 0.01) else 'FAIL'} the computed transform reads back in the same units as the state (screen {[round(v, 1) for v in t['pan']]})")
        out.append(f"{'PASS' if t['zoom'] == '200%' else 'FAIL'} and the release did not toggle ({t['zoom']})")

        # ---- a picture that fits stays centred: 460x215 is 920x430 at 2x
        ev(cdp, RESTORE)
        ev(cdp, "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 'ok'")
        time.sleep(0.3)
        opened = ev(cdp, "window.__open('Leonida Life')")
        p = ev(cdp, PROBE)
        out.append(f"{'PASS' if opened == '1 / 7' and p['natural'] == [460, 215] else 'FAIL'} on the 460x215 picture ({opened}, {p['natural']})")
        click(cdp, p["cx"], p["cy"])
        time.sleep(SETTLE)
        s = ev(cdp, PROBE)
        out.append(f"{'PASS' if s['zoom'] == '200%' and s['pan'] == [0, 0] and s['box'][2] - s['box'][0] < iw else 'FAIL'} a click zooms it to 2x but it still fits, so it stays centred ({s['zoom']}, pan {s['pan']}, {s['box'][2] - s['box'][0]:.0f}px wide)")
        press_and_drag(cdp, s["cx"], s["cy"], 300, 200)
        time.sleep(0.05)
        d = ev(cdp, PROBE)
        out.append(f"{'PASS' if near(d['pan'][0], GIVE_MAX, 1) and near(d['pan'][1], 200 * 0.35, 1) else 'FAIL'} dragging it only gives — 35%, capped at 80 (pan {[round(v, 1) for v in d['pan']]})")
        release(cdp, s["cx"] + 300, s["cy"] + 200)
        time.sleep(SETTLE)
        a = ev(cdp, PROBE)
        out.append(f"{'PASS' if a['pan'] == [0, 0] and a['zoom'] == '200%' else 'FAIL'} and it springs back to the centre on release (pan {a['pan']}, {a['zoom']})")
    except Exception as e:  # noqa: BLE001
        out.append(f"FAIL {e}")
    finally:
        try:
            ev(cdp, RESTORE)
        except Exception:  # noqa: BLE001
            pass
    for line in out:
        print(line)
    fails = sum(1 for line in out if line.startswith("FAIL"))
    print(f"\n{len(out) - fails} PASS, {fails} FAIL")


if __name__ == "__main__":
    main()
