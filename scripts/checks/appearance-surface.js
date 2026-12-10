// Pointer feedback on themed surfaces: the hover wash and the hover hairline
// are tokens (--hover / --line-hover) — a faint light wash on dark themes, a
// faint shade on light ones (a white wash on Daylight's paper is invisible).
// Run on Servers with the real pointer on an unselected row (--hover
// ".vm-srv-list .vm-srv-row:nth-child(3)") to read the wash live. Restores settings.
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
  const tok = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  try {
    for (const theme of ['vice', 'noir', 'neon', 'ocean', 'daylight']) {
      applyAppearance({ ...orig, theme });
      await sleep(300);
      const light = theme === 'daylight'; // light theme → shade; dark themes → wash
      const wash = tok('--hover');
      const line = tok('--line-hover');
      const shaded = (v) => /^rgba\(0, 0, 0,/.test(v);
      const washed = (v) => /^rgba\(255, 255, 255,/.test(v);
      out.push(`${(light ? shaded : washed)(wash) && (light ? shaded : washed)(line) ? 'PASS' : 'FAIL'} ${theme}: --hover ${wash} · --line-hover ${line}`);
      const row = document.querySelector('.vm-srv-row:not(.sel):hover');
      if (row) {
        const bg = getComputedStyle(row).backgroundColor;
        out.push(`${bg !== 'rgba(0, 0, 0, 0)' && (light ? shaded(bg) : washed(bg)) ? 'PASS' : 'FAIL'} ${theme}: hovered row shows ${bg}`);
      } else out.push(`SKIP ${theme}: hover an unselected row for the live wash line`);
    }
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    applyAppearance(orig);
  }
  return out;
})()
