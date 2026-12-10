// The creator program — first its rules through the handle (window.__vicem.creator:
// data/creatorProgram.ts, pure), then, in the parts appended below, the whole road
// through the backend and the screens. Headless 9224 ONLY; it runs on the suite's
// scratch store. Slices are appended before the `finally`.
(async () => {
  const C = window.__vicem?.creator;
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!C) return ['FAIL the creator handle is missing (data/creatorBackend.ts, the seam)'];
  const R = C.rules;
  try {
    const P = R.PROGRAM;
    out.push(`${P.minHours === 20 && P.minAccountDays === 30 && P.maxServers === 3 && P.pitchMax === 300 ? 'PASS' : 'FAIL'} the program's numbers, in one place (${P.minHours} h · ${P.minAccountDays} days · ${P.maxServers} servers)`);
    const c = R.conditionsOf({ hoursPlayed: 14, accountDays: 41, banned: false });
    out.push(`${c.length === 3 && c[0].met === false && c[1].met === true && c[2].met === true ? 'PASS' : 'FAIL'} the three conditions judge hours, account age and standing (${JSON.stringify(c.map((x) => x.met))})`);
    out.push(`${c[0].text === '20 hours played' && c[0].now === '14 h' && c[1].now === '41 days' && c[2].now === 'clean' ? 'PASS' : 'FAIL'} each condition says what is true now (${c.map((x) => x.now).join(' · ')})`);
    const banned = R.conditionsOf({ hoursPlayed: 40, accountDays: 41, banned: true });
    out.push(`${banned.every((x, i) => x.met === (i === 2 ? false : true)) && banned[2].now === 'banned' ? 'PASS' : 'FAIL'} a ban fails the third condition, whatever the hours`);
    const who = (extra) => R.standingOf({ isCreator: false, creatorSince: null, application: null, facts: { hoursPlayed: 40, accountDays: 41, banned: false }, servers: 0, ...extra });
    out.push(`${who({}).canApply === true ? 'PASS' : 'FAIL'} a player who meets the three may apply`);
    out.push(`${who({ facts: { hoursPlayed: 4, accountDays: 41, banned: false } }).canApply === false ? 'PASS' : 'FAIL'} one condition short: no`);
    out.push(`${who({ application: { state: 'inReview' } }).canApply === false && who({ application: { state: 'declined' } }).canApply === true ? 'PASS' : 'FAIL'} an application in review blocks a second; a declined one does not`);
    out.push(`${who({ isCreator: true, creatorSince: 'x' }).canApply === false ? 'PASS' : 'FAIL'} a creator does not apply again`);
    const whole = { name: 'Vice Nights', category: 'freeroam', language: 'en', address: 'play.example.com', pitch: 'Cars, meets, no drama.' };
    out.push(`${R.checkApplication(whole) === null ? 'PASS' : 'FAIL'} a whole application passes`);
    out.push(`${/name/.test(R.checkApplication({ ...whole, name: 'V' })) && /address/.test(R.checkApplication({ ...whole, address: 'nope' })) && /Tell players/.test(R.checkApplication({ ...whole, pitch: ' ' })) ? 'PASS' : 'FAIL'} a short name, a wrong address and an empty pitch each say which (${R.checkApplication({ ...whole, name: 'V' })})`);
    const draft = { ...R.blankDraft(), name: 'Vice Nights', category: 'freeroam', address: 'play.example.com', maxPlayers: 64 };
    out.push(`${R.checkDraft(draft) === null ? 'PASS' : 'FAIL'} a whole server form passes`);
    out.push(`${/address/.test(R.checkDraft({ ...draft, address: '' })) && /16 to 500/.test(R.checkDraft({ ...draft, maxPlayers: 4 })) ? 'PASS' : 'FAIL'} no address and a cap of 4 are refused in words (${R.checkDraft({ ...draft, maxPlayers: 4 })})`);
    out.push(`${R.blankDraft({ name: 'X', maxPlayers: 100 }).maxPlayers === 100 && R.blankDraft().facts.ageRating === 'everyone' ? 'PASS' : 'FAIL'} a blank form carries its defaults, and what it is given`);
    out.push(`${R.serverId('Vice Nights!', new Set()) === 'c-vice-nights' && R.serverId('Vice Nights', new Set(['c-vice-nights'])) === 'c-vice-nights-2' ? 'PASS' : 'FAIL'} a created server's id never collides (${R.serverId('Vice Nights!', new Set())})`);
    const rec = R.serverOf(draft, 'c-vice-nights', { id: 'me', handle: 'Nova' }, '2026-12-10T12:00:00.000Z');
    out.push(`${rec.host === 'play.example.com' && rec.port === 30120 && rec.gamemode === 'freeroam' && rec.owner?.handle === 'Nova' && rec.createdAt === '2026-12-10T12:00:00.000Z' ? 'PASS' : 'FAIL'} the form becomes a server record, the port filled in (${rec.host}:${rec.port})`);
    out.push(`${rec.players === 0 && rec.ping === 0 && rec.hoursPlayed30d === 0 && rec.uptime30d === 0 && rec.downloadMb === 0 ? 'PASS' : 'FAIL'} and nothing is measured yet — players, ping, hours, uptime, pack size all zero`);
    // (added by Task 6's pictures)
    out.push(`${rec.region === '' ? 'PASS' : 'FAIL'} and no region — the masterlist places a server when it first asks it (${rec.region || 'none'})`);
    // ---- the backend: the local mock, through the calls a real one gets
    const B = C.backend;
    const refusal = async (f) => {
      try {
        await f();
        return '';
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    };
    // (`whole` is the rules' part's, above: every part shares this one `try`)
    C.reset();
    let s = await B.standing();
    out.push(`${s.isCreator === false && s.application === null && s.canApply === false ? 'PASS' : 'FAIL'} a fresh player is no creator and may not apply yet (${s.conditions.map((x) => x.now).join(' · ')})`);
    const why1 = await refusal(() => B.apply({ ...whole, name: 'V' }));
    out.push(`${/name/.test(why1) ? 'PASS' : 'FAIL'} an application that is not whole is refused, in words (${why1})`);
    const why2 = await refusal(() => B.apply(whole));
    out.push(`${/not met yet/.test(why2) ? 'PASS' : 'FAIL'} and so is one from a player who does not qualify (${why2})`);
    C.setView('eligible');
    s = await B.standing();
    out.push(`${s.canApply === true && s.conditions.every((x) => x.met) ? 'PASS' : 'FAIL'} an eligible player may apply (a dev build's view-as)`);
    const app = await B.apply(whole);
    out.push(`${app.state === 'inReview' && app.intent.address === 'play.example.com:30120' ? 'PASS' : 'FAIL'} applying: in review, the address with its port (${app.intent.address})`);
    s = await B.standing();
    out.push(`${s.application?.state === 'inReview' && s.canApply === false ? 'PASS' : 'FAIL'} while it is in review there is no applying again`);
    out.push(`${(await refusal(() => B.apply(whole))) !== '' ? 'PASS' : 'FAIL'} and the backend refuses it`);
    out.push(`${(await B.withdraw())?.state === 'withdrawn' && (await B.standing()).canApply === true ? 'PASS' : 'FAIL'} withdrawing takes it back`);
    await B.apply(whole);
    C.setView(null);
    out.push(`${C.isStaff() === true ? 'PASS' : 'FAIL'} the local profile is staff (the owner's install)`);
    const id = (await B.standing()).application.id;
    const why3 = await refusal(() => B.review(id, 'declined', '   '));
    out.push(`${/Say why/.test(why3) ? 'PASS' : 'FAIL'} a decline needs its reason (${why3})`);
    const declined = await B.review(id, 'declined', 'We need servers with an active team first.');
    s = await B.standing();
    out.push(`${declined.state === 'declined' && s.application?.state === 'declined' && s.application.note === 'We need servers with an active team first.' ? 'PASS' : 'FAIL'} declined: the staff's words reach the applicant`);
    out.push(`${R.standingOf({ isCreator: false, creatorSince: null, application: s.application, facts: { hoursPlayed: 40, accountDays: 40, banned: false }, servers: 0 }).canApply === true ? 'PASS' : 'FAIL'} and a declined player who meets the three may apply again`);
    C.setView('eligible');
    const again = await B.apply(whole);
    C.setView(null);
    const approved = await B.review(again.id, 'approved', 'Welcome aboard.');
    s = await B.standing();
    out.push(`${approved.state === 'approved' && s.isCreator === true && s.canApply === false ? 'PASS' : 'FAIL'} approved: a creator`);
    const me = await window.__vicem.players.me();
    out.push(`${me.roles.includes('creator') && me.roles.filter((r) => r === 'creator').length === 1 ? 'PASS' : 'FAIL'} the record says so once — the ribbon follows (${me.roles.join(',')})`);
    const form = (o) => ({ ...R.blankDraft(), address: 'play.example.com', ...o });
    const why4 = await refusal(() => B.createServer(form({ name: 'Vice Nights', address: 'nowhere' })));
    out.push(`${/address/.test(why4) ? 'PASS' : 'FAIL'} a server form that is not whole is refused (${why4})`);
    const first = await B.createServer(form({ name: 'Vice Nights', category: 'freeroam', description: 'Cars and meets.', maxPlayers: 64 }));
    out.push(`${first.id === 'c-vice-nights' && first.record.host === 'play.example.com' && first.record.port === 30120 && first.hidden === false ? 'PASS' : 'FAIL'} a saved form becomes a listed server (${first.id})`);
    out.push(`${(await C.list()).some((x) => x.id === 'c-vice-nights' && x.name === 'Vice Nights') ? 'PASS' : 'FAIL'} and the seam lists it with the rest`);
    const twin = await B.createServer(form({ name: 'Vice Nights', description: 'The late one.' }));
    await B.createServer(form({ name: 'Third Place', address: '10.0.0.4:7777' }));
    out.push(`${twin.id === 'c-vice-nights-2' && (await B.myServers()).length === 3 ? 'PASS' : 'FAIL'} a second of the same name gets its own id; three in all (${twin.id})`);
    out.push(`${/most a creator runs/.test(await refusal(() => B.createServer(form({ name: 'A Fourth' })))) ? 'PASS' : 'FAIL'} a fourth is refused: the limit is three`);
    const edited = await B.updateServer(first.id, { description: 'Cars, meets and a Sunday drive.' });
    out.push(`${edited.record.description === 'Cars, meets and a Sunday drive.' && edited.id === first.id && edited.updatedAt >= edited.createdAt ? 'PASS' : 'FAIL'} editing changes the record, never the id`);
    await B.setServerHidden(first.id, true);
    out.push(`${!(await C.list()).some((x) => x.id === first.id) && (await B.myServers()).some((x) => x.id === first.id && x.hidden) ? 'PASS' : 'FAIL'} hidden: out of the list, still the creator's`);
    await B.setServerHidden(first.id, false);
    out.push(`${(await C.list()).some((x) => x.id === first.id) ? 'PASS' : 'FAIL'} shown again: back in the list`);
    await B.deleteServer(twin.id);
    out.push(`${!(await C.list()).some((x) => x.id === twin.id) && (await B.myServers()).length === 2 ? 'PASS' : 'FAIL'} deleted: gone from both`);
    // ---- the screens: the page
    const nav = (label) => document.querySelector(`.vm-topbar-item[title="${label}"], .vm-nav-item[title="${label}"]`);
    const setVal = async (el, v) => {
      el.focus();
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(120);
    };
    const page = () => document.querySelector('.vm-page-create');
    const fieldOf = (root, label) => [...root.querySelectorAll('.vm-form-field')].find((f) => f.querySelector('.vm-form-label')?.textContent.trim() === label);
    nav('Create').click();
    for (let i = 0; i < 30 && !page(); i++) await sleep(100);
    await sleep(500);
    out.push(`${!!page() && !!document.querySelector('.vm-cs-yours') ? 'PASS' : 'FAIL'} Create is a destination, and a creator lands on their servers`);
    // back to the start: a player who is not there yet
    C.reset();
    for (let i = 0; i < 20 && !document.querySelector('.vm-cp-card'); i++) await sleep(100);
    await sleep(400);
    const card = () => document.querySelector('.vm-cp-card');
    out.push(`${card()?.dataset.state === 'not-yet' && card().querySelectorAll('.vm-cp-cond').length === 3 && !/Apply to become/.test(card().textContent) ? 'PASS' : 'FAIL'} a player who is not there yet sees the three conditions and no way in (${card()?.dataset.state})`);
    out.push(`${card().querySelectorAll('.vm-cp-cond.met').length === (await B.standing()).conditions.filter((x) => x.met).length ? 'PASS' : 'FAIL'} each line ticked as it stands (${[...card().querySelectorAll('.vm-cp-now')].map((x) => x.textContent).join(' · ')})`);
    C.setView('eligible');
    for (let i = 0; i < 20 && card()?.dataset.state !== 'eligible'; i++) await sleep(100);
    out.push(`${card()?.dataset.state === 'eligible' && /Apply to become a creator/.test(card().textContent) ? 'PASS' : 'FAIL'} eligible: the way in shows`);
    [...card().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Apply to become a creator').click();
    for (let i = 0; i < 20 && !card().querySelector('form'); i++) await sleep(100);
    card().querySelector('button[type="submit"]').click();
    await sleep(200);
    out.push(`${/Give your server a name/.test(fieldOf(card(), 'What will you call it?').querySelector('.vm-form-err')?.textContent ?? '') && card().querySelectorAll('.vm-form-field').length === 5 ? 'PASS' : 'FAIL'} the five questions, and an empty one says so under itself`);
    await setVal(fieldOf(card(), 'What will you call it?').querySelector('input'), 'Vice Nights');
    await setVal(fieldOf(card(), 'Do you already have a server?').querySelector('input'), 'play.example.com');
    await setVal(fieldOf(card(), 'Tell players what it is').querySelector('textarea'), 'Cars, meets and no drama.');
    card().querySelector('button[type="submit"]').click();
    for (let i = 0; i < 20 && card()?.dataset.state !== 'inReview'; i++) await sleep(100);
    out.push(`${card()?.dataset.state === 'inReview' && /We have your application/.test(card().textContent) && /Cars, meets and no drama/.test(card().textContent) ? 'PASS' : 'FAIL'} sent: the card holds the application and its pitch (${card()?.dataset.state})`);
    [...card().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Withdraw').click();
    for (let i = 0; i < 20 && card()?.dataset.state === 'inReview'; i++) await sleep(100);
    out.push(`${card()?.dataset.state === 'eligible' ? 'PASS' : 'FAIL'} Withdraw: back to the way in (${card()?.dataset.state})`);
    // once more, then — as staff — declined, and the staff's words read as the applicant
    [...card().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Apply to become a creator').click();
    for (let i = 0; i < 20 && !card().querySelector('form'); i++) await sleep(100);
    await setVal(fieldOf(card(), 'What will you call it?').querySelector('input'), 'Vice Nights');
    await setVal(fieldOf(card(), 'Tell players what it is').querySelector('textarea'), 'Cars, meets and no drama.');
    card().querySelector('button[type="submit"]').click();
    for (let i = 0; i < 20 && card()?.dataset.state !== 'inReview'; i++) await sleep(100);
    C.setView(null);
    await B.review((await B.applications()).find((a) => a.playerId === 'me').id, 'declined', 'We need servers with an active team first.');
    for (let i = 0; i < 20 && card()?.dataset.state !== 'declined'; i++) await sleep(100);
    out.push(`${card()?.dataset.state === 'declined' && /Not this time\. We need servers with an active team first\./.test(card().textContent) && !/Apply again/.test(card().textContent) ? 'PASS' : 'FAIL'} declined: the staff's words, and no way back in while the three are not met (${card()?.dataset.state})`);
    C.setView('eligible');
    for (let i = 0; i < 20 && !/Apply again/.test(card()?.textContent ?? ''); i++) await sleep(100);
    out.push(`${/Apply again/.test(card()?.textContent ?? '') ? 'PASS' : 'FAIL'} eligible again: Apply again shows (${card()?.dataset.state})`);
    C.setView(null);
    // ---- the screens: the dashboard
    C.setView('eligible');
    await B.apply(whole);
    C.setView(null);
    await B.review((await B.applications()).find((a) => a.playerId === 'me').id, 'approved', 'Welcome aboard.');
    for (let i = 0; i < 20 && !document.querySelector('.vm-cs-yours'); i++) await sleep(100);
    await sleep(400);
    const yours = () => document.querySelector('.vm-cs-yours');
    const rows = () => [...document.querySelectorAll('.vm-cs-row')];
    const rowOf = (name) => rows().find((r) => r.textContent.includes(name));
    const btn = (root, re) => [...root.querySelectorAll('button')].find((b) => re.test(b.textContent.trim()));
    const dlg = () => document.querySelector('.vm-cs-dialog');
    const newServer = () => btn(yours(), /^New server$/);
    out.push(`${!!yours()?.querySelector('.vm-empty') && /No server yet/.test(yours().textContent) ? 'PASS' : 'FAIL'} approved: the dashboard, empty at first`);
    newServer().click();
    for (let i = 0; i < 20 && !dlg(); i++) await sleep(100);
    out.push(`${dlg()?.querySelector('h2')?.textContent === 'New server' && dlg().querySelector('input')?.value === 'Vice Nights' ? 'PASS' : 'FAIL'} New server starts from the application (${dlg()?.querySelector('input')?.value})`);
    await setVal(fieldOf(dlg(), 'Server address').querySelector('input'), '');
    dlg().querySelector('button[type="submit"]').click();
    await sleep(200);
    out.push(`${/doesn't look like a server address/.test(fieldOf(dlg(), 'Server address').querySelector('.vm-form-err')?.textContent ?? '') && !!dlg() ? 'PASS' : 'FAIL'} Save with nothing in the address: said under that question, the form stays`);
    await setVal(fieldOf(dlg(), 'Server address').querySelector('input'), 'play.example.com');
    await setVal(fieldOf(dlg(), 'Tell players what it is').querySelector('textarea'), 'Cars, meets and a Sunday meet-up.');
    dlg().querySelector('button[type="submit"]').click();
    for (let i = 0; i < 20 && dlg(); i++) await sleep(100);
    out.push(`${!dlg() && rows().length === 1 && rowOf('Vice Nights')?.dataset.state === 'listed' ? 'PASS' : 'FAIL'} Save: the form closes and the row is there, listed (${rows().length})`);
    // (the design's "honest expectations": the page itself says where a created
    // server lives until a real backend holds it — a dev build's one line)
    out.push(`${/on this device only/.test(yours().textContent) ? 'PASS' : 'FAIL'} and the dashboard says, in one line, where a created server lives until the real backend holds it`);
    out.push(`${/1 of 3/.test(yours().querySelector('.vm-section-sub')?.textContent ?? '') ? 'PASS' : 'FAIL'} the count against the limit (${yours().querySelector('.vm-section-sub')?.textContent})`);
    btn(rowOf('Vice Nights'), /^Edit$/).click();
    for (let i = 0; i < 20 && !dlg(); i++) await sleep(100);
    await setVal(fieldOf(dlg(), 'Tell players what it is').querySelector('textarea'), 'Cars, meets and a Monday meet-up.');
    dlg().querySelector('button[type="submit"]').click();
    for (let i = 0; i < 20 && dlg(); i++) await sleep(100);
    out.push(`${!dlg() && /Monday/.test((await B.myServers())[0].record.description) ? 'PASS' : 'FAIL'} Edit: the form prefilled, the record carries the change (${(await B.myServers())[0].record.description})`);
    btn(rowOf('Vice Nights'), /^Hide$/).click();
    for (let i = 0; i < 20 && rowOf('Vice Nights')?.dataset.state !== 'hidden'; i++) await sleep(100);
    out.push(`${rowOf('Vice Nights').dataset.state === 'hidden' && !(await C.list()).some((x) => x.name === 'Vice Nights') ? 'PASS' : 'FAIL'} Hide: the row says hidden, and the list no longer has it`);
    btn(rowOf('Vice Nights'), /^Show$/).click();
    for (let i = 0; i < 20 && rowOf('Vice Nights')?.dataset.state !== 'listed'; i++) await sleep(100);
    out.push(`${rowOf('Vice Nights').dataset.state === 'listed' && (await C.list()).some((x) => x.name === 'Vice Nights') ? 'PASS' : 'FAIL'} Show: listed again`);
    // the Servers page carries it like any other — and says it is new, never zero
    nav('Servers').click();
    await sleep(500);
    const search = document.querySelector('.vm-search input');
    if (search) await setVal(search, 'Vice Nights');
    await sleep(1800);
    // the row (`.vm-srv-row`, a focusable button-role div — ONE parent up from the
    // ping slot; the plan first guessed two) carries the click that selects it
    const row = () => [...document.querySelectorAll('.vm-srv-ping')].map((p) => p.closest('.vm-srv-row')).find((e) => e?.textContent.includes('Vice Nights'));
    out.push(`${!!row() && /new/.test(row().querySelector('.vm-srv-ping')?.textContent ?? '') ? 'PASS' : 'FAIL'} on the Servers page, found by search, its ping slot says new (${row()?.querySelector('.vm-srv-ping')?.textContent?.trim()})`);
    row()?.click();
    for (let i = 0; i < 20 && !/ms ping/.test(document.querySelector('.vm-detail-stats')?.textContent ?? ''); i++) await sleep(100);
    const stats = [...document.querySelectorAll('.vm-detail-stats b')].map((b) => b.textContent.trim());
    out.push(`${stats.filter((x) => x === '—').length === 4 ? 'PASS' : 'FAIL'} its detail card says — where nothing is measured (${stats.join(' · ')})`);
    // (added by Task 6's pictures) a listed-but-unqueried server has no region
    // yet: nothing prints the empty slot — no doubled separator, no bare chip;
    // a label that waits for a value gets —
    const sub = row().querySelector('.vm-srv-sub')?.textContent ?? '';
    out.push(`${sub.split('·').length === 3 && !/·\s*·/.test(sub) ? 'PASS' : 'FAIL'} no region yet: the row's line closes over it (${sub.trim()})`);
    const regionRule = [...document.querySelectorAll('.vm-rule')].find((r) => /^Region/.test(r.textContent));
    out.push(`${regionRule?.textContent.trim().endsWith('—') ? 'PASS' : 'FAIL'} and its labelled rule says — (${regionRule?.textContent.trim()})`);
    out.push(`${!document.querySelector('.vm-gallery-banner > span') ? 'PASS' : 'FAIL'} the gallery wears no region chip (${document.querySelector('.vm-gallery-banner > span')?.textContent ?? 'none'})`);
    // the peek: the row's menu, its info item
    const rb = row().getBoundingClientRect();
    row().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rb.left + 220, clientY: rb.top + 10 }));
    for (let i = 0; i < 20 && !document.querySelector('.vm-menu'); i++) await sleep(100);
    [...document.querySelectorAll('.vm-menu-item')].find((b) => /info/i.test(b.textContent))?.click();
    for (let i = 0; i < 30 && !document.querySelector('.vm-hovercard'); i++) await sleep(100);
    const peek = document.querySelector('.vm-hovercard');
    out.push(`${peek && /New — nothing measured yet/.test(peek.textContent) && !peek.querySelector('.vm-hc-region') ? 'PASS' : 'FAIL'} its peek says new, and prints no region (${peek?.querySelector('.vm-hc-new')?.textContent ?? 'no peek'})`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await sleep(300);
    if (search) await setVal(search, '');
    // (added by Task 6's pictures) Home: the newest listing is its "New &
    // trending" card — and the footer's count is the list the Servers page shows
    nav('Home').click();
    const coverOf = () => [...document.querySelectorAll('.vm-cover-card')].find((c) => c.querySelector('.vm-cover-name')?.textContent === 'Vice Nights');
    for (let i = 0; i < 60 && !coverOf(); i++) await sleep(100);
    out.push(`${coverOf() && !coverOf().querySelector('.vm-cover-region') && /new$/.test(coverOf().querySelector('.vm-cover-meta')?.textContent.trim() ?? '') ? 'PASS' : 'FAIL'} on Home, its cover card says new and prints no region (${coverOf()?.querySelector('.vm-cover-meta')?.textContent.trim() ?? 'not on the page'})`);
    const foot = document.querySelector('.vm-footer-live')?.textContent ?? '';
    out.push(`${foot.includes(`${(await C.list()).length} servers`) ? 'PASS' : 'FAIL'} the footer counts the list the Servers page shows (${foot.replace(/\s+/g, ' ').trim()})`);
    nav('Create').click();
    for (let i = 0; i < 20 && !yours(); i++) await sleep(100);
    for (const [name, address] of [['Second Sun', 'second.example.com'], ['Third Place', '10.0.0.4:7777']]) {
      newServer().click();
      for (let i = 0; i < 20 && !dlg(); i++) await sleep(100);
      await setVal(fieldOf(dlg(), 'Name').querySelector('input'), name);
      await setVal(fieldOf(dlg(), 'Server address').querySelector('input'), address);
      dlg().querySelector('button[type="submit"]').click();
      for (let i = 0; i < 20 && dlg(); i++) await sleep(100);
    }
    out.push(`${rows().length === 3 && newServer().disabled && /3 is the most/.test(yours().textContent) ? 'PASS' : 'FAIL'} three: the limit — the button gives way (${rows().length})`);
    btn(rowOf('Second Sun'), /^Delete$/).click();
    for (let i = 0; i < 20 && !document.querySelector('.vm-confirm'); i++) await sleep(100);
    out.push(`${/Delete Second Sun\?/.test(document.querySelector('.vm-confirm h2')?.textContent ?? '') && /cannot be undone/.test(document.querySelector('.vm-confirm')?.textContent ?? '') ? 'PASS' : 'FAIL'} Delete asks, in plain words (${document.querySelector('.vm-confirm h2')?.textContent})`);
    btn(document.querySelector('.vm-confirm'), /^Delete$/).click();
    for (let i = 0; i < 20 && rows().length === 3; i++) await sleep(100);
    out.push(`${!document.querySelector('.vm-confirm') && rows().length === 2 && (await B.myServers()).length === 2 ? 'PASS' : 'FAIL'} confirmed: gone (${rows().length})`);
    nav('Home').click();
    // (added by Task 6's pictures) a row under "New & trending" ages its listing
    // in days — one listed today is "1 day old", never "1 days". The stack shows
    // rows only while the tier has three or more leftovers (fewer become cards,
    // which carry no age — and how many seeds are left for the tier follows the
    // live heat ranking): when it shows cards, there is nothing here to read
    for (let i = 0; i < 60 && ![...document.querySelectorAll('.vm-section-title')].some((t) => t.textContent === 'New & trending'); i++) await sleep(100);
    const freshSec = [...document.querySelectorAll('.vm-section')].find((sec) => sec.querySelector('.vm-section-title')?.textContent === 'New & trending');
    const stack = freshSec?.querySelector('.vm-split-stack');
    const aged = [...(stack?.querySelectorAll('.vm-mini') ?? [])].find((m) => /^fresh-c-/.test(m.dataset.flip ?? ''))?.querySelector('.vm-mini-sub')?.textContent;
    const cards = stack?.querySelectorAll('.vm-cover-card').length ?? 0;
    out.push(`${aged !== undefined ? (aged === '1 day old' ? 'PASS' : 'FAIL') : stack && cards && !stack.querySelector('.vm-mini') ? 'SKIP' : 'FAIL'} the day-old listing reads one day old (${aged ?? (stack?.querySelector('.vm-mini') ? 'a listing created here is not among the rows' : cards ? `${cards} card${cards === 1 ? '' : 's'} in the stack — the row that carries an age is not shown` : 'no stack')})`);
  } catch (e) {
    out.push(`FAIL the check threw: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    C.reset(); // the queue's seed again; nothing of this check's stays
    C.sync();
    await window.__vicem.store.settled();
  }
  return out;
})()
