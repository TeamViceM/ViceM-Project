// Achievements.
// Headless 9224 ONLY — it writes sessions / comments / bumps / RSVPs /
// friends. The earned HISTORY it leaves behind is on purpose: run
// achievements-reload.js right after it (runcheck.sh achievements
// achievements-reload) — that check reads the history and resets at its end.
// Slices are appended before the finally.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const out = [];
  const KEYS = ['vicem.profile', 'vicem.friends'];
  const snap = Object.fromEntries(KEYS.map((k) => [k, S.getItem(k)]));
  const restore = () => {
    for (const k of KEYS) snap[k] === null ? S.removeItem(k) : S.setItem(k, snap[k]);
    P()?.sync?.();
  };
  const P = () => window.__vicem.players;
  const toastText = () => [...document.querySelectorAll('.vm-toast')].map((t) => t.textContent.trim()).join(' | ');
  try {
    const ph = P();
    const servers = await ph.list();
    const A = window.__vicem.achievements;
    // ---- contract + seed
    const LAUNCHER_IDS = ['first-join', 'regular', 'critic', 'patron', 'event-veteran', 'social'];
    out.push(`${A.launcher.length === 6 && A.launcher.every((a, i) => a.id === LAUNCHER_IDS[i]) ? 'PASS' : 'FAIL'} six launcher-level achievements in order (${A.launcher.map((a) => a.id).join(', ')})`);
    const seeded = servers.filter((s) => s.achievements?.length);
    out.push(`${seeded.length === 7 && seeded.every((s) => s.achievements.length >= 3 && s.achievements.length <= 5) ? 'PASS' : 'FAIL'} seven servers publish 3–5 each (${seeded.map((s) => s.id + ':' + s.achievements.length).join(' ')})`);
    const all = [...A.launcher, ...seeded.flatMap((s) => s.achievements)];
    const kinds = ['sessions', 'review', 'bumps', 'events', 'servers', 'friends'];
    out.push(`${all.every((a) => /^[a-z0-9-]+$/.test(a.id) && a.name.length > 2 && a.description.length > 4 && typeof a.icon === 'string' && a.palette >= 0 && a.palette < 12 && kinds.includes(a.rule.kind)) ? 'PASS' : 'FAIL'} every achievement has a slug id, a name, a description, an icon, a palette and a well-formed rule (${all.length} total)`);
    out.push(`${seeded.every((s) => new Set(s.achievements.map((a) => a.id)).size === s.achievements.length) && seeded.every((s) => s.achievements.every((a) => a.rule.kind === 'sessions' || a.rule.kind === 'review' || a.rule.kind === 'events')) ? 'PASS' : 'FAIL'} ids are unique per server and server rules only use what the launcher can see per server`);
    out.push(`${servers.some((s) => s.id === 'keys-racing' && s.achievements.some((a) => a.id === 'first-race' && a.rule.kind === 'sessions' && a.rule.n === 1)) ? 'PASS' : 'FAIL'} Keys Racing publishes First race at one session`);
    // ---- rules against a fixed me
    const me = { stats: { sessions: 4, servers: 2, reviews: 1, bumps: 9, going: 4, friends: 1 }, reviews: [{ serverId: 'keys-racing' }], goingIds: ['kelly-cnr-heist', 'keys-racing-finale', 'grassrivers-hurricane', 'vice-nights-arc'] };
    const counts = { 'keys-racing': 3, 'ocean-drive': 1 };
    const scope = (id, events = []) => ({ id, events: events.map((e) => ({ id: e })) });
    const r = A.rules;
    out.push(`${!r.sessions({ kind: 'sessions', n: 1 }, me, counts, scope('ocean-drive')) === false && r.sessions({ kind: 'sessions', n: 3 }, me, counts, scope('keys-racing')) && !r.sessions({ kind: 'sessions', n: 4 }, me, counts, scope('keys-racing')) && r.sessions({ kind: 'sessions', n: 4 }, me, counts) && !r.sessions({ kind: 'sessions', n: 5 }, me, counts) ? 'PASS' : 'FAIL'} sessions: per server and anywhere, true at the threshold only`);
    out.push(`${r.review({ kind: 'review' }, me, counts, scope('keys-racing')) && !r.review({ kind: 'review' }, me, counts, scope('ocean-drive')) && r.review({ kind: 'review' }, me, counts) ? 'PASS' : 'FAIL'} review: on this server / anywhere`);
    out.push(`${r.bumps({ kind: 'bumps', n: 9 }, me, counts) && !r.bumps({ kind: 'bumps', n: 10 }, me, counts) && r.events({ kind: 'events', n: 4 }, me, counts) && !r.events({ kind: 'events', n: 5 }, me, counts) && r.events({ kind: 'events', n: 1 }, me, counts, scope('keys-racing', ['keys-racing-finale', 'keys-racing-practice'])) && !r.events({ kind: 'events', n: 1 }, me, counts, scope('vice-drift', ['vice-drift-x'])) && r.servers({ kind: 'servers', n: 2 }, me, counts) && r.friends({ kind: 'friends', n: 1 }, me, counts) ? 'PASS' : 'FAIL'} bumps / events (anywhere, and scoped to one server's own events) / servers / friends read the derived stats`);
    // ---- derivation from a clean profile: a join earns two, more earns more
    ph.reset();
    ph.setFriends([]);
    await sleep(300);
    const earnedNow = () => A.earned();
    out.push(`${earnedNow().size === 0 ? 'PASS' : 'FAIL'} a clean profile has earned nothing (${earnedNow().size})`);
    ph.join('keys-racing');
    ph.sync();
    await sleep(400);
    const e1 = earnedNow();
    out.push(`${e1.has('launcher:first-join') && e1.has('keys-racing:first-race') && e1.size === 2 ? 'PASS' : 'FAIL'} one join on Keys Racing earns First join and First race (${[...e1].join(' ')})`);
    // the toast surface carries the badge level-ups too — count the unlocks by their label
    const unlocks = () => [...document.querySelectorAll('.vm-toast-achievement')].filter((t) => t.querySelector('.vm-toast-label')?.textContent === 'Achievement unlocked');
    out.push(`${unlocks().length === 2 && /First join/.test(toastText()) && /First race/.test(toastText()) && document.querySelectorAll('.vm-toast-achievement .vm-ach-tile').length === 2 ? 'PASS' : 'FAIL'} each unlock toasts once with its tile (${unlocks().length} toasts: ${toastText()})`);
    ph.join('keys-racing');
    ph.join('keys-racing');
    ph.sync();
    await sleep(400);
    out.push(`${earnedNow().has('keys-racing:podium-regular') && !earnedNow().has('launcher:regular') ? 'PASS' : 'FAIL'} three sessions there earn Podium regular; Regular needs five (${[...earnedNow()].join(' ')})`);
    ph.setFriends(['noor']);
    ph.bump('ocean-drive');
    ph.sync();
    await sleep(400);
    out.push(`${earnedNow().has('launcher:social') && !earnedNow().has('launcher:patron') ? 'PASS' : 'FAIL'} a friend earns Social; one bump is not Patron`);
    ph.setHandle('ViceTest');
    const stored = JSON.parse(S.getItem('vicem.comments') || '{}');
    stored['keys-racing'] = [{ id: 'ach-check-review', text: 'A check review', at: new Date().toISOString(), up: true, hours: 3 }];
    S.setItem('vicem.comments', JSON.stringify(stored));
    S.setItem('vicem.rsvps', JSON.stringify({ 'keys-racing-finale': { at: new Date().toISOString() }, 'keys-racing-practice': { at: new Date().toISOString() }, 'kelly-cnr-heist': { at: new Date().toISOString() }, 'grassrivers-hurricane': { at: new Date().toISOString() }, 'vice-nights-arc': { at: new Date().toISOString() } }));
    ph.sync();
    await sleep(400);
    out.push(`${earnedNow().has('keys-racing:stewards-pick') && earnedNow().has('launcher:critic') && earnedNow().has('keys-racing:season-veteran') && earnedNow().has('launcher:event-veteran') ? 'PASS' : 'FAIL'} a review there earns Steward pick and Critic; five RSVPs earn Event veteran and Season veteran (${[...earnedNow()].join(' ')})`);
    // bumps have a 3-a-day budget — Patron's ten go straight into the store
    S.setItem('vicem.bumps', JSON.stringify(Object.fromEntries(servers.slice(0, 10).map((sv) => [sv.id, new Date().toISOString()]))));
    ph.sync();
    await sleep(400);
    out.push(`${earnedNow().has('launcher:patron') ? 'PASS' : 'FAIL'} ten bumps earn Patron`);
    // ---- the server card: N of M, earned lit, locked dimmed with the condition
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers')?.click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-srv-row'); i++) await sleep(100);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Keys Racing'))?.click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-ach-block'); i++) await sleep(100);
    await sleep(1200); // the card's entrance
    const block = () => document.querySelector('.vm-ach-block');
    const items = () => [...document.querySelectorAll('.vm-ach-item')];
    out.push(`${block() && /Achievements · 4 of 4/.test(block().querySelector('.vm-detail-label').textContent) ? 'PASS' : 'FAIL'} Keys Racing reads Achievements · 4 of 4 (${block()?.querySelector('.vm-detail-label')?.textContent})`);
    out.push(`${items().length === 4 && items().every((i) => !i.classList.contains('locked')) ? 'PASS' : 'FAIL'} all four tiles lit for the history this check wrote (${items().map((i) => i.textContent.trim().slice(0, 16)).join(' | ')})`);
    out.push(`${items().every((i) => i.querySelector('.vm-ach-tile svg') && getComputedStyle(i.querySelector('.vm-ach-tile')).filter === 'none') ? 'PASS' : 'FAIL'} every tile draws its icon, none through a filter`);
    out.push(`${items().every((i, k) => i.querySelector('.vm-ach-name').textContent === A.lookup('keys-racing:' + ['first-race', 'podium-regular', 'stewards-pick', 'season-veteran'][k]).achievement.name) ? 'PASS' : 'FAIL'} the block lists the record's achievements in order`);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Ocean Drive'))?.click();
    await sleep(700);
    out.push(`${!document.querySelector('.vm-ach-block') && !document.querySelector('.vm-ach-item') ? 'PASS' : 'FAIL'} a server without achievements shows no block`);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Kelly County'))?.click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-ach-block'); i++) await sleep(100);
    const kc = () => [...document.querySelectorAll('.vm-ach-item')];
    out.push(`${/Achievements · 0 of 3/.test(document.querySelector('.vm-ach-block .vm-detail-label')?.textContent ?? '') && kc().length === 3 && kc().every((i) => i.classList.contains('locked')) && kc().map((i) => i.querySelector('.vm-ach-desc').textContent).join('|') === 'Join the county once|Patrol here 3 times|Review the county' ? 'PASS' : 'FAIL'} Kelly County reads 0 of 3, every tile locked with its condition (${kc().map((i) => i.querySelector('.vm-ach-desc').textContent).join(' | ')})`);
    out.push(`${kc().every((i) => getComputedStyle(i.querySelector('.vm-ach-tile')).opacity === '0.45') ? 'PASS' : 'FAIL'} locked tiles are dimmed by opacity`);
    // ---- the profile: the Achievements panel (count + every earned one grouped by server), the marks beside the handle, someone else's
    document.querySelector('.vm-topbar-account').click();
    await sleep(150);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes('Profile')).click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-profile-achievements'); i++) await sleep(100);
    await sleep(400);
    const tiles = () => [...document.querySelectorAll('.vm-profile-head .vm-handle-badges .vm-badge-emblem')];
    const total = A.launcher.length + servers.reduce((n, s) => n + (s.achievements?.length ?? 0), 0);
    const mineNow = A.earned().size;
    out.push(`${document.querySelector('.vm-profile-panel-count')?.textContent.trim() === `${mineNow} of ${total} earned` ? 'PASS' : 'FAIL'} the panel counts the earned (${document.querySelector('.vm-profile-panel-count')?.textContent.trim()})`);
    const earnedBadges = (await window.__vicem.progression.read()).badges.filter((b) => b.level > 0 && b.family === 'launcher').length;
    out.push(`${tiles().length === Math.min(3, earnedBadges) && tiles().every((t) => !t.classList.contains('locked')) ? 'PASS' : 'FAIL'} the marks beside the handle: Staff, then your highest badges up to three, all lit (${tiles().length} marks of ${earnedBadges} earned)`);
    const groups = () => [...document.querySelectorAll('.vm-ach-group-label')].map((g) => g.textContent.replace(/\s*\d+ \/ \d+\s*$/, '').trim()); // the label carries its count ("3 / 6")
    out.push(`${groups()[0] === 'Launcher' && groups().includes('Keys Racing League') && groups().includes('Grassrivers Survival') && !groups().includes('Ocean Drive Freeroam') ? 'PASS' : 'FAIL'} the section groups by scope, launcher first, only servers with something earned (${groups().join(' | ')})`);
    const rows = () => [...document.querySelectorAll('.vm-ach-group-row')];
    out.push(`${rows().length === mineNow - Math.min(6, 0) && rows().every((r) => !r.classList.contains('locked')) ? 'PASS' : 'FAIL'} the section lists every earned one, none locked (${rows().length} rows)`);
    const second = document.querySelectorAll('.vm-ach-group')[1]; // the head's bar is a div too — nth-of-type would miss by one
    out.push(`${second?.querySelector('.vm-ach-group-row .vm-ach-name')?.textContent === 'First race' && second?.querySelector('.vm-ach-group-label')?.textContent.startsWith('Keys Racing League') ? 'PASS' : 'FAIL'} Keys Racing's group leads with First race`);
    // each group carries its own bar: earned of the scope's
    const gcounts = () => [...document.querySelectorAll('.vm-ach-group-count')].map((c) => c.textContent.trim());
    out.push(`${document.querySelector('.vm-profile-achievements > .vm-ach-bar > i') && gcounts().length === groups().length && gcounts().every((c) => /^\d+ \/ \d+$/.test(c)) ? 'PASS' : 'FAIL'} the head and every group carry a bar with the count (${gcounts().join(', ')})`);
    // the player card's meta carries the count
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers')?.click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-srv-row'); i++) await sleep(100);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Vice City Nights'))?.click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-cmt .vm-player-handle'); i++) await sleep(100);
    document.querySelector('.vm-cmt .vm-player-handle').focus();
    await sleep(300);
    const meta = document.querySelector('.vm-player-card .vm-pc-meta')?.textContent ?? '';
    const their = (await ph.get(document.querySelector('.vm-cmt .vm-player-handle').dataset.player)).earned?.length ?? 0;
    out.push(`${their > 0 && meta.endsWith(`${their} achievements`) ? 'PASS' : 'FAIL'} a roster player's card meta carries their count (${meta})`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
    // someone else's page: the panel from THEIR earned, grouped; no badge case
    document.querySelector('.vm-cmt .vm-player-handle').click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-profile-achievements'); i++) await sleep(100);
    await sleep(300);
    out.push(`${rows().length === their && rows().every((r) => !r.classList.contains('locked')) && !document.querySelector('.vm-profile-badges') && document.querySelector('.vm-profile-panel-count')?.textContent.trim() === `${their} of ${total} earned` ? 'PASS' : 'FAIL'} someone else's page shows their earned in the panel and no badge case (${rows().length} rows, ${their} earned)`);
    // ---- the roster's earned is seeded and resolves
    const l3on = await ph.get('l3on');
    out.push(`${Array.isArray(l3on.earned) && l3on.earned.length > 0 && l3on.earned.every((id) => A.lookup(id)) ? 'PASS' : 'FAIL'} a roster player carries earned ids that all resolve (${l3on.earned?.length})`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    restore();
  }
  return out;
})()
