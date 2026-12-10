// Identity — refs resolve, the roster, your derived self, the player card on
// reviews, owners, who's going, the account menu + Settings card, the profile
// page. Headless 9224 ONLY: it writes vicem.profile / sessions / comments /
// bumps / rsvps and restores them. Slices are appended before the finally.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const out = [];
  const KEYS = ['vicem.profile', 'vicem.played', 'vicem.sessionCounts', 'vicem.comments', 'vicem.votes', 'vicem.helpful', 'vicem.bumps', 'vicem.rsvps', 'vicem.favorites'];
  const snap = Object.fromEntries(KEYS.map((k) => [k, S.getItem(k)]));
  const restore = () => {
    for (const k of KEYS) snap[k] === null ? S.removeItem(k) : S.setItem(k, snap[k]);
    P()?.sync?.(); // the stores keep snapshots — re-read them from the restored keys
  };
  const nav = async (title) => { [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === title)?.click(); await sleep(500); };
  const P = () => window.__vicem.players;
  try {
    // ---- contract: references on the wire resolve through the seam
    const ph = P();
    // every personal store starts empty — the slices count from zero (other
    // checks leave joins and bumps behind); finally puts everything back
    for (const k of KEYS) S.removeItem(k);
    P()?.sync?.(); // the profile store keeps a snapshot: a stale createdAt would fail the first-run line below
    window.dispatchEvent(new Event('vicem:community'));
    const list = await ph.list();
    out.push(`${list.length === 20 && list.every((s) => s.owner && s.owner.id && s.owner.handle) ? 'PASS' : 'FAIL'} every server record carries an owner ref (${list.filter((s) => s.owner).length}/${list.length})`);
    const ownerIds = [...new Set(list.map((s) => s.owner?.id))];
    const owners = await Promise.all(ownerIds.map((id) => ph.get(id)));
    out.push(`${owners.every((p) => p && p.owns.length >= 1 && p.owns.every((id) => list.some((s) => s.id === id && s.owner.id === p.id))) ? 'PASS' : 'FAIL'} every owner resolves to a record that lists exactly the servers they run`);
    out.push(`${ownerIds.length < list.length ? 'PASS' : 'FAIL'} a few players run more than one server (${list.length - ownerIds.length} doubles)`);
    const evs = await window.__vicem.events.all();
    out.push(`${evs.every((e) => Array.isArray(e.goingPlayers) && e.goingPlayers.length >= 2 && e.goingPlayers.length <= 4 && new Set(e.goingPlayers.map((p) => p.id)).size === e.goingPlayers.length && e.goingPlayers.every((p) => p.id !== 'me')) ? 'PASS' : 'FAIL'} every event carries 2–4 distinct attendees, never you`);
    const attendees = await Promise.all(evs.flatMap((e) => e.goingPlayers.map((p) => p.id)).map((id) => ph.get(id)));
    out.push(`${attendees.every(Boolean) ? 'PASS' : 'FAIL'} every attendee resolves (${attendees.filter(Boolean).length}/${attendees.length})`);
    out.push(`${(await ph.get('nobody-xyz')) === null ? 'PASS' : 'FAIL'} an unknown id is null — the seam tells the truth, the UI shows a stub`);

    // ---- you: a local record, derived stats, nothing stored twice
    ph.setHandle('ViceTest');
    ph.setAvatar(3);
    await sleep(100);
    const me = await ph.get('me');
    const stored = JSON.parse(S.getItem('vicem.profile'));
    out.push(`${me && me.id === 'me' && me.handle === 'ViceTest' && me.avatar === 3 && !('hoursTotal' in me) ? 'PASS' : 'FAIL'} you resolve as 'me' with your handle and palette, and no invented hours`);
    out.push(`${Object.keys(stored).sort().join() === 'avatar,createdAt,handle' ? 'PASS' : 'FAIL'} vicem.profile holds only handle, avatar and createdAt (${Object.keys(stored).sort().join()})`);
    out.push(`${Math.abs(Date.parse(stored.createdAt) - Date.now()) < 3600000 ? 'PASS' : 'FAIL'} createdAt is stamped once, at first run (${stored.createdAt})`);
    const before = (await ph.me()).stats.sessions;
    ph.join('vice-nights'); ph.join('vice-nights'); ph.join('ocean-drive');
    await sleep(150);
    const after = (await ph.me()).stats;
    out.push(`${after.sessions === before + 3 && after.servers === Object.keys(JSON.parse(S.getItem('vicem.sessionCounts'))).length && (await ph.get('me')).regulars[0] === 'vice-nights' ? 'PASS' : 'FAIL'} three recorded joins → sessions +3, servers from the store, the most-played regular leads (${before} → ${after.sessions})`);
    out.push(`${after.bumps === Object.keys(JSON.parse(S.getItem('vicem.bumps') ?? '{}')).length && after.going === Object.keys(JSON.parse(S.getItem('vicem.rsvps') ?? '{}')).length && after.reviews === Object.values(JSON.parse(S.getItem('vicem.comments') ?? '{}')).reduce((a, l) => a + l.length, 0) ? 'PASS' : 'FAIL'} bumps / going / reviews mirror their stores exactly`);
    ph.setHandle('   ');
    out.push(`${(await ph.get('me')).handle === 'ViceTest' ? 'PASS' : 'FAIL'} a blank rename changes nothing (${(await ph.get('me')).handle})`);
    ph.setHandle('x'.repeat(40));
    out.push(`${(await ph.get('me')).handle.length === 24 ? 'PASS' : 'FAIL'} a long rename clamps to 24 (${(await ph.get('me')).handle.length})`);
    ph.setHandle('ViceTest');
    ph.setAvatar(3);
    ph.bump('ocean-drive');
    out.push(`${(await ph.me()).stats.bumps === 1 && JSON.parse(S.getItem('vicem.bumps'))['ocean-drive'] ? 'PASS' : 'FAIL'} a cast bump reaches your stats through the store`);

    // ---- the card on reviews (the keyboard path: focus opens it)
    await nav('Servers');
    await sleep(200);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Vice City Nights')).click();
    await sleep(700);
    const handles = [...document.querySelectorAll('.vm-cmt .vm-player-handle')];
    out.push(`${handles.length >= 6 && handles.every((h) => /^[A-Za-z0-9_]+$/.test(h.textContent.trim()) && h.dataset.player) ? 'PASS' : 'FAIL'} every review's author is a player handle with a data-player id (${handles.length})`);
    out.push(`${handles.length > 0 && [...document.querySelectorAll('.vm-cmt .vm-player-ava')].length === handles.length && [...document.querySelectorAll('.vm-cmt .vm-player-ava')].every((a) => /linear-gradient/.test(a.style.background)) ? 'PASS' : 'FAIL'} the threads' grey initials are palette avatars now`);
    const h0 = handles[0];
    const name = h0.textContent.trim();
    h0.focus();
    await sleep(250);
    const card = () => document.querySelector('.vm-player-card');
    out.push(`${card() && card().querySelector('.vm-pc-handle')?.textContent.startsWith(name) && /member since (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}/.test(card().textContent) && /hrs on Vice City Nights/.test(card().querySelector('.vm-pc-context')?.textContent ?? '') ? 'PASS' : 'FAIL'} focus opens the card: handle, member-since, the hours-on-this-server line (${card()?.textContent.slice(0, 70)})`);
    const rec = await ph.get(h0.dataset.player);
    const hrs = rec.reviews.find((r) => r.serverId === 'vice-nights')?.hours;
    // the context line carries the level those hours mean on that server
    const prog = window.__vicem.progression;
    const hereLevel = prog.serverLevel(hrs * prog.XP.join);
    out.push(`${card()?.querySelector('.vm-pc-context')?.textContent === `${hrs} hrs on Vice City Nights · level ${hereLevel} there` && card()?.querySelectorAll('.vm-pc-regular').length === Math.min(3, rec.regulars.length) && card()?.querySelector('.vm-pc-foot')?.textContent.includes('View profile') ? 'PASS' : 'FAIL'} the card's context hours and regular rows match the record; the footer offers View profile`);
    out.push(`${document.activeElement === h0 && !document.querySelector('.vm-hovercard') ? 'PASS' : 'FAIL'} focus stays on the handle, no server peek stacks`);
    h0.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); // React hears it at the root
    await sleep(100);
    out.push(`${document.activeElement?.closest('.vm-pc-actions') ? 'PASS' : 'FAIL'} Tab moves into the card's footer (its first target — Join them when they're online)`);
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    await sleep(100);
    out.push(`${document.activeElement === h0 && card() ? 'PASS' : 'FAIL'} Shift+Tab returns to the handle, the card stays`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    out.push(`${!card() && document.activeElement === h0 ? 'PASS' : 'FAIL'} Esc closes the card and keeps focus on the handle`);
    h0.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    await sleep(100);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    out.push(`${!card() && document.activeElement === h0 ? 'PASS' : 'FAIL'} Esc from the card's footer closes it and refocuses the handle — without reopening`);
    // your own review carries your card
    const up = document.querySelector('.vm-community .vm-vote-btn.up');
    if (!up.classList.contains('on')) up.click();
    await sleep(100);
    const input = document.querySelector('.vm-cmt-input');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'Identity check review');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(100);
    document.querySelector('.vm-cmt-compose .vm-btn').click();
    await sleep(200);
    const mineHandle = [...document.querySelectorAll('.vm-cmt')].find((c) => c.querySelector('.vm-chip')?.textContent === 'you')?.querySelector('.vm-player-handle');
    out.push(`${mineHandle?.textContent.trim() === 'ViceTest' && mineHandle?.dataset.player === 'me' ? 'PASS' : 'FAIL'} your own review shows your handle (${mineHandle?.textContent.trim()})`);
    up.click(); // withdraw the vote
    const all = JSON.parse(S.getItem('vicem.comments') ?? '{}');
    all['vice-nights'] = (all['vice-nights'] ?? []).filter((c) => c.text !== 'Identity check review');
    S.setItem('vicem.comments', JSON.stringify(all));
    window.dispatchEvent(new Event('vicem:community'));
    await sleep(150);

    // ---- owners: the detail head carries the owner; the list rows carry the
    // facts only (a handle on every row is a mis-click magnet)
    const row = [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Keys Racing League'));
    const owner = ph.ownerOf('keys-racing');
    out.push(`${!row.querySelector('.vm-player-handle') && !/ by /.test(row.querySelector('.vm-srv-sub').textContent) && (row.querySelector('.vm-srv-sub').textContent.match(/·/g) ?? []).length === 3 ? 'PASS' : 'FAIL'} the list row carries the facts only — no owner, no handle (${row.querySelector('.vm-srv-sub').textContent.trim()})`);
    row.click();
    await sleep(700);
    out.push(`${document.querySelector('.vm-detail-owner')?.textContent.includes(owner.handle) && document.querySelector('.vm-detail-owner .vm-player-ava') ? 'PASS' : 'FAIL'} the detail head names the owner, with their tile`);
    // arm the list's own dwell peek (a synthetic mouseover is a real enter
    // to React), then open a card on the head's owner handle — the peek must
    // not stack on top of it
    row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    document.querySelector('.vm-detail-owner .vm-player-handle').focus();
    await sleep(1400);
    out.push(`${!document.querySelector('.vm-hovercard') && !!document.querySelector('.vm-player-card') ? 'PASS' : 'FAIL'} the list's dwell peek stays down while the head's owner card is up`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    out.push(`${!document.querySelector('.vm-player-card') ? 'PASS' : 'FAIL'} Esc closed it`);

    // ---- who's going: the count is the trigger (the first card is live and
    // carries Join, so take the first card that still takes an RSVP)
    await nav('Home');
    await sleep(700);
    // by id, not by position: the strip re-orders as real time passes
    const evCard = [...document.querySelectorAll('.vm-ev-card')].find((c) => c.dataset.flip === 'event-keys-racing-finale' && c.querySelector('.vm-rsvp-btn'));
    const trig = evCard.querySelector('.vm-who-trigger');
    const who = () => document.querySelector('.vm-who-list');
    const wsecs = () => [...(who()?.querySelectorAll('.vm-who-sec') ?? [])].map((s) => s.textContent.trim()).join('|');
    const wrows = () => [...(who()?.querySelectorAll('.vm-who-row .vm-player-handle') ?? [])].map((h) => h.textContent.trim());
    const allBtn = () => who()?.querySelector('.vm-who-all')?.textContent ?? '';
    const wmore = () => who()?.querySelector('.vm-who-more')?.textContent ?? '';
    const pileIds = (c) => [...c.querySelectorAll('.vm-pile-face')].map((f) => f.dataset.player);
    out.push(`${trig && /^\d+ going$/.test(trig.querySelector('.vm-ev-count')?.textContent.trim() ?? '') ? 'PASS' : 'FAIL'} the strip card's going count is a trigger (${trig?.querySelector('.vm-ev-count')?.textContent.trim()})`);
    // the list leads with Friends (the mock seeds three roster players who
    // attend strip events), everyone else behind View all; with no friend
    // going the others are the list at once
    const friends = ph.friends();
    out.push(`${friends.length === 3 && friends.includes('vacay_mike') ? 'PASS' : 'FAIL'} the mock seeds a starter friend list (${friends.join(', ')})`);
    const cardFor = (id) => [...document.querySelectorAll('.vm-ev-card')].find((c) => c.dataset.flip === `event-${id}`);
    const evOf = async (c) => (await window.__vicem.events.all()).find((e) => e.id === c.dataset.flip.slice(6));
    const withMate = cardFor('kelly-cnr-heist'); // vacay_mike is going; the other three are not friends
    const noMate = evCard; // the in-2h finale: rubix and L3on, neither a friend
    out.push(`${pileIds(withMate)[0] === 'vacay_mike' && !pileIds(withMate).includes('me') ? 'PASS' : 'FAIL'} a card with a friend going leads its pile with the friend (${pileIds(withMate).join(', ')})`);
    out.push(`${pileIds(noMate).length >= 2 && pileIds(noMate).every((id) => !friends.includes(id)) ? 'PASS' : 'FAIL'} a card with no friend going shows the crowd (${pileIds(noMate).join(', ')})`);
    const countOf = (c) => +c.querySelector('.vm-ev-count').textContent.replace(/\D/g, ''); // the poll's snapshot — ev.all() is live and the sim ticks
    const g1 = countOf(withMate);
    const others1 = (await evOf(withMate)).goingPlayers.length - 1;
    withMate.querySelector('.vm-who-trigger').focus();
    await sleep(250);
    out.push(`${wsecs() === 'Friends' && wrows().join() === 'vacay_mike' && allBtn() === `View all · ${g1 - 1} others` ? 'PASS' : 'FAIL'} focus opens who's going: Friends leads, everyone else folded behind View all (${wsecs()}; ${wrows()}; ${allBtn()})`);
    who().querySelector('.vm-who-all').click();
    await sleep(150);
    out.push(`${wsecs() === 'Friends|Everyone else' && wrows().length === 1 + others1 && wmore() === `+${g1 - 1 - others1} more` && allBtn() === 'Show less' ? 'PASS' : 'FAIL'} View all expands Everyone else in place, the rest as +N more (${wsecs()}; ${wrows().length} rows; ${wmore()}; ${allBtn()})`);
    who().querySelector('.vm-who-all').click();
    await sleep(150);
    out.push(`${wsecs() === 'Friends' && wrows().length === 1 && allBtn().startsWith('View all') ? 'PASS' : 'FAIL'} Show less folds it again (${wsecs()}; ${wrows().length} rows)`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    out.push(`${!who() ? 'PASS' : 'FAIL'} Esc closes the list`);
    document.activeElement?.blur();
    noMate.querySelector('.vm-who-trigger').focus();
    await sleep(250);
    const g0 = countOf(noMate);
    const n0 = (await evOf(noMate)).goingPlayers.length;
    out.push(`${wsecs() === 'No friends going yet' && wrows().length === n0 && wmore() === `+${g0 - n0} more` && !who().querySelector('.vm-who-all') ? 'PASS' : 'FAIL'} with no friend going the others are the list at once (${wsecs()}; ${wrows().join(', ')}; ${wmore()})`);
    document.activeElement?.blur(); // a re-focus must fire a fresh event
    const pileFirst = () => trig.querySelector('.vm-pile-face')?.dataset.player;
    out.push(`${pileFirst() !== 'me' && trig.querySelectorAll('.vm-pile-face').length >= 2 ? 'PASS' : 'FAIL'} the pile beside the count shows the crowd before you are going (${pileFirst()} first)`);
    evCard.querySelector('.vm-rsvp-btn').click();
    await sleep(200);
    document.activeElement?.blur();
    await sleep(50);
    trig.focus();
    await sleep(250);
    out.push(`${wrows()[0] === 'ViceTest' && !!who()?.querySelector('.vm-who-row .vm-who-you') ? 'PASS' : 'FAIL'} after an RSVP you lead the list, marked you`);
    out.push(`${pileFirst() === 'me' && trig.querySelector('.vm-pile-face')?.dataset.tip === 'ViceTest' && wrows()[0] === 'ViceTest' ? 'PASS' : 'FAIL'} and the pile: its first face is you, the list's first row (${pileFirst()})`);
    who().querySelectorAll('.vm-who-row .vm-player-handle')[1].focus();
    await sleep(250);
    out.push(`${document.querySelector('.vm-player-card') && who() ? 'PASS' : 'FAIL'} a row's card opens beside the list`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
    out.push(`${!document.querySelector('.vm-player-card') && !who() ? 'PASS' : 'FAIL'} Esc closes the card and the list`);
    evCard.querySelector('.vm-rsvp-btn').click(); // withdraw
    await sleep(200);

    // ---- the account slot, the menu, the Settings card
    const slot = document.querySelector('.vm-topbar-account');
    // the slot's only svg is the level ring around the tile; no icon stands in for the face
    out.push(`${slot && slot.querySelector('.vm-player-ava') && slot.querySelectorAll('svg').length === 1 && !!slot.querySelector('.vm-avatar-ring > svg') && slot.getAttribute('aria-label') === 'Account · ViceTest' ? 'PASS' : 'FAIL'} the slot is your avatar tile, named for your handle (${slot?.getAttribute('aria-label')})`);
    slot.click();
    await sleep(200);
    const menu = document.querySelector('.vm-account-menu');
    out.push(`${menu && menu.getAttribute('role') === 'menu' && menu.querySelector('.vm-am-handle')?.textContent.includes('ViceTest') && /member since \w{3} \d{4}/.test(menu.querySelector('.vm-am-meta')?.textContent ?? '') && /\d+ sessions/.test(menu.querySelector('.vm-am-stats')?.textContent ?? '') ? 'PASS' : 'FAIL'} the menu opens with your handle, member-since and the derived stats`);
    out.push(`${menu && menu.querySelectorAll('[role=menuitem]').length === 3 ? 'PASS' : 'FAIL'} three items: edit · Profile · Settings`);
    const items = [...menu.querySelectorAll('.vm-am-items [role=menuitem]')];
    items[0].focus();
    items[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await sleep(60);
    out.push(`${document.activeElement === items[1] ? 'PASS' : 'FAIL'} ArrowDown moves Profile → Settings`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    out.push(`${!document.querySelector('.vm-account-menu') && document.activeElement === slot ? 'PASS' : 'FAIL'} Esc closes the menu and refocuses the slot`);
    // the left rail carries it too, above Settings
    const { applyAppearance } = window.__vicem.appearance;
    const settings = window.__vicem.settings.load();
    applyAppearance({ ...settings, nav: 'left' });
    await sleep(400);
    const railLabels = () => [...document.querySelectorAll('.vm-sidebar-foot .vm-nav-item .vm-nav-label')].map((b) => b.textContent.trim()).join();
    out.push(`${document.querySelector('.vm-sidebar-foot .vm-account-rail .vm-player-ava') && railLabels() === 'ViceTest,Settings' ? 'PASS' : 'FAIL'} the left rail carries the account button above Settings (${railLabels()})`);
    applyAppearance(settings);
    await sleep(400);
    // edit → Settings → the Profile card
    document.querySelector('.vm-topbar-account').click();
    await sleep(150);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.trim() === 'edit').click();
    await sleep(500);
    const tabs = [...document.querySelectorAll('.vm-settings-tab')].map((t) => t.textContent.trim());
    out.push(`${document.querySelector('h1')?.textContent === 'Settings' && tabs[0] === 'Profile' && document.querySelector('.vm-settings-tab.on')?.textContent.trim() === 'Profile' ? 'PASS' : 'FAIL'} edit deep-links Settings to the Profile card, first in the list (${tabs.join(' · ')})`);
    const nameInput = document.querySelector('.vm-profile-name');
    out.push(`${nameInput && nameInput.value === 'ViceTest' && nameInput.maxLength === 24 ? 'PASS' : 'FAIL'} the name field holds your handle, capped at 24`);
    nameInput.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(nameInput, '  Vice Test  ');
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    nameInput.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await sleep(200);
    out.push(`${document.querySelector('.vm-topbar-account').getAttribute('aria-label') === 'Account · Vice Test' && document.querySelector('.vm-profile-preview b')?.textContent === 'Vice Test' ? 'PASS' : 'FAIL'} a rename lands in the slot and the preview (trimmed)`);
    out.push(`${document.querySelectorAll('.vm-swatch').length === 12 ? 'PASS' : 'FAIL'} twelve palette swatches`);
    document.querySelectorAll('.vm-swatch')[5].click();
    await sleep(150);
    out.push(`${JSON.parse(S.getItem('vicem.profile')).avatar === 5 && document.querySelector('.vm-profile-preview .vm-player-ava').style.background.includes('rgb(255, 106, 61)') ? 'PASS' : 'FAIL'} a swatch sets the avatar palette (the preview follows)`);
    ph.setHandle('ViceTest');
    ph.setAvatar(3);
    await sleep(100);
    // ---- the profile page
    document.querySelector('.vm-topbar-account').click();
    await sleep(150);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes('Profile')).click();
    await sleep(500);
    const page = document.querySelector('.vm-profile');
    out.push(`${page && page.querySelector('.vm-profile-handle h1')?.textContent === 'ViceTest' && /member since \w{3} \d{4}/.test(page.querySelector('.vm-profile-meta')?.textContent ?? '') && document.querySelector('.vm-topbar-account').classList.contains('active') ? 'PASS' : 'FAIL'} the menu opens your profile page; the slot wears the active ring`);
    const stats = (await ph.me()).stats;
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`; // the page reads as prose: "1 bump"
    out.push(`${page?.querySelector('.vm-profile-stats')?.textContent.replace(/\s+/g, ' ').trim() === `${plural(stats.sessions, 'session')}${plural(stats.servers, 'server')}${plural(stats.reviews, 'review')}${plural(stats.bumps, 'bump')}${stats.going} going${plural(stats.friends, 'friend')}` ? 'PASS' : 'FAIL'} the stats line equals the derived stats (${page?.querySelector('.vm-profile-stats')?.textContent.replace(/\s+/g, ' ').trim()})`);
    const secs = () => [...document.querySelectorAll('.vm-profile h3')].map((h) => h.textContent.replace(/\s*\d+ of \d+ earned$/, '').trim()).join();
    // two columns that stack on their own (the profile deck): the record (achievements,
    // servers, going, bumps, reviews) left; the person (the feed, badges, friends)
    // right; `secs()` reads the DOM, left column first
    out.push(`${secs() === 'Badges,Achievements,Your servers,Your bumps,Friends,Recent activity' ? 'PASS' : 'FAIL'} sections present and ordered, empty ones hidden — a join and a bump so far (${secs()})`);
    S.setItem('vicem.rsvps', JSON.stringify({ 'keys-racing-finale': { at: new Date().toISOString() } }));
    window.dispatchEvent(new Event('vicem:community'));
    await sleep(300);
    out.push(`${secs() === "Badges,Achievements,Your servers,You're going,Your bumps,Friends,Recent activity" ? 'PASS' : 'FAIL'} an RSVP surfaces its section in order (${secs()})`);
    out.push(`${document.querySelectorAll('.vm-profile-servers .vm-srow').length === stats.servers && document.querySelectorAll('.vm-profile-going .vm-p-row').length === 1 && document.querySelectorAll('.vm-profile-bumps .vm-srv-card').length === stats.bumps ? 'PASS' : 'FAIL'} row counts equal the stores`);
    // the page flows in the content scroller (it once pinned itself to the
    // viewport: a long history overflowed the box and nothing scrolled). A
    // long profile reaches its bottom; arriving from a scrolled page starts
    // at the top
    const content = document.querySelector('.vm-content');
    const playedBefore = Object.keys(JSON.parse(S.getItem('vicem.sessionCounts') || '{}'));
    const more = (await ph.list()).slice(0, 14).map((sv) => sv.id);
    for (const id of more) ph.join(id);
    ph.sync();
    await sleep(500);
    const rowsAfter = new Set([...playedBefore, ...more]).size;
    const lastBottom = () => Math.round(document.querySelector('.vm-profile-grid')?.lastElementChild?.getBoundingClientRect().bottom ?? -1);
    out.push(`${content.scrollHeight > content.clientHeight + 200 && document.querySelectorAll('.vm-profile-servers .vm-srow').length === rowsAfter && !document.querySelector('.vm-page-fill.vm-profile') ? 'PASS' : 'FAIL'} a long profile overflows the scroller instead of its box (${content.scrollHeight} over ${content.clientHeight}, ${document.querySelectorAll('.vm-profile-servers .vm-srow').length} rows)`);
    content.scrollTop = 1e6;
    for (let i = 0; i < 30; i++) { const y = content.scrollTop; await sleep(100); if (content.scrollTop === y) break; } // the scroller glides
    out.push(`${content.scrollTop > 0 && content.scrollTop + content.clientHeight >= content.scrollHeight - 2 && lastBottom() <= innerHeight + 1 ? 'PASS' : 'FAIL'} it scrolls to its bottom (scrollTop ${content.scrollTop.toFixed(0)}, the last section's bottom at ${lastBottom()} of ${innerHeight})`);
    content.scrollTop = 0;
    await nav('Servers');
    await sleep(700);
    content.scrollTop = 300;
    await sleep(150);
    const scrolledOnServers = content.scrollTop;
    document.querySelector('.vm-topbar-account').click();
    await sleep(150);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes('Profile')).click();
    await sleep(500);
    out.push(`${scrolledOnServers > 0 && content.scrollTop === 0 && document.querySelector('.vm-profile') ? 'PASS' : 'FAIL'} arriving from a scrolled page, the profile starts at its top (Servers was at ${scrolledOnServers}, now ${content.scrollTop})`);
    // someone else's page — read-only, from a reviewer's card; Back returns with the server selected
    await nav('Servers');
    await sleep(200);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Vice City Nights')).click();
    await sleep(700);
    const rh = document.querySelector('.vm-cmt .vm-player-handle');
    rh.focus({ preventScroll: true }); // a focus that scrolls would trip the card's "any scroll closes it"
    await sleep(200);
    document.querySelector('.vm-pc-foot').click();
    await sleep(500);
    const other = document.querySelector('.vm-profile');
    const osecs = secs();
    out.push(`${other && !other.querySelector('.vm-profile-edit') && !other.querySelector('.vm-profile-stats') && /^(Achievements,)?Regular on(,Owner of)?(,Their reviews)?,Recent activity$/.test(osecs) ? 'PASS' : 'FAIL'} someone else's page is read-only: the record left (Regular on, Owner of, their reviews), their posts as the feed right, no badges, bumps or RSVPs (${osecs})`);
    out.push(`${other?.querySelector('.vm-back')?.textContent.includes('Vice City Nights') ? 'PASS' : 'FAIL'} the back link names the server you came from (${other?.querySelector('.vm-back')?.textContent.trim()})`);
    other.querySelector('.vm-back').click();
    await sleep(700);
    out.push(`${document.querySelector('h1')?.textContent === 'Servers' && document.querySelector('.vm-srv-row.sel')?.textContent.includes('Vice City Nights') ? 'PASS' : 'FAIL'} Back returns to Servers with that server selected`);
    // a clean profile: one honest empty state
    ph.setFriends([]); // a clean profile has no friends either; the seed comes back after the empty-state lines
    ph.reset();
    await sleep(300);
    document.querySelector('.vm-topbar-account').click();
    await sleep(150);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes('Profile')).click();
    await sleep(500);
    out.push(`${document.querySelector('.vm-profile-servers .vm-detail-desc')?.textContent.includes('No servers yet') && secs() === 'Badges,Your servers,Recent activity' ? 'PASS' : 'FAIL'} a clean profile: the badge case, the servers panel's empty state, the feed (${secs()})`);
    document.querySelector('.vm-profile-servers .vm-link').click();
    await sleep(400);
    out.push(`${document.querySelector('h1')?.textContent === 'Servers' ? 'PASS' : 'FAIL'} its link goes to Servers`);
    ph.setFriends(['vacay_mike', 'noor', 'sofiar']); // the seed, back for the next check
    await sleep(200);
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    restore();
  }
  return out;
})()
