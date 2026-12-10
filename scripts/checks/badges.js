// The badge icons: a
// badge is a PICTURE — its art named on the root, its level's ornaments as
// layers, hollow while it is not earned; the three silhouettes; the sizes.
// WRITES the session counts and the attendance — the suite's scratch store
// only, and it runs LAST in the list (its counts stay behind). Headless 9224 ONLY.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const v = window.__vicem;
  const ph = v.players;
  const base = v.serveUrl ?? 'http://127.0.0.1:8901';
  const out = [];
  const openProfile = async () => {
    document.querySelector('.vm-topbar-account').click();
    await sleep(200);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes('Profile')).click();
    await sleep(900);
  };
  const road = () => [...document.querySelectorAll('.vm-badge-row-road .vm-badge-item')];
  const emblem = (name) => road().find((i) => i.querySelector('b')?.textContent.startsWith(name))?.querySelector('.vm-badge-emblem');
  const layers = (el) => (el ? [...new Set([...el.querySelectorAll('[data-layer]')].map((x) => x.dataset.layer))].sort().join() : 'none');
  const ornaments = (el) => layers(el).split(',').filter((x) => x !== 'icon' && x !== 'coin').join();
  const counts = async (map) => {
    S.setItem('vicem.sessionCounts', JSON.stringify(map));
    // the stamp the server page's history block needs — a join writes both
    S.setItem('vicem.played', JSON.stringify({ ...JSON.parse(S.getItem('vicem.played') ?? '{}'), 'kelly-cnr': new Date().toISOString() }));
    ph.sync();
    await sleep(400);
  };
  const many = (n, from) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`badge-${from + i}`, 1]));
  const inBox = (el) => {
    const b = el.getBBox();
    return b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= 48.5 && b.y + b.height <= 48.5;
  };
  try {
    ph.reset();
    await sleep(300);
    await openProfile();
    const caseEmblems = () => [...document.querySelectorAll('.vm-profile-badges .vm-badge-emblem')];
    const ART = { Explorer: 'compass', Devoted: 'bolt', Marathon: 'hourglass', Voice: 'speech', Anniversary: 'candle' };
    // ---- not earned: hollow outlines
    const first = road().map((i) => i.querySelector('.vm-badge-emblem'));
    const muted = getComputedStyle(document.querySelector('.vm-badge-family-name')).color;
    out.push(`${first.length === 5 && first.every((e, i) => e.dataset.art === ART[Object.keys(ART)[i]] && e.dataset.level === '0' && e.classList.contains('locked') && ornaments(e) === '' && [...e.querySelectorAll('path')].every((p) => p.getAttribute('fill') === 'none') && getComputedStyle(e).color === muted) ? 'PASS' : 'FAIL'} the long road, not yet earned: five hollow outlines in the muted ink, each its own picture (${first.map((e) => e.dataset.art).join(' ')})`);
    // ---- level I: filled, bare
    await counts({ 'kelly-cnr': 1, crosstown: 1, 'ocean-drive': 1 });
    const coins = (level) => caseEmblems().filter((e) => e.dataset.art === 'coin' && e.dataset.level === String(level));
    const cardCount = () => document.querySelectorAll('.vm-profile-badges .vm-sbc').length;
    out.push(`${emblem('Explorer')?.dataset.level === '1' && ornaments(emblem('Explorer')) === '' && !emblem('Explorer').classList.contains('locked') && cardCount() === 3 ? 'PASS' : 'FAIL'} level I: the picture filled and bare — Explorer (${ornaments(emblem('Explorer'))}), three server cards (${cardCount()})`);
    // ---- II and IV
    await counts({ ...many(9, 0), 'kelly-cnr': 391 });
    out.push(`${emblem('Explorer')?.dataset.level === '2' && ornaments(emblem('Explorer')) === 'ring' ? 'PASS' : 'FAIL'} level II wears the ring only (Explorer ${emblem('Explorer')?.dataset.level}: ${ornaments(emblem('Explorer'))})`);
    out.push(`${emblem('Devoted')?.dataset.level === '4' && ornaments(emblem('Devoted')) === 'gem,laurels,ring' ? 'PASS' : 'FAIL'} level IV: ring, gem and laurels, no foil (Devoted ${emblem('Devoted')?.dataset.level}: ${ornaments(emblem('Devoted'))})`);
    // ---- III and V
    await counts({ ...many(24, 100), 'kelly-cnr': 976 });
    out.push(`${emblem('Explorer')?.dataset.level === '3' && ornaments(emblem('Explorer')) === 'gem,ring' ? 'PASS' : 'FAIL'} level III: the ring and the gem (Explorer ${emblem('Explorer')?.dataset.level}: ${ornaments(emblem('Explorer'))})`);
    out.push(`${emblem('Devoted')?.dataset.level === '5' && ornaments(emblem('Devoted')) === 'foil,gem,laurels,ring' ? 'PASS' : 'FAIL'} level V: everything, in the sunset foil (Devoted ${emblem('Devoted')?.dataset.level}: ${ornaments(emblem('Devoted'))})`);
    // (a known server is a card in the case now — its coin's ladder is read on the server page's line, below)
    // ---- the sizes, and nothing drawn outside the picture's box
    const handle = [...document.querySelectorAll('.vm-profile-handle .vm-handle-badges .vm-badge-emblem')];
    out.push(`${caseEmblems().length >= 5 && caseEmblems().every((e) => e.getAttribute('width') === '44' && e.getAttribute('height') === '44') && handle.length >= 1 && handle.every((e) => e.getAttribute('height') === '26') ? 'PASS' : 'FAIL'} the case shows 44 px pictures, the marks beside the handle 26 (${caseEmblems()[0]?.getAttribute('width')} / ${handle[0]?.getAttribute('width')})`);
    out.push(`${caseEmblems().every(inBox) ? 'PASS' : 'FAIL'} every picture — ornaments included — stays inside its own box (${caseEmblems().filter((e) => !inBox(e)).map((e) => e.dataset.art).join(' ')})`);
    // ---- an event badge is a medal
    await fetch(`${base}/v1/dev/reset`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const live = (await v.events.all()).find((e) => v.events.state(e, Date.now()) === 'live');
    ph.join(live.serverId);
    await sleep(400);
    const TAG = { race: 'flag', rp: 'mask', meetup: 'pin', tournament: 'trophy', update: 'rocket' };
    const medal = caseEmblems().find((e) => layers(e) === 'medal');
    out.push(`${medal?.dataset.art === TAG[live.tag] && medal?.dataset.level === '1' && medal.querySelectorAll('path').length >= 2 ? 'PASS' : 'FAIL'} an event badge is a medal — the tag's picture on it (${live?.tag} → ${medal?.dataset.art})`);
    // ---- every attendance in the store is a medal — one recorded on an
    // EARLIER load too: the snapshot re-reads with the other stores (the
    // boot's path), so a reload never loses one
    S.setItem('vicem.attended', JSON.stringify({ ...JSON.parse(S.getItem('vicem.attended') ?? '{}'), 'sheet-pin': { at: new Date().toISOString(), title: 'Earlier', tag: 'meetup', serverId: 'ocean-drive' } }));
    ph.sync();
    await sleep(400);
    const kept = Object.keys(JSON.parse(S.getItem('vicem.attended') ?? '{}')).length;
    const medals = caseEmblems().filter((e) => layers(e).split(',').includes('medal')).length;
    out.push(`${kept > 1 && medals === kept ? 'PASS' : 'FAIL'} every attendance in the store is a medal — one recorded on an earlier load too (${medals} of ${kept})`);
    // ---- the server page's level line
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers').click();
    await sleep(900);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => (r.getAttribute('data-flip') ?? '').includes('kelly-cnr')).click();
    await sleep(900);
    const here = document.querySelector('.vm-history-level .vm-badge-emblem');
    out.push(`${here?.getAttribute('width') === '32' && here?.dataset.art === 'coin' && here?.dataset.level === '5' && ornaments(here) === 'gem,laurels,ring' ? 'PASS' : 'FAIL'} the server page's level line carries the coin at 32, dressed to its level (kelly-cnr: ${here?.dataset.level} · ${ornaments(here)})`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  }
  return out;
})()
