// Compact density on the server list: the quick-join strip is unveiled by the
// selected row's LEFT padding (10 → 50, 360ms) — compact tightens the row
// without touching that, so the push and the strip still line up with the
// avatar. With a real pointer on the strip (--hover), it must also fill the
// row's full height in both densities. Restores the player's settings.
(async () => {
  // wait for the app (a fresh --goto is still mounting), then take the LIVE
  // store — window.__vicem (a bare import() would be a second module instance
  // under Vite's ?t= stamps)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const { applyAppearance } = window.__vicem.appearance;
  const { load: loadSettings } = window.__vicem.settings;
  const orig = loadSettings();
  const out = [];
  const cs = (el, prop) => getComputedStyle(el)[prop];
  try {
    for (const density of ['comfortable', 'compact']) {
      applyAppearance({ ...orig, nav: 'top', density });
      await sleep(500);
      [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers').click();
      await sleep(500);
      const row = document.querySelector('.vm-srv-row');
      row.click();
      await sleep(600);
      const sel = document.querySelector('.vm-srv-row.sel');
      const strip = sel.querySelector('.vm-row-join.on');
      const info = sel.querySelector('.vm-srv-info');
      const padTop = density === 'compact' ? '7px' : '11px';
      out.push(
        `${cs(sel, 'paddingLeft') === '50px' && cs(sel, 'paddingTop') === padTop ? 'PASS' : 'FAIL'} ${density}: selected row pushed to ${cs(sel, 'paddingLeft')} at ${cs(sel, 'paddingTop')} block padding`,
      );
      const sr = strip.getBoundingClientRect();
      const ir = info.getBoundingClientRect();
      out.push(`${sr.right <= ir.left + 0.5 ? 'PASS' : 'FAIL'} ${density}: strip ends at ${Math.round(sr.right)}, content starts at ${Math.round(ir.left)} — no overlap`);
      const so = cs(strip, 'opacity');
      out.push(`${so === '1' && cs(strip, 'pointerEvents') === 'auto' ? 'PASS' : 'FAIL'} ${density}: strip unveiled (opacity ${so})`);
      if (strip.matches(':hover')) {
        // the row's rect includes its 1px bottom border, the strip covers the
        // padding box — a 1px total difference is the fill, not a gap
        const rr = sel.getBoundingClientRect();
        const gap = sr.top - rr.top + (rr.bottom - sr.bottom);
        out.push(
          `${gap <= 1.5 && Math.round(sr.width) === 50 ? 'PASS' : 'FAIL'} ${density}: hovered strip fills the row (${Math.round(sr.width)}x${Math.round(sr.height)}, row ${Math.round(rr.height)})`,
        );
      } else {
        out.push(`SKIP ${density}: hover strip for the fill-mode line`);
      }
    }
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    applyAppearance(orig);
  }
  return out;
})()
