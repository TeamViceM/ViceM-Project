// The badge case's server cards and the marks beside the handle:
// a card per played
// server in the derived order; the front's name, plate and bar; at rest no
// transform; a hover turns the card over and its back reads the stores;
// a brush does not; leaving turns it back; keyboard focus turns it; reduce
// motion swaps; the marks are the long road's; the cap; a click opens the
// server. WRITES the personal stores — the suite's scratch store only.
// Headless 9224 ONLY.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const v = window.__vicem;
  const ph = v.players;
  const P = v.progression;
  const base = v.serveUrl ?? 'http://127.0.0.1:8901';
  const out = [];
  const openProfile = async () => {
    document.querySelector('.vm-topbar-account').click();
    await sleep(200);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes('Profile')).click();
    await sleep(900);
  };
  const cards = () => [...document.querySelectorAll('.vm-profile-badges .vm-sbc')];
  const inner = (c) => c.querySelector('.vm-sbc-inner');
  /** cos of the card's turn: 1 face-on front, -1 face-on back, between while it turns. */
  const cos = (c) => {
    const t = getComputedStyle(inner(c)).transform;
    return t === 'none' ? 1 : new DOMMatrix(t).m11;
  };
  const fill = (c) => {
    const i = c.querySelector('.vm-sbc-front .vm-lvl-bar > i');
    return i.getBoundingClientRect().width / i.parentElement.getBoundingClientRect().width;
  };
  const shown = (c, sel) => getComputedStyle(c.querySelector(sel)).visibility;
  const waitFace = async (c, face, ms = 3000) => {
    for (let i = 0; i < ms / 30 && c.dataset.face !== face; i++) await sleep(30);
    return c.dataset.face === face;
  };
  // a pointer crossing, dispatched — React derives enter/leave from these two
  const enter = (c) => c.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  const leave = (c) => c.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
  const lines = (c) => [...c.querySelectorAll('.vm-sbc-line')].map((l) => l.textContent.trim());
  try {
    await fetch(`${base}/v1/dev/reset`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    ph.reset();
    await sleep(300);
    for (const id of ['rockridge', 'rockridge', 'ocean-drive', 'crosstown', 'rockridge', 'ocean-drive', 'rockridge']) ph.join(id);
    ph.bump('rockridge');
    const now = new Date().toISOString();
    S.setItem('vicem.favorites', JSON.stringify(['rockridge']));
    S.setItem('vicem.comments', JSON.stringify({ rockridge: [{ id: 'c-sbc', text: 'The county at dusk', at: now, up: true }] }));
    const end = (e) => Date.parse(e.endsAt ?? new Date(Date.parse(e.startsAt) + 7200000).toISOString());
    const open = (await v.events.all()).find((e) => e.serverId === 'rockridge' && end(e) > Date.now());
    S.setItem('vicem.rsvps', JSON.stringify(open ? { [open.id]: { at: now } } : {}));
    S.setItem('vicem.attended', JSON.stringify({ 'sbc-attended': { at: now, title: 'Earlier', tag: 'meetup', serverId: 'rockridge' } }));
    await v.store.settled();
    ph.sync();
    await sleep(400);
    await openProfile();
    const p = await P.read();
    const xp = (id) => p.byServer.get(id)?.xp ?? 0;
    const IDS = ['rockridge', 'ocean-drive', 'crosstown'];
    const list = await ph.list();
    const name = (id) => list.find((s) => s.id === id)?.name;
    const ids = cards().map((c) => c.dataset.server);
    out.push(`${ids.join() === IDS.join() ? 'PASS' : 'FAIL'} a card per played server — highest level first, then most played (${ids.join(' · ')})`);
    const fronts = cards().map((c) => c.querySelector('.vm-sbc-front .vm-sbc-name')?.textContent);
    const plates = cards().map((c) => c.querySelector('.vm-sbc-front-level')?.textContent);
    out.push(`${fronts.join('|') === IDS.map(name).join('|') && plates.join('|') === IDS.map((id) => `L${P.serverLevel(xp(id))}`).join('|') ? 'PASS' : 'FAIL'} each front carries the server's name and your level there (${fronts.join(' · ')} · ${plates.join(' ')})`);
    const fills = cards().map((c) => Math.round(fill(c) * 100));
    const wantFills = IDS.map((id) => Math.round(P.serverFraction(xp(id)) * 100));
    out.push(`${fills.join('|') === wantFills.join('|') ? 'PASS' : 'FAIL'} the front's foot is your level bar (${fills.join(' ')} vs ${wantFills.join(' ')} %)`);
    // ---- at rest: no transform, the back hidden
    out.push(`${cards().every((c) => c.dataset.face === 'front' && getComputedStyle(inner(c)).transform === 'none' && shown(c, '.vm-sbc-front') === 'visible' && shown(c, '.vm-sbc-rear') === 'hidden') ? 'PASS' : 'FAIL'} at rest a card carries no transform, and its back is hidden`);
    // ---- a brush does not turn it
    enter(cards()[1]);
    await sleep(60);
    leave(cards()[1]);
    await sleep(500);
    out.push(`${cards()[1].dataset.face === 'front' ? 'PASS' : 'FAIL'} a brush across a card does not turn it`);
    // ---- a hover turns it over, through the edge, and it lands with no transform
    const c = cards()[0];
    enter(c);
    const seen = [];
    for (let i = 0; i < 100 && c.dataset.face !== 'back'; i++) {
      seen.push(cos(c));
      await sleep(25);
    }
    out.push(`${c.dataset.face === 'back' ? 'PASS' : 'FAIL'} a hover turns the card over`);
    out.push(`${seen.some((x) => Math.abs(x) < 0.98) ? 'PASS' : 'FAIL'} the turn passes through the edge — a sample strictly between the faces (${seen.map((x) => x.toFixed(2)).join(' ')})`);
    out.push(`${getComputedStyle(inner(c)).transform === 'none' && shown(c, '.vm-sbc-rear') === 'visible' && shown(c, '.vm-sbc-front') === 'hidden' ? 'PASS' : 'FAIL'} it lands on its back with no transform, the front hidden`);
    // ---- the back is your history there
    const counts = JSON.parse(S.getItem('vicem.sessionCounts') ?? '{}');
    const next = P.serverNext(xp('rockridge'));
    const want = [
      `${next.need} XP to level ${next.level + 1}`,
      `${counts.rockridge} sessions · today`,
      'Favorited · bumped today',
      'Reviewed',
      ...(open ? [`Going to ${open.title}`] : []),
      `${Object.values(JSON.parse(S.getItem('vicem.attended') ?? '{}')).filter((a) => a.serverId === 'rockridge').length} event${Object.values(JSON.parse(S.getItem('vicem.attended') ?? '{}')).filter((a) => a.serverId === 'rockridge').length === 1 ? '' : 's'} attended`,
    ];
    out.push(`${lines(c).join('|') === want.join('|') ? 'PASS' : 'FAIL'} the back is your history there (${lines(c).join(' | ')})`);
    // ---- leaving turns it back, even mid-turn
    leave(c);
    out.push(`${(await waitFace(c, 'front')) && getComputedStyle(inner(c)).transform === 'none' && shown(c, '.vm-sbc-rear') === 'hidden' ? 'PASS' : 'FAIL'} leaving turns it back, and it rests with no transform`);
    enter(c);
    await sleep(260);
    leave(c);
    out.push(`${(await waitFace(c, 'front')) ? 'PASS' : 'FAIL'} leaving mid-turn brings it back`);
    // ---- keyboard focus turns it
    c.focus({ preventScroll: true });
    const kb = await waitFace(c, 'back', 1500);
    out.push(`${c.matches(':focus-visible') ? (kb ? 'PASS' : 'FAIL') : 'SKIP'} keyboard focus turns the card over`);
    c.blur();
    await waitFace(c, 'front');
    // ---- reduce motion: the faces swap, nothing passes through the edge
    document.documentElement.dataset.reduceMotion = '1';
    enter(c);
    await sleep(400);
    out.push(`${c.dataset.face === 'back' && getComputedStyle(inner(c)).transform === 'none' ? 'PASS' : 'FAIL'} reduce motion: the back arrives with no turn`);
    leave(c);
    await sleep(400);
    delete document.documentElement.dataset.reduceMotion;
    out.push(`${c.dataset.face === 'front' ? 'PASS' : 'FAIL'} and leaves the same way`);
    // ---- the marks beside the handle: the long road's, bigger
    const marks = [...document.querySelectorAll('.vm-profile-handle .vm-handle-badges .vm-badge-emblem')];
    const road = p.badges.filter((b) => b.family === 'launcher' && b.level > 0).length;
    const ribbon = document.querySelector('.vm-profile-handle .vm-role-badge');
    out.push(`${marks.length === Math.min(3, road) && marks.every((m) => m.dataset.art !== 'coin' && m.getAttribute('height') === '26') ? 'PASS' : 'FAIL'} the marks beside the handle are the long road's at 26 (${marks.map((m) => `${m.dataset.art}@${m.getAttribute('height')}`).join(' ')})`);
    out.push(`${ribbon && Math.abs(ribbon.getBoundingClientRect().height - 22) <= 1.5 ? 'PASS' : 'FAIL'} the ribbon beside them is 22 high (${ribbon ? ribbon.getBoundingClientRect().height.toFixed(1) : 'none'})`);
    const snug = marks.slice(1).every((m, i) => Math.abs(m.parentElement.getBoundingClientRect().left - marks[i].parentElement.getBoundingClientRect().right - 6) < 1.5);
    out.push(`${snug ? 'PASS' : 'FAIL'} the marks sit next to each other — each box only as wide as its picture (${marks.map((m) => Math.round(m.getBoundingClientRect().width)).join(' ')} px wide)`);
    // ---- the cap: your top twelve, the rest named
    S.setItem('vicem.sessionCounts', JSON.stringify(Object.fromEntries(list.slice(0, 14).map((s) => [s.id, 1]))));
    ph.sync();
    await sleep(500);
    const more = document.querySelector('.vm-sbc-more')?.textContent;
    out.push(`${cards().length === 12 && more === '2 more under Your servers' ? 'PASS' : 'FAIL'} the case shows your top twelve and names the rest (${cards().length} · ${more})`);
    // ---- a click opens the server
    const first = cards()[0].dataset.server;
    cards()[0].click();
    await sleep(900);
    out.push(`${document.querySelector('.vm-detail-name-text')?.textContent === name(first) ? 'PASS' : 'FAIL'} a click opens the server (${document.querySelector('.vm-detail-name-text')?.textContent})`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  }
  return out;
})()
