// The staff side of the creator program: the review queue — the three waiting, a
// decline that needs its reason, the words reaching the applicant, an approval —
// and the launch tool (a roster handle becomes a creator with a listed server the
// record owns); the waiting dot on Create; the view-as row of a dev build. Through
// the handle and the screens. Headless 9224 ONLY; the suite's scratch store.
(async () => {
  const C = window.__vicem?.creator;
  const out = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!C) return ['FAIL the creator handle is missing (data/creatorBackend.ts, the seam)'];
  const nav = (label) => document.querySelector(`.vm-topbar-item[title="${label}"], .vm-nav-item[title="${label}"]`);
  const setVal = async (el, v) => {
    el.focus();
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(120);
  };
  const fieldOf = (root, label) => [...root.querySelectorAll('.vm-form-field')].find((f) => f.querySelector('.vm-form-label')?.textContent.trim() === label);
  const btn = (root, re) => [...root.querySelectorAll('button')].find((b) => re.test(b.textContent.trim()));
  const queue = () => [...document.querySelectorAll('.vm-cs-review')];
  const staff = () => document.querySelector('.vm-cs-staff');
  const grant = () => document.querySelector('.vm-cs-grant');
  const dot = () => document.querySelector('.vm-topbar-item[title="Create"] .vm-nav-dot, .vm-nav-item[title="Create"] .vm-nav-dot');
  try {
    C.reset();
    nav('Home').click();
    await sleep(300);
    nav('Create').click();
    for (let i = 0; i < 30 && !staff(); i++) await sleep(100);
    await sleep(300);
    out.push(`${queue().length === 3 && /3 waiting/.test(staff()?.querySelector('.vm-section-sub')?.textContent ?? '') ? 'PASS' : 'FAIL'} the queue opens with three waiting (${staff()?.querySelector('.vm-section-sub')?.textContent?.trim()})`);
    out.push(`${queue().every((q) => q.querySelector('.vm-player-handle')) ? 'PASS' : 'FAIL'} each applicant is a real player handle (${queue().map((q) => q.querySelector('.vm-player-handle')?.textContent.trim()).join(' · ')})`);
    out.push(`${/Drift Hermandad/.test(queue()[0]?.textContent ?? '') && /When they applied: 81 h · 300 days · clean/.test(queue()[0]?.textContent ?? '') ? 'PASS' : 'FAIL'} newest first, with how the three stood (${queue()[0]?.querySelector('.vm-cs-review-pitch b')?.textContent})`);
    btn(queue()[0], /^Decline$/).click();
    await sleep(300);
    out.push(`${/Say why/.test(staff()?.querySelector('.vm-form-err')?.textContent ?? '') && queue().length === 3 ? 'PASS' : 'FAIL'} a decline without its reason is refused (${staff()?.querySelector('.vm-form-err')?.textContent?.trim()})`);
    await setVal(queue()[0].querySelector('input'), 'We need servers with an active team first.');
    btn(queue()[0], /^Decline$/).click();
    for (let i = 0; i < 20 && queue().length === 3; i++) await sleep(100);
    out.push(`${queue().length === 2 && /We need servers with an active team first\./.test(document.querySelector('.vm-cs-decided')?.textContent ?? '') ? 'PASS' : 'FAIL'} declined with the reason: off the queue, into Decided`);
    btn(queue()[0], /^Approve$/).click();
    for (let i = 0; i < 20 && queue().length === 2; i++) await sleep(100);
    out.push(`${queue().length === 1 && document.querySelectorAll('.vm-cs-decided li').length === 2 ? 'PASS' : 'FAIL'} approved: off the queue, into Decided (${document.querySelectorAll('.vm-cs-decided li').length})`);
    const apps = await C.backend.applications();
    out.push(`${apps.find((a) => a.state === 'approved')?.playerId === 'noor' ? 'PASS' : 'FAIL'} and on the record (${apps.find((a) => a.state === 'approved')?.playerId})`);
    // the launch tool
    btn(staff(), /^New creator$/).click();
    for (let i = 0; i < 20 && !grant(); i++) await sleep(100);
    out.push(`${!!grant() ? 'PASS' : 'FAIL'} New creator opens the launch form`);
    await setVal(fieldOf(grant(), 'Who').querySelector('input'), 'va');
    for (let i = 0; i < 20 && !grant()?.querySelector('.vm-cs-suggest-item'); i++) await sleep(100);
    out.push(`${[...grant().querySelectorAll('.vm-cs-suggest-item')].some((b) => b.textContent.trim() === 'vacay_mike') ? 'PASS' : 'FAIL'} typing a handle brings the roster up (${[...grant().querySelectorAll('.vm-cs-suggest-item')].map((b) => b.textContent.trim()).join(' · ')})`);
    grant().querySelector('.vm-cs-suggest-item').click();
    await setVal(fieldOf(grant(), 'Name').querySelector('input'), 'Lowside Cruise');
    await setVal(fieldOf(grant(), 'Server address').querySelector('input'), 'lowside.example.com');
    grant().querySelector('button[type="submit"]').click();
    for (let i = 0; i < 20 && grant(); i++) await sleep(100);
    const listed = (await C.list()).find((x) => x.name === 'Lowside Cruise');
    out.push(`${!grant() && listed?.owner?.handle === 'vacay_mike' && listed?.host === 'lowside.example.com' && listed?.port === 30120 ? 'PASS' : 'FAIL'} the launch tool: a creator with a listed first server (${listed?.owner?.handle} · ${listed?.host}:${listed?.port})`);
    const them = await C.player('vacay_mike');
    out.push(`${them?.owns?.includes(listed?.id) ? 'PASS' : 'FAIL'} their record owns it (${them?.owns?.join(', ')})`);
    // the waiting dot: a new application lights it while the page is closed, and
    // opening the page clears it (while it is open the player is looking — the
    // page re-marks what it has seen on every change, so no dot is owed then)
    nav('Home').click();
    await sleep(400);
    C.setView('eligible');
    await C.backend.apply({ name: 'Mine At Last', category: 'racing', language: 'en', address: '', pitch: 'My own, at last.' });
    C.setView(null);
    for (let i = 0; i < 20 && !dot(); i++) await sleep(100);
    out.push(`${!!dot() ? 'PASS' : 'FAIL'} a new application lights the dot on Create`);
    await sleep(600);
    out.push(`${!!dot() ? 'PASS' : 'FAIL'} and it stays until the page is opened`);
    nav('Create').click();
    for (let i = 0; i < 20 && dot(); i++) await sleep(100);
    out.push(`${!dot() ? 'PASS' : 'FAIL'} opening the page clears it`);
    // the view-as row (a dev build)
    const viewas = () => document.querySelector('.vm-cs-viewas');
    out.push(`${document.querySelectorAll('.vm-cs-viewas .vm-chip').length === 3 ? 'PASS' : 'FAIL'} the view-as row of a dev build (${document.querySelectorAll('.vm-cs-viewas .vm-chip').length} choices)`);
    btn(viewas(), /plain player/).click();
    for (let i = 0; i < 20 && staff(); i++) await sleep(100);
    out.push(`${!staff() && !!document.querySelector('.vm-cp-card') ? 'PASS' : 'FAIL'} viewed as a plain player: no staff band, the program's card instead`);
    btn(viewas(), /^Yourself$/).click();
    for (let i = 0; i < 20 && !staff(); i++) await sleep(100);
    out.push(`${!!staff() ? 'PASS' : 'FAIL'} back to yourself`);
  } catch (e) {
    out.push(`FAIL the check threw: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    C.reset(); // the queue's seed again
    C.sync();
    nav('Home').click();
    await sleep(300);
    await window.__vicem.store.settled();
  }
  return out;
})()
