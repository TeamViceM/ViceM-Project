// On art (cover cards, the carousel) the scrims are the same fixed dark in
// every theme, so the text/labels/glyphs on them must stay light — a light
// theme's ink would sink into the scrim. Run on Home; optionally with the
// real pointer parked on the carousel's View server button (--hover
// ".vm-carousel-ghost") or on a card's join cap (--hover ".vm-cover-play")
// to cover the :hover styles too. Restores the player's settings.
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
  const lum = (c) => {
    const [r, g, b] = (c.match(/[\d.]+/g) || []).map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const col = (sel, prop = 'color') => {
    const el = document.querySelector(sel);
    return el ? getComputedStyle(el)[prop] : null;
  };
  try {
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Home').click();
    await sleep(500);
    const on = '.vm-carousel-slide.on ';
    // min = luminance floor on the scrim (0-255); fixed = must equal the Vice
    // value in EVERY theme (sunset paint, never themed); is = a predicate for
    // the Vice value, held in every theme too (the fixed-dark glass)
    const probes = {
      'carousel title': { read: () => col(on + '.vm-carousel-name'), min: 200 },
      'carousel description': { read: () => col(on + '.vm-carousel-desc'), min: 200 },
      'carousel meta line': { read: () => col(on + '.vm-carousel-meta'), min: 115 },
      'carousel grade label': { read: () => col(on + '.vm-carousel-meta .vm-microlabel'), min: 100 },
      'carousel kicker': { read: () => col(on + '.vm-carousel-label'), min: 100 },
      'View server at rest': { read: () => col('.vm-carousel-ghost'), min: 200 },
      'card name': { read: () => col('.vm-cover-name'), min: 200 },
      'card hover meta': { read: () => col('.vm-cover-meta'), min: 115 },
      'card join cap': { read: () => col('.vm-cover-play'), min: 200 },
      // the events strip's two top corners sit on raw art (no scrim): the
      // time chip's white, the tag's hue, and the glass itself is the same
      // fixed dark in every theme (`is` = the Vice value to hold)
      'event time chip': { read: () => col('.vm-ev-card .vm-ev-when:not(.live)'), min: 200 },
      'event tag': { read: () => col('.vm-ev-card .vm-ev-tag'), min: 100 },
      'event chip glass': { read: () => col('.vm-ev-card .vm-ev-tag', 'backgroundColor'), is: (c) => /rgba\(8, 9, 13, 0\.78\)/.test(c) },
    };
    if (document.querySelector('.vm-carousel-ghost')?.matches(':hover')) {
      probes['View server hovered (text)'] = { read: () => col('.vm-carousel-ghost'), min: 240 };
      probes['View server hovered (border)'] = { read: () => col('.vm-carousel-ghost', 'borderTopColor'), min: 150 };
    } else out.push('SKIP View server hover — run with --hover ".vm-carousel-ghost"');
    const cap = document.querySelector('.vm-cover-play');
    if (cap?.matches(':hover')) {
      out.push(`${getComputedStyle(cap).opacity === '1' ? 'PASS' : 'FAIL'} card cap hovered: visible (opacity ${getComputedStyle(cap).opacity})`);
      out.push(`${getComputedStyle(document.querySelector('.vm-cover-info')).opacity === '1' ? 'PASS' : 'FAIL'} card cap hovered: the card hover layer is on (opacity ${getComputedStyle(document.querySelector('.vm-cover-info')).opacity})`);
      probes['card cap hovered (glyph stroke)'] = { read: () => col('.vm-cover-play .vm-vi-v', 'stroke'), fixed: true };
    } else out.push('SKIP card cap hover — run with --hover ".vm-cover-play"');
    const base = {};
    for (const theme of ['vice', 'noir', 'neon', 'ocean', 'daylight']) {
      applyAppearance({ ...orig, theme });
      await sleep(300);
      for (const [name, p] of Object.entries(probes)) {
        const c = p.read();
        if (!c) {
          out.push(`FAIL ${theme}: ${name} — element not found`);
          continue;
        }
        if (theme === 'vice') {
          base[name] = c;
          const ok = p.fixed ? /vm-play-grad/.test(c) : p.is ? p.is(c) : lum(c) >= p.min;
          out.push(`${ok ? 'PASS' : 'FAIL'} vice: ${name} reads on the scrim (${c})`);
        } else if (p.fixed || p.is || theme === 'daylight') {
          // sunset paint never themes; the light theme keeps the Vice palette on art
          out.push(`${c === base[name] ? 'PASS' : 'FAIL'} ${theme}: ${name} keeps its Vice value (${c})`);
        } else {
          // dark themes keep their own tokens on art — they only have to read
          out.push(`${lum(c) >= p.min - 10 ? 'PASS' : 'FAIL'} ${theme}: ${name} reads on the scrim (${c})`);
        }
      }
    }
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    applyAppearance(orig);
  }
  return out;
})()
