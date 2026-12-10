// Friends + presence.
// Headless 9224 ONLY — it writes vicem.friends / sessions / presence and
// restores. Slices are appended before the finally.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const out = [];
  const KEYS = ['vicem.friends', 'vicem.played', 'vicem.sessionCounts', 'vicem.profile'];
  const snap = Object.fromEntries(KEYS.map((k) => [k, S.getItem(k)]));
  const restore = () => {
    for (const k of KEYS) snap[k] === null ? S.removeItem(k) : S.setItem(k, snap[k]);
    P()?.sync?.();
  };
  const P = () => window.__vicem.players;
  const toastText = () => [...document.querySelectorAll('.vm-toast')].map((t) => t.textContent).join(' | ');
  try {
    const ph = P();
    const seed = ph.friends();
    out.push(`${seed.length === 3 && seed.includes('vacay_mike') ? 'PASS' : 'FAIL'} three seeded friends (${seed.join(', ')})`);
    // ---- contract + brain: the live slice is batched and omits the unknown.
    // The brain drifts presence on its own clock and a long-lived one has
    // moved the seed — force the seed's state (the seed itself is a cargo
    // test) so the slice is asserted against a known state
    await ph.setPresence('vacay_mike', 'kelly-cnr');
    await ph.setPresence('noor', 'vice-nights');
    await ph.setPresence('sofiar', null);
    const pr = await ph.presence(['vacay_mike', 'noor', 'sofiar', 'nobody-xyz']);
    const of = (id) => pr.find((p) => p.id === id);
    out.push(`${pr.length === 2 && of('vacay_mike')?.serverId === 'kelly-cnr' && of('noor')?.serverId === 'vice-nights' && !of('sofiar') && !of('nobody-xyz') && typeof of('vacay_mike')?.since === 'string' ? 'PASS' : 'FAIL'} presence: vacay_mike on kelly-cnr, noor on vice-nights, SofiaR and strangers absent (${pr.map((p) => p.id + ':' + (p.serverId ?? '-')).join(' ')})`);
    out.push(`${(await ph.presence([])).length === 0 ? 'PASS' : 'FAIL'} an empty ask is an empty answer`);
    // forced states fire the event and the slice follows
    let events = 0;
    const onEvent = () => events++;
    window.addEventListener('vicem:presence', onEvent);
    await ph.setPresence('sofiar', 'vice-nights');
    await ph.setPresence('vacay_mike', null);
    const pr2 = await ph.presence(['vacay_mike', 'sofiar']);
    out.push(`${events === 2 && pr2.length === 1 && pr2[0].id === 'sofiar' && pr2[0].serverId === 'vice-nights' ? 'PASS' : 'FAIL'} setPresence forces a state and fires vicem:presence (${events} events; ${pr2.map((p) => p.id + ':' + p.serverId).join(' ')})`);
    // the drift moves a friend over time (400 passes ≈ 27 minutes of ticks)
    const before = (await ph.presence(['sofiar', 'noor'])).map((p) => p.id + ':' + p.serverId).join(' ');
    let dispatches = 0;
    const onEvent2 = () => dispatches++;
    window.addEventListener('vicem:presence', onEvent2);
    const fired = await ph.presenceTick(400); // passes that changed anyone, from the brain
    window.removeEventListener('vicem:presence', onEvent2);
    window.removeEventListener('vicem:presence', onEvent);
    const after = (await ph.presence(['sofiar', 'noor'])).map((p) => p.id + ':' + p.serverId).join(' ');
    // the brain counts the passes that changed anyone (it knows no friends)
    // and the client re-reads on the first of them — that is the proof; the
    // end state can land back where it started (moves favour their regulars),
    // and sofiar is pinned here
    out.push(`${fired > 0 && dispatches === 1 ? 'PASS' : 'FAIL'} the drift moves players and the slice re-reads (${before} → ${after}; ${fired} passes, ${dispatches} re-read)`);
    // ---- the store: request (auto-accepted), persisted, idempotent; remove
    out.push(`${ph.requestFriend('l3on') === true && ph.friends().includes('l3on') ? 'PASS' : 'FAIL'} requestFriend adds the id (the mock accepts at once)`);
    out.push(`${ph.requestFriend('l3on') === false ? 'PASS' : 'FAIL'} asking a friend again changes nothing`);
    out.push(`${JSON.parse(S.getItem('vicem.friends')).includes('l3on') ? 'PASS' : 'FAIL'} the list is persisted`);
    out.push(`${ph.removeFriend('l3on') === true && !ph.friends().includes('l3on') ? 'PASS' : 'FAIL'} removeFriend drops the id`);
    out.push(`${ph.removeFriend('l3on') === false ? 'PASS' : 'FAIL'} removing a stranger changes nothing`);
    // ---- the card: a status line, and online a Join them beside View profile
    const v0 = window.__vicem;
    v0.settings.save({ ...v0.settings.load(), playerCards: true });
    v0.appearance.applyAppearance(v0.settings.load());
    await sleep(200);
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers')?.click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-srv-row'); i++) await sleep(100);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Vice City Nights'))?.click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-cmt .vm-player-handle'); i++) await sleep(100);
    const target = document.querySelector('.vm-cmt .vm-player-handle[data-player="l3on"]') || document.querySelector('.vm-cmt .vm-player-handle');
    const tid = target.dataset.player;
    const card = () => document.querySelector('.vm-player-card');
    const status = () => card()?.querySelector('.vm-pc-status')?.textContent.trim();
    await ph.setPresence(tid, 'vice-nights');
    target.focus();
    await sleep(300);
    out.push(`${status() === 'On Vice City Nights' && card()?.querySelectorAll('.vm-pc-actions button').length === 2 && card()?.querySelector('.vm-pc-actions button').classList.contains('vm-pc-join') ? 'PASS' : 'FAIL'} online: the status line names the server, Join them leads the footer (${status()}; ${card()?.querySelectorAll('.vm-pc-actions button').length} targets)`);
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    // the focus lands a frame later — poll, never a fixed sleep (the headless paints at ~14 fps)
    for (let i = 0; i < 20 && !document.activeElement?.classList.contains('vm-pc-join'); i++) await sleep(50);
    out.push(`${document.activeElement?.classList.contains('vm-pc-join') ? 'PASS' : 'FAIL'} Tab lands on Join them first (focus: ${document.activeElement?.className})`);
    const played0 = JSON.parse(S.getItem('vicem.sessionCounts') || '{}')['vice-nights'] ?? 0;
    card()?.querySelector('.vm-pc-join')?.click();
    await sleep(300);
    const played1 = JSON.parse(S.getItem('vicem.sessionCounts') || '{}')['vice-nights'] ?? 0;
    out.push(`${/Connecting to Vice City Nights/.test(toastText()) && played1 === played0 + 1 && !card() ? 'PASS' : 'FAIL'} Join them joins through the one path (toast, session recorded, card closed)`);
    await ph.setPresence(tid, null);
    target.focus();
    await sleep(300);
    out.push(`${status() === 'Offline' && card()?.querySelectorAll('.vm-pc-actions button').length === 1 && card()?.querySelector('.vm-pc-foot') ? 'PASS' : 'FAIL'} offline: the status line says Offline, View profile alone (${status()})`);
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    for (let i = 0; i < 20 && !document.activeElement?.classList.contains('vm-pc-foot'); i++) await sleep(50);
    out.push(`${document.activeElement?.classList.contains('vm-pc-foot') ? 'PASS' : 'FAIL'} Tab lands on View profile when it is the only target (focus: ${document.activeElement?.className})`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
    out.push(`${!card() ? 'PASS' : 'FAIL'} Esc still closes it`);
    // ---- the rail block: one row per server with a friend on it, Join through the confirm
    await ph.setPresence('vacay_mike', 'vice-nights');
    await ph.setPresence('noor', 'vice-nights');
    await ph.setPresence('sofiar', null);
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Home')?.click();
    for (let i = 0; i < 120 && !document.querySelector('.vm-friends'); i++) await sleep(100);
    await sleep(400);
    const fr = () => [...document.querySelectorAll('.vm-friends-row')];
    out.push(`${fr().length === 1 && fr()[0].textContent.includes('Vice City Nights') && /2 friends/.test(fr()[0].textContent) && fr()[0].querySelectorAll('.vm-friends-pile .vm-pile-face').length === 2 && !!document.querySelector('[data-flip="friends-block"]') ? 'PASS' : 'FAIL'} two friends on one server → one row, a pile of two, the count 2 friends (${fr().map((r) => r.textContent.trim().slice(0, 60)).join(' / ')})`);
    out.push(`${!fr().some((r) => r.textContent.includes('SofiaR')) ? 'PASS' : 'FAIL'} an offline friend is not listed`);
    out.push(`${fr().every((r) => { const n = r.querySelector('.vm-srv-card-name'); return n.scrollWidth <= n.clientWidth + 1; }) && fr()[0].querySelector('.vm-friends-pile') && fr()[0].querySelector('.vm-friends-join') ? 'PASS' : 'FAIL'} the server's name never truncates (the pile and the cap share the meta line)`);
    await ph.setPresence('noor', 'kelly-cnr');
    await sleep(300);
    out.push(`${fr().length === 2 && fr()[0].textContent.includes('Kelly County') && fr()[1].textContent.includes('Vice City Nights') ? 'PASS' : 'FAIL'} friends apart → two rows, by name when the counts tie (${fr().map((r) => r.querySelector('.vm-srv-card-name')?.textContent).join(' | ')})`);
    await ph.setPresence('vacay_mike', 'kelly-cnr');
    await sleep(300);
    out.push(`${fr().length === 1 && fr()[0].textContent.includes('Kelly County') && /2 friends/.test(fr()[0].textContent) ? 'PASS' : 'FAIL'} regrouped on the other server (${fr().length} rows)`);
    out.push(`${document.querySelector('.vm-home-rail').firstElementChild?.classList.contains('vm-friends') ? 'PASS' : 'FAIL'} the block leads the rail (above You're going)`);
    fr()[0].querySelector('.vm-friends-join').click();
    for (let i = 0; i < 50 && !document.querySelector('.vm-joinconfirm'); i++) await sleep(100);
    out.push(`${!!document.querySelector('.vm-joinconfirm') ? 'PASS' : 'FAIL'} the Join cap opens Home's join confirm, not a join`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(400);
    fr()[0].click();
    await sleep(800);
    out.push(`${document.querySelector('h1')?.textContent === 'Servers' && document.querySelector('.vm-srv-row.sel')?.textContent.includes('Kelly County') ? 'PASS' : 'FAIL'} the row opens that server on Servers (${document.querySelector('.vm-srv-row.sel')?.textContent.trim().slice(0, 40)})`);
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Home')?.click();
    for (let i = 0; i < 120 && !document.querySelector('.vm-friends'); i++) await sleep(100);
    await ph.setPresence('vacay_mike', null);
    await ph.setPresence('noor', null);
    await sleep(400);
    out.push(`${!document.querySelector('.vm-friends') ? 'PASS' : 'FAIL'} nobody online → the block is gone`);
    // ---- who's going: online friends wear the dot — on the row and on the pile's face
    await ph.setPresence('vacay_mike', 'kelly-cnr');
    for (let i = 0; i < 120 && !document.querySelector('.vm-ev-card'); i++) await sleep(100);
    const heist = [...document.querySelectorAll('.vm-ev-card')].find((c) => c.dataset.flip === 'event-kelly-cnr-heist');
    heist.querySelector('.vm-who-trigger').focus();
    await sleep(300);
    const whoRows = () => [...document.querySelectorAll('.vm-who-row')];
    const rowDot = (handle) => whoRows().find((r) => r.querySelector('.vm-player-handle')?.textContent.trim() === handle)?.querySelector('.vm-player-ava');
    out.push(`${rowDot('vacay_mike')?.classList.contains('vm-on') && !rowDot('liquid_steve')?.classList.contains('vm-on') ? 'PASS' : 'FAIL'} an online friend's row tile wears the dot, a stranger's does not`);
    const face = [...heist.querySelectorAll('.vm-pile-face')].find((f) => f.dataset.player === 'vacay_mike');
    out.push(`${face?.querySelector('.vm-player-ava')?.classList.contains('vm-on') ? 'PASS' : 'FAIL'} and so does their face in the pile`);
    await ph.setPresence('vacay_mike', null);
    await sleep(300);
    out.push(`${!rowDot('vacay_mike')?.classList.contains('vm-on') && !face?.querySelector('.vm-player-ava')?.classList.contains('vm-on') ? 'PASS' : 'FAIL'} going offline takes both dots away`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
    // ---- the profile: Add friend → Friends ✓; your Friends section; the × removes
    const nav = (t) => [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === t)?.click();
    const openProfile = async (id) => {
      [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers')?.click();
      for (let i = 0; i < 100 && !document.querySelector('.vm-srv-row'); i++) await sleep(100);
      [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Vice City Nights'))?.click();
      for (let i = 0; i < 100 && !document.querySelector(`.vm-cmt .vm-player-handle[data-player="${id}"]`); i++) await sleep(100);
      document.querySelector(`.vm-cmt .vm-player-handle[data-player="${id}"]`)?.click();
      for (let i = 0; i < 100 && !document.querySelector('.vm-profile'); i++) await sleep(100);
      await sleep(300);
    };
    await ph.setPresence('l3on', 'vice-nights'); // a known online state for the section
    await openProfile('l3on');
    const header = () => document.querySelector('.vm-profile-head');
    out.push(`${header()?.querySelector('.vm-profile-friend')?.textContent.includes('Add friend') ? 'PASS' : 'FAIL'} a stranger's header offers Add friend`);
    header().querySelector('.vm-profile-friend').click();
    await sleep(300);
    out.push(`${/L3on accepted your friend request/.test(toastText()) && ph.friends().includes('l3on') && /Friends/.test(header()?.querySelector('.vm-chip')?.textContent ?? '') ? 'PASS' : 'FAIL'} Add friend → the acceptance toast, the chip reads Friends (${toastText().slice(-50)})`);
    document.querySelector('.vm-topbar-account').click();
    await sleep(150);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes('Profile')).click();
    await sleep(600);
    const frows = () => [...document.querySelectorAll('.vm-friend-row')];
    // the tiles' names come from the handle's data attribute — its text sits
    // behind the avatar's initials
    const fname = (r) => r.querySelector('.vm-player-handle').dataset.player;
    out.push(`${document.querySelector('.vm-profile-stats')?.textContent.includes('4 friends') && frows().length === 4 ? 'PASS' : 'FAIL'} your stats say 4 friends and the section lists four (${frows().length} tiles)`);
    out.push(`${fname(frows()[0]) === 'l3on' && frows()[0].querySelector('.vm-player-handle .vm-player-ava') && !!frows()[0]?.querySelector('.vm-joinhost') && frows().slice(1).every((r) => !r.querySelector('.vm-joinhost')) ? 'PASS' : 'FAIL'} online first — its avatar in the tile, a Join under it — the offline three after it without (${frows().map(fname).join(', ')})`);
    frows()[0].querySelector('.vm-joinhost').click();
    await sleep(300);
    out.push(`${/Connecting to Vice City Nights/.test(toastText()) ? 'PASS' : 'FAIL'} a row's Join goes through useJoin (${toastText().slice(-50)})`);
    const lastId = fname(frows()[frows().length - 1]);
    const lastName = (await ph.get(lastId)).handle;
    frows()[frows().length - 1].querySelector('.vm-friend-x').click();
    await sleep(300);
    out.push(`${frows().length === 3 && toastText().includes(`Removed ${lastName}`) ? 'PASS' : 'FAIL'} the × removes a friend and names it (${toastText().slice(-40)})`);
    await ph.setPresence('l3on', null);
    await openProfile('l3on');
    out.push(`${!header()?.querySelector('.vm-profile-friend') && /Friends/.test(header()?.querySelector('.vm-chip')?.textContent ?? '') ? 'PASS' : 'FAIL'} a friend's page keeps the chip, not the button (${header()?.querySelector('.vm-chip')?.textContent})`);
    // ---- you: the stats count friends, derived from the store
    const me = await ph.me();
    out.push(`${me.stats.friends === 3 ? 'PASS' : 'FAIL'} your stats count friends (${me.stats.friends})`);
    // ---- a handle's click opens the profile even with player cards off
    const v = window.__vicem;
    const orig = v.settings.load();
    v.settings.save({ ...orig, playerCards: false });
    v.appearance.applyAppearance(v.settings.load());
    await sleep(200);
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers')?.click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-srv-row'); i++) await sleep(100);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Vice City Nights'))?.click();
    for (let i = 0; i < 100 && !document.querySelector('.vm-cmt .vm-player-handle'); i++) await sleep(100);
    document.querySelector('.vm-cmt .vm-player-handle').click();
    await sleep(500);
    out.push(`${document.querySelector('.vm-profile') && !document.querySelector('.vm-player-card') ? 'PASS' : 'FAIL'} a handle's click opens the profile with player cards off (the page, no card)`);
    v.settings.save(orig);
    v.appearance.applyAppearance(v.settings.load());
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    restore();
  }
  return out;
})()
