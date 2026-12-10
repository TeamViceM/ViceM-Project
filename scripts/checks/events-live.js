// Events, part 2 (part 1 is events.js): the reminder, the heat story and the
// rail with its first block. Runs from a fresh Home; it writes vicem.rsvps /
// vicem.favorites and restores them.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  await sleep(300);
  const out = [];
  const H = 3600000;
  const M = 60000;
  const K_RSVPS = 'vicem.rsvps';
  const K_FAVS = 'vicem.favorites';
  const snap = { rsvps: S.getItem(K_RSVPS), favs: S.getItem(K_FAVS) };
  try {
    const ev = window.__vicem.events;
    const nav = (t) => [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === t)?.click();
    const cardOf = (chip) => [...document.querySelectorAll('.vm-ev-card')].find((c) => c.querySelector('.vm-ev-when')?.textContent === chip);
    for (let i = 0; i < 130 && !cardOf('in 2h'); i++) await sleep(100);
    // ---- the reminder: age the generation clock so the RSVP'd event is 10 min away
    S.removeItem(K_RSVPS);
    window.dispatchEvent(new Event('vicem:community'));
    await sleep(200);
    // an RSVP can unlock an achievement (Season veteran) — its toast is not the reminder's; count and read reminders only
    const toastCount = () => document.querySelectorAll('.vm-toast:not(.vm-toast-achievement)').length;
    const waitToast = async () => { for (let i = 0; i < 130 && !document.querySelector('.vm-toast:not(.vm-toast-achievement)'); i++) await sleep(100); return document.querySelector('.vm-toast:not(.vm-toast-achievement)')?.textContent ?? ''; };
    cardOf('in 2h').querySelector('.vm-rsvp-btn').click(); // the Season 3 finale, +2h
    await sleep(150);
    const before = toastCount();
    await ev.offset(-110 * M); // now starts in 10 min; the 10s poll re-stamps, the 30s clock tick fires
    const t1 = await waitToast();
    out.push(`${/starts in \d+ min/.test(t1) && t1.includes('Season 3 finale') ? 'PASS' : 'FAIL'} a reminder toast fires inside the 15 minutes (${t1})`);
    out.push(`${toastCount() === before + 1 ? 'PASS' : 'FAIL'} exactly one toast (${toastCount() - before})`);
    out.push(`${Object.values(JSON.parse(S.getItem(K_RSVPS) || '{}')).some((v) => !!v.remindedAt) ? 'PASS' : 'FAIL'} remindedAt is stamped on the RSVP`);
    await ev.offset(-112 * M); // still inside the window, a later tick
    await sleep(1400);
    out.push(`${toastCount() <= before + 1 ? 'PASS' : 'FAIL'} it does not fire again on later ticks (${toastCount() - before})`);
    // opened after the window but still live → "Live now", once
    S.removeItem(K_RSVPS);
    window.dispatchEvent(new Event('vicem:community'));
    await sleep(200);
    await ev.offset(0);
    for (let i = 0; i < 130 && !cardOf('in 2h'); i++) await sleep(100); // the poll restores the schedule
    [...document.querySelectorAll('.vm-ev-card')].find((c) => c.querySelector('.vm-ev-title').textContent.includes('Heist night')).querySelector('.vm-rsvp-btn').click();
    await sleep(150);
    const before2 = toastCount();
    await ev.offset(-(30 * 60 + 10) * M); // the heist (+30h) started 10 min ago → live
    const t2 = await waitToast();
    out.push(`${/^Live now — Heist night/.test(t2) ? 'PASS' : 'FAIL'} opened while it is already live → Live now, once (${t2})`);
    out.push(`${toastCount() <= before2 + 1 ? 'PASS' : 'FAIL'} and nothing else fired (${toastCount() - before2})`);
    // past the end → pruned, gone from the rail
    await ev.offset(-(30 * 60 + 130) * M); // the heist ended 10 min ago
    for (let i = 0; i < 130 && document.querySelector('.vm-going-row'); i++) await sleep(100);
    out.push(`${!document.querySelector('.vm-going-row') && Object.keys(JSON.parse(S.getItem(K_RSVPS) || '{}')).length === 0 ? 'PASS' : 'FAIL'} past the end the RSVP is pruned and the rail row is gone`);
    await ev.offset(0);
    for (let i = 0; i < 130 && !cardOf('in 2h'); i++) await sleep(100);

    // ---- heat: a live event pulls a crowd, deterministically (two ticks).
    // Measured on a FRESH live event with headroom: the cruise has been live
    // since load and its server sits at its cap by now; the heist (Kelly
    // County, 143/200, not live at any earlier point of this check) went live
    // 30s ago at this offset. Liveness is judged on the REAL clock — the one
    // the UI and the sim both read. (The offset is in ms.)
    // start from the brain's seed (Kelly County 143/200, no surge of its own
    // rolling), then slide the heist LIVE — it started a minute ago — and
    // measure two ticks. (An offset of −30½ MINUTES would leave the heist
    // hours away, and the check would pass on a leftover surge from the
    // previous section, which the brain does not keep once the event is not live.)
    await fetch(`${window.__vicem.serveUrl}/v1/dev/reset`, { method: 'POST' });
    await ev.offset(-(30 * 60 + 1) * M);
    const liveEv = (await ev.all()).find((e) => e.id === 'kelly-cnr-heist'); // the cruise is live at this offset too — and capped
    const a = await ev.players(liveEv.serverId);
    await sleep(9000);
    const b = await ev.players(liveEv.serverId);
    out.push(`${b.players >= a.players + 4 ? 'PASS' : 'FAIL'} a live event pulls a crowd (${liveEv.title.slice(0, 24)}: ${a.players} → ${b.players} over two ticks)`);
    // the strip's first card is the live one (the Home poll re-stamps — wait for it)
    const chips = () => [...document.querySelectorAll('.vm-ev-when')].map((c) => c.textContent);
    for (let i = 0; i < 60 && chips()[0] !== 'LIVE NOW'; i++) await sleep(100);
    out.push(`${chips()[0] === 'LIVE NOW' ? 'PASS' : 'FAIL'} the live card still leads (${chips().slice(0, 3).join(' | ')})`);
    await ev.offset(0);
    for (let i = 0; i < 130 && !cardOf('in 2h'); i++) await sleep(100);

    // ---- the rail still fits with its new first block
    S.removeItem(K_RSVPS);
    window.dispatchEvent(new Event('vicem:community'));
    await sleep(200);
    cardOf('in 2h').querySelector('.vm-rsvp-btn').click();
    await sleep(400);
    const railEl = document.querySelector('.vm-home-rail');
    const content = document.querySelector('.vm-content');
    out.push(`${railEl.getBoundingClientRect().bottom <= content.getBoundingClientRect().bottom + 1 ? 'PASS' : 'FAIL'} the rail (with You are going on top) ends where the visible area does (${Math.round(railEl.getBoundingClientRect().bottom)} ≤ ${Math.round(content.getBoundingClientRect().bottom)})`);
    // the corner check is the withdraw toggle: the block leaves behind a
    // fading ghost (one — its rows ride along inside it) and the store empties
    document.querySelector('.vm-going-check').click();
    await sleep(60);
    const liveRows = () => [...document.querySelectorAll('.vm-going-row')].filter((r) => !r.closest('.flip-ghost')).length;
    // the strip's own cards may be mid-FLIP here (the clock slide re-ordered
    // them) — count the GOING block's ghost, not every ghost on the page
    out.push(`${document.querySelector('.flip-ghost.vm-going') && liveRows() === 0 ? 'PASS' : 'FAIL'} withdrawing from the corner check removes the block behind one fading ghost (${document.querySelectorAll('.flip-ghost').length} on the page, rows left ${liveRows()})`);
    await sleep(400);
    out.push(`${!document.querySelector('.vm-going') && !document.querySelector('.flip-ghost.vm-going') && Object.keys(JSON.parse(S.getItem(K_RSVPS) || '{}')).length === 0 ? 'PASS' : 'FAIL'} the ghost is gone and the store is empty`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    for (const [k, v] of [[K_RSVPS, snap.rsvps], [K_FAVS, snap.favs]]) {
      if (v === null) S.removeItem(k);
      else S.setItem(k, v);
    }
    await window.__vicem.events.offset(0);
    window.dispatchEvent(new Event('vicem:community'));
  }
  return out;
})()
