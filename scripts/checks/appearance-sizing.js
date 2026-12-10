// Text size, icon size, density, life layer — each setting lands on <html>
// and changes what it claims to. Restores settings at the end.
(async () => {
  // the LIVE store — window.__vicem (a bare import() would be a second module instance under Vite's ?t= stamps)
  const { applyAppearance } = window.__vicem.appearance;
  const { load: loadSettings, save: saveSettings } = window.__vicem.settings;
  const orig = loadSettings();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // both shells: top bar items or the rail's items
  [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((b) => b.title === 'Servers').click();
  await sleep(600);
  const html = document.documentElement;
  const row = () => [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Keys Racing'));
  const out = [];
  try {
    const body100 = parseFloat(getComputedStyle(document.body).fontSize);
    const micro100 = parseFloat(getComputedStyle(row().querySelector('.vm-microlabel')).fontSize);
    const sub100 = parseFloat(getComputedStyle(row().querySelector('.vm-srv-sub')).fontSize);
    applyAppearance({ ...orig, textScale: 111 });
    await sleep(150);
    const body111 = parseFloat(getComputedStyle(document.body).fontSize);
    const sub = parseFloat(getComputedStyle(row().querySelector('.vm-srv-sub')).fontSize);
    const micro = parseFloat(getComputedStyle(row().querySelector('.vm-microlabel')).fontSize);
    out.push(`${html.dataset.textScale === '111' ? 'PASS' : 'FAIL'} text-scale attr ${html.dataset.textScale}`);
    out.push(`${body111 > body100 + 1.4 && body111 < 15.1 ? 'PASS' : 'FAIL'} body ${body100}px → ${body111}px`);
    out.push(`${sub > sub100 + 1 && micro === micro100 ? 'PASS' : 'FAIL'} sub ${sub100}px → ${sub.toFixed(2)}px scaled, microlabel ${micro}px fixed`);
    // icons
    const icon = () => document.querySelector('.vm-srv-row .vm-star svg');
    const base = icon().getBoundingClientRect().width;
    applyAppearance({ ...orig, iconBump: 4 });
    await sleep(150);
    const big = icon().getBoundingClientRect().width;
    out.push(`${big > base ? 'PASS' : 'FAIL'} icon ${base}px → ${big}px with +4`);
    // density
    applyAppearance({ ...orig }); await sleep(150);
    const comfy = row().getBoundingClientRect().height;
    applyAppearance({ ...orig, density: 'compact' }); await sleep(150);
    const compact = row().getBoundingClientRect().height;
    out.push(`${html.dataset.density === 'compact' && compact < comfy - 4 ? 'PASS' : 'FAIL'} row ${comfy.toFixed(1)}px → ${compact.toFixed(1)}px compact`);
    // life layer
    const app = document.querySelector('.vm-app');
    applyAppearance({ ...orig, grain: false, ambient: false }); await sleep(150);
    const g = getComputedStyle(app, '::after').display, a = getComputedStyle(app, '::before').display;
    out.push(`${g === 'none' && a === 'none' ? 'PASS' : 'FAIL'} grain ${g}, ambient ${a} (off)`);
    applyAppearance({ ...orig }); await sleep(150);
    out.push(`${getComputedStyle(app, '::after').display !== 'none' ? 'PASS' : 'FAIL'} grain back on`);
  } finally {
    applyAppearance(orig); saveSettings(orig);
  }
  return out;
})()
