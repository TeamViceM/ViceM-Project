// The Appearance tab: exists, switches theme live, every sizing control
// lands on <html>, the Navigation row swaps shells live, reset restores
// defaults, the tab survives navigation. Restores the player's settings at the end.
(async () => {
  // the LIVE store — window.__vicem (a bare import() would be a second module instance under Vite's ?t= stamps)
  const { applyAppearance } = window.__vicem.appearance;
  const { load: loadSettings, save: saveSettings, DEFAULTS } = window.__vicem.settings;
  const orig = loadSettings();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // works in both shells (top bar items, or the rail's items); Settings in the
  // top bar lives behind the account slot's menu — the click lands 150ms later
  const go = (label) => {
    const direct = [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((b) => b.title === label);
    if (direct) return direct.click();
    document.querySelector('.vm-topbar-account').click();
    setTimeout(() => [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes(label))?.click(), 150);
  };
  go('Settings');
  await sleep(500);
  const html = document.documentElement;
  const tabs = [...document.querySelectorAll('.vm-settings-tab')];
  const out = [`${tabs.length === 6 ? 'PASS' : 'FAIL'} 6 section tabs: ${tabs.map((t) => t.textContent).join(' / ') || 'none'}`];
  try {
    tabs.find((t) => /appearance/i.test(t.textContent)).click();
    await sleep(300);
    const cards = [...document.querySelectorAll('.vm-theme-card')];
    out.push(`${cards.length === 6 ? 'PASS' : 'FAIL'} 6 theme cards (${cards.length})`);
    cards.find((c) => /Noir/.test(c.textContent)).click();
    await sleep(300);
    out.push(`${html.dataset.theme === 'noir' && getComputedStyle(html).getPropertyValue('--bg-0').trim() === '#0a0a0b' && loadSettings().theme === 'noir' ? 'PASS' : 'FAIL'} Noir applied live + persisted`);
    const segClick = (label, option) => {
      const row = [...document.querySelectorAll('.vm-setting-row')].find((r) => r.textContent.startsWith(label));
      [...row.querySelectorAll('.vm-seg button')].find((b) => b.textContent.trim().toLowerCase() === option.toLowerCase()).click();
    };
    segClick('UI scale', '125%'); await sleep(150);
    out.push(`${html.dataset.uiScale === '125' ? 'PASS' : 'FAIL'} UI scale 125 → ${html.dataset.uiScale}`);
    segClick('Text size', '111%'); await sleep(150);
    out.push(`${html.dataset.textScale === '111' ? 'PASS' : 'FAIL'} text 111 → ${html.dataset.textScale}`);
    segClick('Icon size', '+4'); await sleep(150);
    out.push(`${loadSettings().iconBump === 4 ? 'PASS' : 'FAIL'} icon +4 persisted`);
    segClick('Density', 'compact'); await sleep(150);
    out.push(`${html.dataset.density === 'compact' ? 'PASS' : 'FAIL'} density compact`);
    const grainRow = [...document.querySelectorAll('.vm-setting-row')].find((r) => r.textContent.startsWith('Film grain'));
    grainRow.querySelector('.vm-switch').click(); await sleep(150);
    out.push(`${html.dataset.grain === 'off' ? 'PASS' : 'FAIL'} grain off via switch`);
    // the shell swap — live, no reload
    segClick('Navigation', 'Left rail'); await sleep(300);
    out.push(`${html.dataset.nav === 'left' && document.querySelector('.vm-sidebar') && !document.querySelector('.vm-topbar') ? 'PASS' : 'FAIL'} Navigation → Left rail (live)`);
    out.push(`${!![...document.querySelectorAll('.vm-setting-row')].find((r) => r.textContent.startsWith('Compact sidebar')) ? 'PASS' : 'FAIL'} compact switch appears in rail mode`);
    segClick('Navigation', 'Top bar'); await sleep(300);
    out.push(`${html.dataset.nav === 'top' && document.querySelector('.vm-topbar') ? 'PASS' : 'FAIL'} Navigation → Top bar (live)`);
    out.push(`${![...document.querySelectorAll('.vm-setting-row')].find((r) => r.textContent.startsWith('Compact sidebar')) ? 'PASS' : 'FAIL'} compact switch hidden in top mode`);
    [...document.querySelectorAll('button')].find((b) => /Reset appearance/i.test(b.textContent)).click();
    await sleep(300);
    const s = loadSettings();
    out.push(`${s.theme === 'vice' && s.uiScale === 100 && s.textScale === 100 && s.iconBump === DEFAULTS.iconBump && s.density === 'comfortable' && s.grain === true && s.nav === 'top' && html.dataset.theme === 'vice' && !html.dataset.uiScale ? 'PASS' : 'FAIL'} reset → defaults`);
    tabs[0].click(); await sleep(100);
    go('Home'); await sleep(200);
    go('Settings'); await sleep(400);
    out.push(`${document.querySelector('.vm-settings-tab.on')?.textContent === 'Profile' ? 'PASS' : 'FAIL'} section survives navigation (${document.querySelector('.vm-settings-tab.on')?.textContent})`);
  } finally {
    saveSettings(orig);
    applyAppearance(orig);
  }
  return out;
})()
