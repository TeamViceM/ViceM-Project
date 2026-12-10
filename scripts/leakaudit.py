"""leakaudit.py — class audit for blown-out boxes: grid/flex containers whose
content box grew past their own width (scrollWidth > clientWidth) while not
being an intentional scroller or clipper (overflow-x visible). Catches the
implicit-auto-track blowout that puts the server card's gallery over the
community column. Walks Home, Servers (every row selected), News,
Direct Connect, Create and the Settings panel, in a throwaway headless profile:
    VICEM_CDP=http://127.0.0.1:9224 python scripts/leakaudit.py [user]
(`user` = 1920x969 at uiScale 125, a desktop at 125 %; default 1536x775 @ 100%)
Known legit hits: the −12px scrollbar gutters on Settings/News bodies and
the skewed cover ribbons' 2px overhang (pastClip false). To find the culprit
item inside a blown-out grid, pin `width: min-content` on each descendant
and read its width."""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding="utf-8")
from cdp import pick_page, CDP

page = pick_page()
cdp = CDP(page["webSocketDebuggerUrl"])
cdp.cmd("Emulation.clearDeviceMetricsOverride")
if len(sys.argv) > 1 and sys.argv[1] == "user":
    cdp.cmd("Emulation.setDeviceMetricsOverride", width=1920, height=969, deviceScaleFactor=1, mobile=False)
    ZOOM = 1.25
else:
    cdp.cmd("Emulation.setDeviceMetricsOverride", width=1536, height=775, deviceScaleFactor=1, mobile=False)
    ZOOM = 1


def ev(expr):
    r = cdp.cmd("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)
    if "exceptionDetails" in r:
        raise SystemExit(r["exceptionDetails"])
    return r["result"].get("value")


cdp.cmd("Page.navigate", url="http://localhost:1420/")
time.sleep(1.5)
ev("localStorage.setItem('vicem.onboarded','1'); 'ok'")
cdp.cmd("Page.navigate", url="http://localhost:1420/")
time.sleep(1.5)
# the audit needs the default layout; the settings live in the player's store
# file, so the original comes back at the end — an audit that left defaults
# behind would overwrite the player's own layout
ORIG = ev(f"""(async()=>{{const s=(ms)=>new Promise(r=>setTimeout(r,ms)); for(let i=0;i<150&&!(window.__vicem&&document.querySelector('.vm-topbar-item, .vm-nav-item'));i++) await s(100); for(let i=0;i<50&&document.querySelector('.vm-splash');i++) await s(100); const v=window.__vicem; const o=v.settings.load(); v.settings.save({{...v.settings.DEFAULTS, nav:'top', uiScale:{int(ZOOM*100)}}}); v.appearance.applyAppearance(v.settings.load()); await s(500); return JSON.stringify(o)}})()""")
ORIG = json.loads(ORIG) if isinstance(ORIG, str) else None

SCAN = r"""
(() => {
  const bad = [];
  const seen = new Set();
  for (const el of document.querySelectorAll('#root *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'inline' || cs.display === 'contents' || cs.display === 'none') continue;
    if (cs.overflowX !== 'visible') continue;
    if (cs.position === 'fixed') continue;
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    // a blowout only matters if the box pokes out of the nearest clipper
    let p = el.parentElement, clip = null;
    while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o !== 'visible') { clip = p; break; } p = p.parentElement; }
    const r = el.getBoundingClientRect();
    const cr = clip ? clip.getBoundingClientRect() : null;
    const pastClip = cr ? r.right > cr.right + 0.5 : r.right > innerWidth + 0.5;
    const key = (typeof el.className === 'string' ? el.className : el.tagName) + Math.round(r.left) + 'x' + Math.round(r.top);
    if (seen.has(key)) continue;
    seen.add(key);
    bad.push({ tag: el.tagName, cls: typeof el.className === 'string' ? el.className : '', disp: cs.display, cols: cs.gridTemplateColumns, sw: el.scrollWidth, cw: el.clientWidth, right: Math.round(r.right), clipRight: cr ? Math.round(cr.right) : innerWidth, pastClip, where: (el.closest('.vm-page, .vm-home, .vm-detail, .vm-rail, .vm-content')?.className || '').slice(0, 40) });
  }
  return bad;
})()
"""

seen_home = False
for title in ["Home", "Servers", "News", "Direct Connect", "Create", "Home"]:
    if title == "Home" and seen_home:
        # Settings lives behind the account slot's menu in the top bar (the
        # rail keeps a Settings item); either shell lands on the page
        ev("""(async()=>{const s=(ms)=>new Promise(r=>setTimeout(r,ms)); const rail=[...document.querySelectorAll('button')].find((x)=>x.title==='Settings'); if (rail) rail.click(); else { document.querySelector('.vm-topbar-account')?.click(); await s(200); [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b)=>b.textContent.includes('Settings'))?.click(); } return 'ok'})()""")
        time.sleep(0.8)
        res = ev(SCAN)
        print(f"\n## Settings panel: {len(res)} blown-out box(es)")
        for b in res:
            print("  ", json.dumps(b))
        break
    if title == "Home":
        seen_home = True
    ev(f"""[...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x)=>x.title==={json.dumps(title)}).click(); 'ok'""")
    time.sleep(0.8)
    res = ev(SCAN)
    print(f"\n## {title}: {len(res)} blown-out box(es)")
    for b in res:
        print("  ", json.dumps(b))
    if title == "Servers":
        n = ev("document.querySelectorAll('.vm-srv-row').length")
        for i in range(n):
            ev(f"document.querySelectorAll('.vm-srv-row')[{i}].click(); 'ok'")
            time.sleep(0.35)
            res = ev(SCAN)
            if res:
                nm = ev("document.querySelector('.vm-detail-name-text')?.textContent")
                print(f"\n## Servers → [{i}] {nm}: {len(res)} blown-out box(es)")
                for b in res:
                    print("  ", json.dumps(b))

# the player's settings back where the audit found them (and applied)
if ORIG is not None:
    ev(f"""(async()=>{{const v=window.__vicem; v.settings.save({json.dumps(ORIG)}); v.appearance.applyAppearance(v.settings.load()); await v.store.settled(); return 'restored'}})()""")
