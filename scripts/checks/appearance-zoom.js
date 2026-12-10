// At 125% the pointer-driven overlays must land where the pointer is (in
// VISUAL px). Legacy Chrome reports rects unzoomed; modern Chromium zoomed —
// the code must be right on both. Restores settings at the end.
(async () => {
  // the LIVE store — window.__vicem (a bare import() would be a second module instance under Vite's ?t= stamps)
  const { applyAppearance } = window.__vicem.appearance;
  const { load: loadSettings, save: saveSettings } = window.__vicem.settings;
  const smooth = await import('/src/data/smooth.ts');
  const orig = loadSettings();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // both shells: top bar items or the rail's items
  [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((b) => b.title === 'Servers').click();
  await sleep(600);
  const row = [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Keys Racing'));
  const out = [];
  try {
    applyAppearance({ ...orig, uiScale: 125 });
    await sleep(250);
    row.scrollIntoView({ block: 'center' });
    await sleep(100);
    const k = smooth.zoomRatio(row); // 1 on legacy Chromium, 1.25 on standardized zoom
    // a %-wide track (the list is 47% of a fractional body at 1.25) makes the
    // ratio 0.999x, never exactly 1 — read it with a tolerance
    const legacy = Math.abs(k - 1) < 0.01;
    const z = legacy ? 1.25 : 1; // legacy rects are layout units (×1.25 = visual)
    out.push(`${getComputedStyle(document.documentElement).zoom === '1.25' ? 'PASS' : 'FAIL'} html zoom = ${getComputedStyle(document.documentElement).zoom}`);
    out.push(`${legacy || Math.abs(k - 1.25) < 0.01 ? 'PASS' : 'FAIL'} rect/offset ratio = ${k}`);
    // request a VISUAL point on the row
    const rb = row.getBoundingClientRect();
    const vx = rb.left * z + 220;
    const vy = rb.top * z + 10;
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: vx, clientY: vy }));
    await sleep(250);
    const menu = document.querySelector('.vm-menu');
    const mb = menu.getBoundingClientRect();
    // menu sits inside the zoomed <html>: its VISUAL left must equal the asked visual x
    const mbVisualLeft = mb.left * z;
    out.push(`${Math.abs(mbVisualLeft - vx) < 2 ? 'PASS' : 'FAIL'} menu at visual x ${Math.round(mbVisualLeft)} (asked ${Math.round(vx)})`);
    [...menu.querySelectorAll('.vm-menu-item')].find((b) => /info/i.test(b.textContent)).click();
    await sleep(300);
    const hc = document.querySelector('.vm-hovercard');
    const hb = hc.getBoundingClientRect();
    const hcVisualLeft = hb.left * z;
    // (x + 18) / k in layout units renders as x + 18 VISUAL px — the cursor
    // gap stays constant on screen instead of growing with the zoom
    out.push(`${hc && Math.abs(hcVisualLeft - (vx + 18)) < 2 ? 'PASS' : 'FAIL'} hover card at visual x ${hc ? Math.round(hcVisualLeft) : 'none'} (asked ${Math.round(vx + 18)})`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    // FLIP: re-sort by bumps under zoom must not throw and must settle in place
    const sel = document.querySelector('.vm-servers-toolbar select.vm-select');
    sel.value = 'bumps';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(500);
    const r2 = row.getBoundingClientRect();
    out.push(`${Number.isFinite(r2.top) && r2.width > 0 ? 'PASS' : 'FAIL'} FLIP under zoom settled (row width ${Math.round(r2.width)}, top ${Math.round(r2.top)})`);
  } finally {
    applyAppearance(orig); saveSettings(orig);
  }
  return out;
})()
