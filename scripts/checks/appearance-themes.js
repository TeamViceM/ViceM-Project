// Every theme lands on <html> with the right tokens and passes contrast.
// Restores the player's settings at the end.
(async () => {
  // the LIVE store — window.__vicem (a bare import() would be a second module instance under Vite's ?t= stamps)
  const { applyAppearance } = window.__vicem.appearance;
  const { load: loadSettings, save: saveSettings } = window.__vicem.settings;
  const orig = loadSettings();
  const toHex = (v) => {
    v = v.trim();
    if (v.startsWith('#')) return v.length === 4 ? '#' + [...v.slice(1)].map((c) => c + c).join('') : v;
    const m = v.match(/[\d.]+/g);
    return '#' + m.slice(0, 3).map((x) => Math.round(+x).toString(16).padStart(2, '0')).join('');
  };
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x); return (l1 + 0.05) / (l2 + 0.05); };
  const EXPECT = {
    vice: ['#0b0c10', '#ff3d8a', 'dark'], noir: ['#0a0a0b', '#f5f5f7', 'dark'],
    neon: ['#0b0714', '#ff2fb3', 'dark'], ocean: ['#071015', '#22c8e6', 'dark'],
    daylight: ['#f3f4f7', '#d81b74', 'light'],
  };
  const out = [];
  try {
    for (const [theme, [bg0, accent, scheme]] of Object.entries(EXPECT)) {
      applyAppearance({ ...orig, theme });
      await new Promise((r) => setTimeout(r, 120));
      const cs = getComputedStyle(document.documentElement);
      const g = (n) => cs.getPropertyValue(n).trim();
      out.push(`${g('--bg-0').toLowerCase() === bg0 && toHex(g('--pink')).toLowerCase() === accent && cs.colorScheme === scheme ? 'PASS' : 'FAIL'} ${theme}: bg-0 ${g('--bg-0')} · accent ${g('--pink')} · scheme ${cs.colorScheme}`);
      const bg2 = toHex(g('--bg-2')), on = toHex(g('--on-accent')), accentHex = toHex(g('--pink'));
      const bad = [];
      const need = (name, fg, min) => { const r = ratio(fg, bg2); if (r < min) bad.push(`${name} ${r.toFixed(2)} (<${min})`); };
      need('text-1', toHex(g('--text-1')), 4.5); need('text-2', toHex(g('--text-2')), 4.5); need('text-3', toHex(g('--text-3')), 4);
      need('accent', accentHex, 3); need('teal', toHex(g('--teal')), 3); need('amber', toHex(g('--amber')), 3); need('danger', toHex(g('--danger')), 3);
      const ra = ratio(on, accentHex); if (ra < 3) bad.push(`on-accent ${ra.toFixed(2)} (<3)`);
      for (const rung of ['notorious', 'toxic', 'rough', 'mixed', 'good', 'excellent', 'legendary']) {
        const rr = ratio(toHex(g(`--on-ribbon-${rung}`)), toHex(g(`--grade-${rung}`))); if (rr < 3) bad.push(`ribbon ${rung} ${rr.toFixed(2)}`);
      }
      out.push(`${bad.length ? 'FAIL' : 'PASS'} ${theme} contrast ${bad.join(', ') || 'ok'}`);
    }
  } finally {
    applyAppearance(orig); saveSettings(orig);
  }
  return out;
})()
