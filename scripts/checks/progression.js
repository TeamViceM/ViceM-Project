// XP + badges: the math
// through the handle, then the live derivation over the stores — a join, a
// bump, a real session's minutes, attendance on a join during a live event —
// and the surfaces: the tile's chip, the card's chip and level-there line,
// the profile head's words and bar, the badge case, the history block, the
// level-up toast. RESETS the personal stores — the suite's scratch store
// only. Headless 9224 ONLY.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const v = window.__vicem;
  const ph = v.players;
  const P = v.progression;
  const base = v.serveUrl ?? 'http://127.0.0.1:8901';
  const out = [];
  const nav = async (title) => {
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === title).click();
    await sleep(800);
  };
  try {
    // ---- the math
    out.push(`${P.xpForLevel(2) === 100 && P.xpForLevel(5) === 1000 && P.xpForLevel(10) === 4500 && P.levelFor(99) === 1 && P.levelFor(100) === 2 ? 'PASS' : 'FAIL'} the floors are quadratic (100 → 2, 1,000 → 5, 4,500 → 10)`);
    out.push(`${P.serverLevel(39) === 1 && P.serverLevel(40) === 2 && P.serverLevel(600) === 5 && P.serverLevel(99999) === 5 ? 'PASS' : 'FAIL'} a server level caps at 5 (40 → 2, 600 → 5)`);
    const attended = { 'e-1': { at: new Date().toISOString(), title: 'Cruise', tag: 'meetup', serverId: 'a' } };
    const me = { reviews: [], memberSince: new Date().toISOString() };
    const facts = P.factsOf(me, { a: 4, b: 1 }, { a: 'x' }, ['e-1'], attended, 100);
    const badges = P.deriveBadges(facts, []);
    const xp = P.accountXp(facts, badges);
    // 5 joins 50 + 100 real minutes 20 + a bump 3 + an RSVP 5 + attendance 25 = 103; badges: a (68 XP → level 2) pays 60, b (10 → 1) 20, the event's 20
    out.push(`${xp === 203 && P.serverXp('a', facts) === 68 && badges.find((b) => b.id === 'server:a')?.level === 2 && badges.find((b) => b.id === 'event:e-1')?.name === 'Cruise' ? 'PASS' : 'FAIL'} the action table over hand-built facts (${xp} XP; a = ${P.serverXp('a', facts)} → level ${badges.find((b) => b.id === 'server:a')?.level})`);
    const noTime = P.accountXp(P.factsOf(me, { a: 4, b: 1 }, { a: 'x' }, ['e-1'], attended, 0), badges);
    out.push(`${xp - noTime === 20 ? 'PASS' : 'FAIL'} real minutes count, and nothing else stands in for them (${noTime} → ${xp})`);
    const road = badges.filter((b) => b.family === 'launcher');
    out.push(`${road.length === 5 && road.every((b) => b.level === 0) && road.find((b) => b.name === 'Explorer')?.next === '1 server to level I' ? 'PASS' : 'FAIL'} the long road derives its five with their next tier in words (${road.find((b) => b.name === 'Explorer')?.next})`);

    // ---- the live derivation, from an empty record — the brain's one live
    // event first, so the early lines use a server without one
    await fetch(`${base}/v1/dev/reset`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const live = (await v.events.all()).find((e) => v.events.state(e, Date.now()) === 'live');
    const quiet = live.serverId === 'ocean-drive' ? 'kelly-cnr' : 'ocean-drive';
    ph.reset();
    await sleep(250);
    let p = await P.read();
    const realXp = p.xp;
    out.push(`${realXp === Math.floor(((await v.runtime.status()).sessions.filter((s) => !s.fake).reduce((a, s) => a + (s.elapsedMs ?? 0), 0) / 60000) * P.XP_PER_MINUTE) && p.badges.filter((b) => b.family === 'server').length === 0 ? 'PASS' : 'FAIL'} an empty record is the real sessions' minutes alone (${realXp} XP)`);
    ph.join(quiet);
    await sleep(150);
    p = await P.read();
    out.push(`${p.byServer.get(quiet)?.xp === 10 && p.xp === realXp + 30 && p.badges.find((b) => b.id === `server:${quiet}`)?.level === 1 ? 'PASS' : 'FAIL'} a first join: 10 on the server, 10 + its badge's 20 on the account (${p.byServer.get(quiet)?.xp} / ${p.xp - realXp})`);
    ph.bump(quiet);
    await sleep(150);
    p = await P.read();
    out.push(`${p.byServer.get(quiet)?.xp === 13 && p.xp === realXp + 33 ? 'PASS' : 'FAIL'} a bump: 3 on both (${p.byServer.get(quiet)?.xp} / ${p.xp - realXp})`);

    // ---- attendance: a join during the live event
    const before = JSON.parse(S.getItem('vicem.attended') ?? '{}');
    ph.join(live.serverId);
    await sleep(200);
    const after = JSON.parse(S.getItem('vicem.attended') ?? '{}');
    p = await P.read();
    out.push(`${live && !before[live.id] && after[live.id]?.title === live.title && p.badges.find((b) => b.id === `event:${live.id}`)?.at === after[live.id].at ? 'PASS' : 'FAIL'} a join during a live event is recorded as attendance and derives its badge (${live?.title})`);
    out.push(`${p.byServer.get(live.serverId)?.xp === 35 && p.xp === realXp + 33 + 75 ? 'PASS' : 'FAIL'} the attendance is 25 on the server, and 25 + the join + two badge levels (40) on the account (${p.byServer.get(live.serverId)?.xp} / ${p.xp - realXp})`);

    // ---- the surfaces
    const tile = document.querySelector('.vm-topbar-account .vm-avatar-ring');
    out.push(`${tile?.getAttribute('aria-label') === `Level ${p.floor.level}` && tile.querySelectorAll('svg circle').length === 2 ? 'PASS' : 'FAIL'} the account tile's picture wears the level ring (${tile?.getAttribute('aria-label')} vs ${p.floor.level})`);
    document.querySelector('.vm-topbar-account').click();
    await sleep(250);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes('Profile')).click();
    await sleep(900);
    const words = document.querySelector('.vm-profile-level-words')?.textContent;
    const want = `${p.xp.toLocaleString()} XP · ${p.floor.need.toLocaleString()} to level ${p.floor.level + 1}`;
    const ring = document.querySelector('.vm-profile-head .vm-avatar-ring');
    const arc = ring?.querySelectorAll('svg circle')[1];
    const f = p.floor.into / (p.floor.next - p.floor.floor);
    // the geometry is CSS (device px through --dev-px): read it computed
    const [dashStr, circStr] = arc ? getComputedStyle(arc).strokeDasharray.split(',') : [];
    const dash = parseFloat(dashStr);
    const circ = parseFloat(circStr);
    out.push(`${words === want && ring?.getAttribute('aria-label') === `Level ${p.floor.level}` && Math.abs(dash / circ - f) < 0.01 ? 'PASS' : 'FAIL'} the profile head: the ring around the picture is the progress (${((dash / circ) * 100).toFixed(0)}% vs ${(f * 100).toFixed(0)}%), the words the XP and the way (${words} vs ${want})`);
    const fams = [...document.querySelectorAll('.vm-profile-badges .vm-badge-family-name')].map((f) => f.textContent);
    const ev = [...document.querySelectorAll('.vm-profile-badges .vm-badge-item')].map((i) => i.textContent).find((t) => t.includes(live.title));
    out.push(`${fams.join('/') === 'Roles/Servers/Events/The long road' && ev?.includes(live.title) && document.querySelectorAll('.vm-profile-badges .vm-badge-row-road .vm-badge-item').length === 5 ? 'PASS' : 'FAIL'} the badge case lists the four families — Roles first (${fams.join(' · ')}; ${ev})`);
    out.push(`${/Achievements .* earned/.test(document.querySelector('.vm-profile-achievements .vm-detail-label')?.textContent ?? '') && document.querySelector('.vm-profile-badges .vm-detail-label')?.textContent === 'Badges' ? 'PASS' : 'FAIL'} the achievements stay apart: their own panel with its count, beside the badge case`);

    // the server card's history block
    await nav('Servers');
    const target = [...document.querySelectorAll('.vm-srv-row')].find((r) => (r.getAttribute('data-flip') ?? '').includes(live.serverId));
    target.click();
    await sleep(900);
    const here = document.querySelector('.vm-history-level')?.textContent;
    out.push(`${here?.endsWith('Level 1 here · 5 XP to level 2') ? 'PASS' : 'FAIL'} the server card's history block names your level there (${here})`);

    // the card: a reviewer's — the chip beside the handle, the level their hours mean
    const h = document.querySelector('.vm-cmt .vm-player-handle');
    if (h) {
      h.focus({ preventScroll: true }); // a focus that scrolls would trip the card's "any scroll closes it"
      await sleep(700);
      const card = document.querySelector('.vm-player-card');
      const rec = card ? await ph.get(h.dataset.player) : null;
      const hrs = rec?.reviews.find((r) => r.serverId === live.serverId)?.hours;
      const ctx = card?.querySelector('.vm-pc-context')?.textContent;
      out.push(`${card?.querySelector('.vm-pc-handle .vm-level-chip')?.textContent === String(P.levelOfRecord(rec)) && (hrs === undefined ? !ctx : ctx === `${hrs} hrs on ${document.querySelector('.vm-detail-name-text')?.textContent} · level ${P.serverLevel(hrs * 60 * P.XP_PER_MINUTE)} there`) ? 'PASS' : 'FAIL'} the card carries the level chip and, where the record knows their hours, the level there (${ctx})`);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } else {
      out.push(`SKIP the card: this server has no reviews to open it from`);
    }

    // a second visit to the same event is one badge (the surfaces above read
    // the state before this join)
    ph.join(live.serverId);
    await sleep(150);
    out.push(`${Object.keys(JSON.parse(S.getItem('vicem.attended') ?? '{}')).length === 1 ? 'PASS' : 'FAIL'} a second join in the same event is still one badge`);

    // ---- the level-up toast: joins until the floor is crossed
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(200);
    const toastsBefore = document.querySelectorAll('.vm-toast').length;
    const seen = new Set();
    // eight new servers: +240 — the account crosses its next floor for certain
    for (const id of ['kelly-cnr', 'crosstown', 'keys-racing', 'rockridge', 'downtown-vice', 'fight-club', 'hamlet-trucking', 'grassrivers']) {
      ph.join(id);
      await sleep(200);
      document.querySelectorAll('.vm-toast').forEach((t) => seen.add(`${t.querySelector('.vm-toast-label')?.textContent}|${t.textContent.replace(/Dismiss$/, '')}`));
    }
    const later = await P.read();
    const levelToast = [...seen].find((x) => x.startsWith('Level up|'));
    out.push(`${later.floor.level > p.floor.level && [...seen].some((x) => x.startsWith('Badge level up|')) && levelToast?.includes(`Level ${later.floor.level}`) ? 'PASS' : 'FAIL'} the level-up moment: a badge level toast and a Level ${later.floor.level} toast (${[...seen].slice(0, 3).join(' · ')}…)`);
    await sleep(4500);
    out.push(`${document.querySelectorAll('.vm-toast').length <= toastsBefore ? 'PASS' : 'FAIL'} the toasts leave (${document.querySelectorAll('.vm-toast').length})`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  }
  return out;
})()
