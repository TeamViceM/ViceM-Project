// The top bar: brand corner on the left, the nav row beside it, active
// seam, navigation, account chip, sticky offsets, content clears the bar,
// no duplicate version meta, and the flip back to the rail. Restores the
// user's settings at the end.
(async () => {
  // the LIVE store — window.__vicem (a bare import() would be a second module instance under Vite's ?t= stamps)
  const { applyAppearance } = window.__vicem.appearance;
  const { load: loadSettings, save: saveSettings } = window.__vicem.settings;
  const orig = loadSettings();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const item = (label) => [...document.querySelectorAll('.vm-topbar-item')].find((x) => x.title === label);
  const cs = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
  const out = [];
  try {
    applyAppearance({ ...orig, nav: 'top' });
    // wait for the shell to mount (a previous run may have left another page/shell mid-swap)
    for (let i = 0; i < 15 && !document.querySelector('.vm-topbar-brand img'); i++) await sleep(100);
    const html = document.documentElement;
    const barH = parseFloat(getComputedStyle(html).getPropertyValue('--bar-h'));
    const stick = barH + 20;
    out.push(`${document.querySelector('.vm-topbar') && !document.querySelector('.vm-sidebar') ? 'PASS' : 'FAIL'} top bar mounted, no sidebar`);
    out.push(`${barH === 56 ? 'PASS' : 'FAIL'} bar height ${barH}`);
    const brand = document.querySelector('.vm-topbar-brand');
    const img = brand.querySelector('img');
    const br = brand.getBoundingClientRect();
    out.push(`${br.left < 16 ? 'PASS' : 'FAIL'} brand corner on the far left (x ${Math.round(br.left)})`);
    out.push(`${img.naturalWidth > 0 && /logo-\d+\.png/.test(img.currentSrc) && Math.round(img.getBoundingClientRect().width) === 32 ? 'PASS' : 'FAIL'} brand mark loaded (${img.currentSrc.split('/').pop()}, ${Math.round(img.getBoundingClientRect().width)}px)`);
    out.push(`${brand.querySelector('.vm-topbar-title')?.textContent === 'ViceM Project' ? 'PASS' : 'FAIL'} window title "${brand.querySelector('.vm-topbar-title')?.textContent}"`);
    const items = [...document.querySelectorAll('.vm-topbar-item')];
    const xs = items.map((b) => b.getBoundingClientRect().left);
    out.push(`${items.length === 5 && xs.every((x, i) => i === 0 || x > xs[i - 1]) && xs[0] > br.right ? 'PASS' : 'FAIL'} nav row: 5 items left-to-right beside the brand (${items.map((b) => b.title).join(' · ')})`);
    out.push(`${item('Home').classList.contains('active') && getComputedStyle(item('Home'), '::after').opacity === '1' ? 'PASS' : 'FAIL'} Home active with seam`);
    out.push(`${cs('.vm-content', 'paddingTop') === `${stick}px` ? 'PASS' : 'FAIL'} content padding-top ${cs('.vm-content', 'paddingTop')} (bar ${barH} + 20)`);
    // Home's first section renders once its mock data lands
    for (let i = 0; i < 50 && !document.querySelector('.vm-status'); i++) await sleep(100);
    out.push(`${document.querySelector('.vm-status').getBoundingClientRect().top >= barH ? 'PASS' : 'FAIL'} first section clears the bar (top ${Math.round(document.querySelector('.vm-status').getBoundingClientRect().top)})`);
    // sticky offsets are measured from the content box, so the pin itself is
    // 0 and the padding stands for the bar: scrolled, the rail sits bar + 20
    out.push(`${cs('.vm-home-rail', 'top') === '0px' ? 'PASS' : 'FAIL'} home rail pin offset ${cs('.vm-home-rail', 'top')} (the content padding carries the bar)`);
    const content = document.querySelector('.vm-content');
    content.scrollTop = 600;
    await sleep(200);
    const railTop = Math.round(document.querySelector('.vm-home-rail').getBoundingClientRect().top);
    content.scrollTop = 0;
    await sleep(100);
    out.push(`${railTop === stick ? 'PASS' : 'FAIL'} scrolled, the rail pins at ${railTop} (bar ${barH} + 20)`);
    out.push(`${!document.querySelector('.vm-topbar-meta') ? 'PASS' : 'FAIL'} no version meta in the bar (footer has it)`);
    item('Servers').click(); await sleep(400);
    out.push(`${document.querySelector('h1')?.textContent === 'Servers' && cs('.vm-detail-col', 'top') === '0px' ? 'PASS' : 'FAIL'} Servers navigates, detail pin offset ${cs('.vm-detail-col', 'top')}`);
    // Favorites is a tab of Servers, not a nav destination: Servers stays lit on every tab
    const favTab = [...document.querySelectorAll('.vm-tab')].find((t) => t.textContent.trim().toLowerCase() === 'favorites');
    favTab.click(); await sleep(300);
    out.push(`${document.querySelector('.vm-tab.on')?.textContent.trim().toLowerCase() === 'favorites' && item('Servers').classList.contains('active') && !item('Favorites') ? 'PASS' : 'FAIL'} Favorites is a tab, not a nav item — Servers stays active on it`);
    item('Servers').click(); await sleep(300);
    out.push(`${document.querySelector('.vm-tab.on')?.textContent.trim().toLowerCase() === 'favorites' ? 'PASS' : 'FAIL'} clicking Servers keeps the tab you were on`);
    // Settings lives in the account menu now (the slot is your tile)
    document.querySelector('.vm-topbar-account').click(); await sleep(200);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes('Settings')).click(); await sleep(300);
    out.push(`${document.querySelector('h1')?.textContent === 'Settings' ? 'PASS' : 'FAIL'} the account menu opens Settings`);
    out.push(`${brand.tagName === 'DIV' && getComputedStyle(brand).cursor !== 'pointer' && getComputedStyle(document.querySelector('.vm-topbar'), '::after').content === 'none' ? 'PASS' : 'FAIL'} brand corner is static: no button, no underglow`);
    item('Home').click(); await sleep(300);
    applyAppearance({ ...orig, nav: 'left' }); await sleep(300);
    out.push(`${document.querySelector('.vm-sidebar') && !document.querySelector('.vm-topbar') && cs('.vm-content', 'paddingTop') === '20px' ? 'PASS' : 'FAIL'} left rail back, padding 20`);
    out.push(`${!document.querySelector('.vm-side-meta') ? 'PASS' : 'FAIL'} no version meta in the rail (footer has it)`);
    applyAppearance({ ...orig, nav: 'top' }); await sleep(300);
  } finally {
    applyAppearance(orig); saveSettings(orig);
  }
  return out;
})()
