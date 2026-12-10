// Events, part 1: the contract + the brain's schedule over the wire, the strip (cards, the
// pile, the paging arrow) and RSVP across three surfaces. Part 2 is
// events-live.js (the reminder, the heat story, the rail fit).
// Headless 9224 only — it writes vicem.rsvps / vicem.favorites and restores.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const out = [];
  const H = 3600000;
  const M = 60000;
  const K_RSVPS = 'vicem.rsvps';
  const K_FAVS = 'vicem.favorites';
  const snap = { rsvps: S.getItem(K_RSVPS), favs: S.getItem(K_FAVS) };
  try {
    const ev = window.__vicem.events;
    // the brain's clock is SERVER state — a check that died mid-slide must
    // not leak into the next one: reset it first, then read
    const now = Date.now() + (await ev.offset(0));
    const all = await ev.all(); // [{ id, serverId, title, tag, startsAt, endsAt, going }]
    const live = all.filter((e) => Date.parse(e.startsAt) <= now && Date.parse(e.endsAt) > now);
    out.push(`${all.length === 9 ? 'PASS' : 'FAIL'} the mock seeds nine events (${all.length})`);
    out.push(`${new Set(all.map((e) => e.serverId)).size === 7 ? 'PASS' : 'FAIL'} across seven servers`);
    out.push(`${live.length === 1 ? 'PASS' : 'FAIL'} exactly one is live at load (${live.length}: ${live[0]?.id})`);
    const soon = all.filter((e) => { const dt = Date.parse(e.startsAt) - now; return dt > 90 * M && dt <= 150 * M; });
    out.push(`${soon.length === 1 ? 'PASS' : 'FAIL'} one starts in about two hours (${soon.map((e) => e.id)})`);
    out.push(`${all.every((e) => ['race', 'rp', 'meetup', 'tournament', 'update'].includes(e.tag) && e.going > 0 && e.title.length > 3 && !!e.endsAt) ? 'PASS' : 'FAIL'} every event has a valid tag, a going count, a title and an end`);
    const ids = all.map((e) => e.id);
    out.push(`${new Set(ids).size === ids.length && ids.every((id) => /^[a-z0-9-]+$/.test(id)) ? 'PASS' : 'FAIL'} ids are unique and stable-shaped`);
    out.push(`${all.some((e) => e.serverId === 'leonida-life') ? 'PASS' : 'FAIL'} one event belongs to the server the mock marks as played (personalization is visible at load)`);

    // ---- pure helpers
    const { fmtWhen, order, state } = ev;
    const mk = (id, startsAt, endsAt) => ({ id, title: id, startsAt, endsAt, tag: 'meetup' });
    const f1 = fmtWhen(mk('x', new Date(now + 2 * H).toISOString()), now);
    out.push(`${f1.text === 'in 2h' && f1.state === 'soon' ? 'PASS' : 'FAIL'} fmtWhen: in 2h (${f1.text}, ${f1.state})`);
    const f2 = fmtWhen(mk('y', new Date(now + 25 * M).toISOString()), now);
    out.push(`${f2.text === 'in 25m' ? 'PASS' : 'FAIL'} fmtWhen: in 25m (${f2.text})`);
    const f3 = fmtWhen(mk('z', new Date(now - 47 * M).toISOString()), now);
    out.push(`${f3.text === 'LIVE NOW' && f3.state === 'live' && f3.endsIn === 73 ? 'PASS' : 'FAIL'} live with the 2h default end (${f3.text}, endsIn ${f3.endsIn})`);
    const f4 = fmtWhen(mk('w', new Date(now + 3 * 24 * H).toISOString()), now);
    out.push(`${/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d\d:\d\d$/.test(f4.text) && f4.state === 'later' ? 'PASS' : 'FAIL'} fmtWhen: three days out reads as a weekday (${f4.text})`);
    const midnight = new Date(now + 3 * 24 * H);
    midnight.setHours(0, 0, 0, 0);
    const f5 = fmtWhen(mk('m', midnight.toISOString()), now);
    out.push(`${/ 00:00$/.test(f5.text) ? 'PASS' : 'FAIL'} fmtWhen: midnight is 00:00, never 24:00 (${f5.text})`);
    const srv = (id) => ({ id });
    const list = [
      { server: srv('a'), event: mk('e1', new Date(now + 5 * H).toISOString()) },
      { server: srv('d'), event: mk('e4', new Date(now + 40 * M).toISOString()) },
      { server: srv('b'), event: mk('e2', new Date(now - 10 * M).toISOString(), new Date(now + 50 * M).toISOString()) },
      { server: srv('c'), event: mk('c1', new Date(now + 30 * M).toISOString()) },
      { server: srv('c'), event: mk('c2', new Date(now + 9 * H).toISOString()) },
    ];
    const ordered = order(list, new Set(['c']), now).map((x) => x.event.id);
    out.push(`${ordered.join() === 'e2,c1,c2,e4,e1' ? 'PASS' : 'FAIL'} order: live first, then yours soonest, then the rest (${ordered})`);
    out.push(`${state(list[2].event, now) === 'live' && state(list[0].event, now) === 'soon' ? 'PASS' : 'FAIL'} state: live / soon`);

    // ---- the strip
    await ev.offset(0);
    await sleep(300);
    const strip = document.querySelector('.vm-events');
    const top = document.querySelector('[data-row="top"]')?.closest('.vm-section');
    out.push(`${strip && top && top.nextElementSibling === strip ? 'PASS' : 'FAIL'} the strip sits directly after Top communities (${strip ? 'rendered' : 'missing'})`);
    const cards = [...document.querySelectorAll('.vm-ev-card')];
    out.push(`${cards.length >= 5 ? 'PASS' : 'FAIL'} renders ${cards.length} event cards`);
    out.push(`${getComputedStyle(document.querySelector('.vm-events-row')).overflowX === 'auto' ? 'PASS' : 'FAIL'} the row scrolls sideways`);
    out.push(`${cards[0]?.querySelector('.vm-ev-when')?.textContent === 'LIVE NOW' && !cards[0]?.querySelector('.vm-rsvp-btn') && cards[0]?.querySelector('.vm-ev-join')?.textContent === 'Join' ? 'PASS' : 'FAIL'} the live event leads and carries Join`);
    // a played server's event outranks a stranger's sooner one (the ordering
    // rule) — so find the in-2h card wherever personalization put it
    const soonCard = cards.find((c) => c.querySelector('.vm-ev-when')?.textContent === 'in 2h');
    out.push(`${soonCard ? 'PASS' : 'FAIL'} the in-2h event reads in 2h (${cards.map((c) => c.querySelector('.vm-ev-when')?.textContent).join(' | ')})`);
    out.push(`${cards.every((c) => c.querySelector('.vm-microlabel') && c.querySelector('.vm-cover-media img') && c.querySelector('.vm-ev-going')) ? 'PASS' : 'FAIL'} every card has a tag, a cover and a going count`);
    // the pile: a bare count is nobody — the list's first faces (the wire's
    // 2–4 attendees, capped at 3) sit left of the count, 20px circles each
    // stepping 9 device px under the one before (whole device px at any
    // zoom), the first on top, each named (a tooltip), inside the gap between
    // the action and the count without touching either
    const dev = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dev-px')) || 1;
    const shownFaces = (c) => [...c.querySelectorAll('.vm-pile-face')].filter((f) => getComputedStyle(f).display !== 'none' && getComputedStyle(f.parentElement).display !== 'none');
    const piles = cards.map(shownFaces);
    const step = 20 - 9 * dev;
    const stepsOk = piles.every((fs) => fs.every((f, i) => i === 0 || Math.abs(f.getBoundingClientRect().left - fs[i - 1].getBoundingClientRect().left - step) < 0.6));
    out.push(`${piles.every((fs) => fs.length >= 2 && fs.length <= 3) && stepsOk && piles.flat().every((f) => Math.abs(f.querySelector('.vm-avatar').getBoundingClientRect().width - 20) < 0.5) ? 'PASS' : 'FAIL'} every card carries the pile beside the count: 2–3 faces of 20px stepping ${step.toFixed(1)}px (${piles.map((fs) => fs.length).join('')})`);
    out.push(`${cards.every((c) => { const fs = [...c.querySelectorAll('.vm-pile-face')]; return fs.every((f, i) => +getComputedStyle(f).zIndex === fs.length - i && f.dataset.player.length > 1 && f.dataset.tip.length > 1 && f.closest('.vm-who-trigger') && f.parentElement.getAttribute('aria-hidden') === 'true'); }) ? 'PASS' : 'FAIL'} the first face is on top, every face is a player with a cursor tip, the pile rides inside the count's trigger and is hidden from assistive tech`);
    const pileClear = cards.map((c) => { const a = c.querySelector('.vm-rsvp-btn, .vm-ev-join').getBoundingClientRect(); const p = c.querySelector('.vm-pile').getBoundingClientRect(); const n = c.querySelector('.vm-ev-count').getBoundingClientRect(); return { before: p.left - a.right, after: n.left - p.right }; });
    out.push(`${pileClear.every((g) => g.before >= 2 && g.after >= 2) ? 'PASS' : 'FAIL'} the pile sits between the action and the count, clear of both (≥ ${Math.min(...pileClear.map((g) => g.before)).toFixed(1)} / ${Math.min(...pileClear.map((g) => g.after)).toFixed(1)}px)`);
    out.push(`${cards.every((c) => c.querySelector('.vm-ev-count') && /^\d+ going$/.test(c.querySelector('.vm-ev-count').textContent.trim())) ? 'PASS' : 'FAIL'} the count itself is its own span reading N going`);
    // narrow cards (the foot is the container): the third face folds, then
    // the whole pile — the count always fits. The row is poked to the widths
    // that produce those feet (the fit re-runs through its ResizeObserver)
    const rowEl = document.querySelector('.vm-events-row');
    const footOf = () => +cards[0].querySelector('.vm-ev-foot').getBoundingClientRect().width.toFixed(1);
    const faceCount = () => cards.map((c) => shownFaces(c).length).join('');
    // the fit re-runs a frame or two after the row resizes (its ResizeObserver);
    // read once --ev-per-view has stopped changing — a stale fit clamps the
    // cards to the 200px floor for a moment and reads as the floor
    const settle = async () => { let last = -1; for (let i = 0; i < 25; i++) { await sleep(120); const n = Number(rowEl.style.getPropertyValue('--ev-per-view')); if (n === last) return n; last = n; } return last; };
    const naturalFaces = faceCount();
    rowEl.style.maxWidth = '1120px';
    await settle();
    out.push(`${faceCount() === '222222222' && footOf() > 185 ? 'PASS' : 'FAIL'} a mid-width row folds the third face (${faceCount()}; foot ${footOf()})`);
    rowEl.style.maxWidth = '1050px';
    await settle();
    out.push(`${cards.every((c) => getComputedStyle(c.querySelector('.vm-pile')).display === 'none' && getComputedStyle(c.querySelector('.vm-ev-count')).display !== 'none') ? 'PASS' : 'FAIL'} at the card floor the pile folds and the count stays (foot ${footOf()})`);
    rowEl.style.maxWidth = '';
    await settle();
    await sleep(300);
    out.push(`${faceCount() === naturalFaces && rowEl.style.maxWidth === '' ? 'PASS' : 'FAIL'} the row's own width brings the pile back (${faceCount()}; foot ${footOf()})`);
    // the top corners are two glass chips on the raw art: white time ink
    // (the live one stays pink), the tag's hue on the same glass — the
    // theme's grey and bare coloured type both vanished over a bright banner
    const alpha = (bg) => { const m = bg.match(/[\d.]+/g) || []; return m.length === 4 ? +m[3] : 1; };
    const lum = (c) => { const [r, g, b] = (c.match(/[\d.]+/g) || []).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const chipOf = (c, sel) => getComputedStyle(c.querySelector(sel));
    const whenH = cards.map((c) => c.querySelector('.vm-ev-when').getBoundingClientRect().height);
    const tagH = cards.map((c) => c.querySelector('.vm-ev-tag').getBoundingClientRect().height);
    out.push(`${cards.every((c, i) => alpha(chipOf(c, '.vm-ev-when').backgroundColor) >= 0.7 && alpha(chipOf(c, '.vm-ev-tag').backgroundColor) >= 0.7 && Math.abs(whenH[i] - tagH[i]) < 0.5) ? 'PASS' : 'FAIL'} both top corners are the same dark glass chip (${whenH[0].toFixed(1)}px / ${tagH[0].toFixed(1)}px, glass ${chipOf(cards[0], '.vm-ev-tag').backgroundColor})`);
    const notLive = cards.filter((c) => !c.querySelector('.vm-ev-when.live'));
    const liveCard = cards.find((c) => c.querySelector('.vm-ev-when.live'));
    out.push(`${notLive.length > 0 && notLive.every((c) => chipOf(c, '.vm-ev-when').color === 'rgb(255, 255, 255)') && liveCard && chipOf(liveCard, '.vm-ev-when').color !== 'rgb(255, 255, 255)' ? 'PASS' : 'FAIL'} the time chip is white on every card but the live one (${notLive[0] ? chipOf(notLive[0], '.vm-ev-when').color : '-'} / ${liveCard ? chipOf(liveCard, '.vm-ev-when').color : '-'})`);
    out.push(`${cards.every((c) => lum(chipOf(c, '.vm-ev-tag').color) >= 100) ? 'PASS' : 'FAIL'} every tag reads on its glass (${[...new Set(cards.map((c) => `${c.querySelector('.vm-ev-tag').textContent}:${chipOf(c, '.vm-ev-tag').color}`))].join(' | ')})`);
    out.push(`${document.querySelector('.vm-events .vm-section-title')?.textContent === 'Events' && !!document.querySelector('[data-row="events"]') ? 'PASS' : 'FAIL'} the section is titled Events and carries its row id`);

    // ---- the card is a cover card at strip size: art edge to edge, the
    // foot in one fixed place, the row exactly full, arrows instead of a bar
    const row = document.querySelector('.vm-events-row');
    const rr = row.getBoundingClientRect();
    const cardRects = cards.map((c) => c.getBoundingClientRect());
    const perView = Number(row.style.getPropertyValue('--ev-per-view')) || 0;
    out.push(`${cards.every((c) => c.classList.contains('vm-cover-card')) ? 'PASS' : 'FAIL'} every event card carries the cover-card grammar`);
    out.push(`${cards.every((c) => { const m = c.querySelector('.vm-cover-media').getBoundingClientRect(); const b = c.getBoundingClientRect(); return m.width >= b.width - 6 && m.height >= b.height - 6; }) ? 'PASS' : 'FAIL'} the art spans each card edge to edge`);
    const footGaps = cards.map((c) => c.getBoundingClientRect().bottom - c.querySelector('.vm-ev-foot').getBoundingClientRect().bottom);
    const countGaps = cards.map((c) => c.getBoundingClientRect().right - c.querySelector('.vm-ev-going').getBoundingClientRect().right);
    const btnGaps = cards.map((c) => c.querySelector('.vm-rsvp-btn, .vm-ev-join').getBoundingClientRect().left - c.getBoundingClientRect().left);
    const spread = (xs) => Math.max(...xs) - Math.min(...xs);
    out.push(`${spread(footGaps) < 0.5 && spread(countGaps) < 0.5 && spread(btnGaps) < 0.5 ? 'PASS' : 'FAIL'} the action sits bottom-left and the count bottom-right at the same spot on every card (foot ${spread(footGaps).toFixed(2)}, count ${spread(countGaps).toFixed(2)}, action ${spread(btnGaps).toFixed(2)})`);
    out.push(`${footGaps[0] > 8 && footGaps[0] < 14 && countGaps[0] > 8 && countGaps[0] < 14 ? 'PASS' : 'FAIL'} both hug the card's bottom-right corner (${footGaps[0].toFixed(1)} / ${countGaps[0].toFixed(1)})`);
    out.push(`${perView >= 2 && Math.abs(cardRects[perView - 1].right - rr.right) < 1 && (cards.length <= perView || cardRects[perView].left >= rr.right - 0.5) ? 'PASS' : 'FAIL'} ${perView} cards span the row exactly (no gap, no sliver: ${cardRects[perView - 1].right.toFixed(1)} vs ${rr.right.toFixed(1)})`);
    // scrollbar-width lands in Chrome 121; older Chromium hides it through
    // ::-webkit-scrollbar — assert the effect (no bar taking space) either way
    const sbw = getComputedStyle(row).scrollbarWidth;
    out.push(`${(sbw === undefined || sbw === 'none') && row.offsetHeight - row.clientHeight === 0 ? 'PASS' : 'FAIL'} the native scrollbar is gone (${sbw})`);
    const arrows = () => [...document.querySelectorAll('.vm-ev-arrow')];
    const off = (b) => b.classList.contains('off');
    const firstAligned = () => { const f = cards.find((c) => c.getBoundingClientRect().left >= rr.left - 1); return !!f && Math.abs(f.getBoundingClientRect().left - rr.left) < 1.5; };
    // an arrow with nothing beyond it folds away through a transition (max-width, margin, opacity, scale) — [hidden] popped it in and out mid-sweep
    const folds = (b) => { const t = getComputedStyle(b).transitionProperty; return /max-width/.test(t) && /opacity/.test(t) && /transform/.test(t); };
    const back = (b) => b.classList.contains('back');
    // two glyphs in one box: the shown one is the one not squeezed to nothing
    // (transform none at rest — crisp; a transform under the zoom resamples)
    const glyphs = (b) => [...b.querySelectorAll('.vm-ev-glyph')];
    const scaleOf = (g) => { const t = getComputedStyle(g).transform; return t === 'none' ? 1 : new DOMMatrix(t).a; };
    const shownGlyph = (b) => glyphs(b).find((g) => Math.abs(scaleOf(g)) > 0.001);
    const turns = (b) => glyphs(b).length === 2 && glyphs(b).every((g) => /transform/.test(getComputedStyle(g).transitionProperty));
    const R = 'm8.5 5 7 7-7 7';
    const L = 'm15.5 5-7 7 7 7';
    const crisp = (b) => { const g = shownGlyph(b); return !!g && getComputedStyle(g).transform === 'none' && g.querySelector('path')?.getAttribute('d') === (back(b) ? L : R) && glyphs(b).filter((x) => Math.abs(scaleOf(x)) > 0.001).length === 1; };
    const atEnd = () => row.scrollLeft >= row.scrollWidth - row.clientWidth - 1;
    const pageSize = (el) => { const card = el.querySelector('.vm-ev-card'); const gap = parseFloat(getComputedStyle(el).columnGap) || 0; return (parseFloat(getComputedStyle(card).width) + gap) * (Number(el.style.getPropertyValue('--ev-per-view')) || 1); };
    // one button at the right end: › while there is more to the right, the
    // SAME box turned over at the end (the glyph mirrors — one chevron path,
    // never two icons swapping). A left-end arrow exists only on a row longer
    // than two pages; on this one (nine seeds at 5 per view) a page reaches
    // the end, so it must stay folded the whole way
    out.push(`${arrows().length === 2 && arrows().every(folds) && arrows().every(turns) && arrows().every(crisp) && off(arrows()[0]) && !off(arrows()[1]) && !back(arrows()[1]) && arrows()[1].getAttribute('aria-label') === 'More events' && row.scrollWidth > row.clientWidth && parseFloat(getComputedStyle(arrows()[0]).maxWidth) === 0 && getComputedStyle(arrows()[0]).opacity === '0' && arrows()[0].tabIndex === -1 ? 'PASS' : 'FAIL'} at the start one arrow exists, pointing right (the left one folded away, out of the tab order; each button shows one untransformed › over a squeezed ‹)`);
    // the sweep is ours (sweepScroll): scrollBy(smooth) was cancelled by ANY layout in the row — the hovered card's lift — and Chromium jumped it to the target. Poke that layout mid-ride (a card's top offset, no pointer needed) and sample: the ride must still be in flight after it; the left arrow must not unfold
    const start = row.scrollLeft;
    arrows()[1].click();
    await sleep(60);
    const poke = cards[Math.floor(perView / 2)];
    poke.style.top = '-2px';
    const snapMid = getComputedStyle(row).scrollSnapType;
    const ride = [];
    const fold = [];
    for (let i = 0; i < 5; i++) { await sleep(60); ride.push(row.scrollLeft); fold.push(parseFloat(getComputedStyle(arrows()[0]).maxWidth)); }
    poke.style.top = '';
    // the turn: once the ride lands at the end the › squeezes to nothing and
    // the ‹ grows from nothing — sampled mid-way
    const turn = [];
    for (let i = 0; i < 12; i++) { await sleep(35); const [gr, gl] = glyphs(arrows()[1]).map(scaleOf); if ((gr > 0.05 && gr < 0.95) || (gl > 0.05 && gl < 0.95)) turn.push(`${gr.toFixed(2)}/${gl.toFixed(2)}`); }
    await sleep(400);
    const landed = row.scrollLeft;
    out.push(`${snapMid === 'none' && ride.some((s) => s > start + 1 && s < landed - 1) ? 'PASS' : 'FAIL'} the sweep rides through a layout in the row instead of jumping (snap ${snapMid}; ${start.toFixed(0)} → ${ride.map((s) => s.toFixed(0)).join(' ')} → ${landed.toFixed(0)})`);
    out.push(`${fold.every((w) => w === 0) && off(arrows()[0]) ? 'PASS' : 'FAIL'} no second arrow unfolds on a two-page row (${fold.map((w) => w.toFixed(1)).join(' ')})`);
    out.push(`${turn.length > 0 ? 'PASS' : 'FAIL'} the glyph turns over in place — › ${turn.length ? turn.join(' ') : 'never sampled mid-turn'}`);
    out.push(`${getComputedStyle(row).scrollSnapType === 'x mandatory' && row.style.scrollSnapType === '' && Math.abs(row.scrollLeft - landed) < 0.5 ? 'PASS' : 'FAIL'} the ride lands on its target with snap restored and nothing re-snaps (${row.scrollLeft.toFixed(1)}, ${getComputedStyle(row).scrollSnapType})`);
    out.push(`${!off(arrows()[1]) && back(arrows()[1]) && crisp(arrows()[1]) && arrows()[1].getAttribute('aria-label') === 'Earlier events' && off(arrows()[0]) && atEnd() && row.scrollLeft > 1 && firstAligned() ? 'PASS' : 'FAIL'} at the end the same button is the way back — flipped, named Earlier events, no second arrow, the row on a card edge (${row.scrollLeft.toFixed(0)} / ${(row.scrollWidth - row.clientWidth).toFixed(0)})`);
    out.push(`${back(arrows()[1]) === atEnd() ? 'PASS' : 'FAIL'} the button is flipped exactly while the row is at its end`);
    arrows()[1].click();
    await sleep(900);
    out.push(`${!back(arrows()[1]) && crisp(arrows()[1]) && !off(arrows()[1]) && off(arrows()[0]) && row.scrollLeft <= 1 ? 'PASS' : 'FAIL'} the way back returns to the start in one click and the button turns forward again (${row.scrollLeft.toFixed(0)})`);
    // a row longer than two pages (poked narrow: two cards per view → four
    // pages): here both ends have content at once, so the left-end arrow
    // exists exactly then — one page in, gone again at either end
    row.style.maxWidth = '560px';
    await sleep(500);
    const longMax = row.scrollWidth - row.clientWidth;
    out.push(`${longMax > 2 * pageSize(row) && off(arrows()[0]) && !back(arrows()[1]) ? 'PASS' : 'FAIL'} a four-page row starts with the one forward arrow (${longMax.toFixed(0)}px over, page ${pageSize(row).toFixed(0)})`);
    arrows()[1].click();
    await sleep(900);
    out.push(`${!off(arrows()[0]) && !off(arrows()[1]) && !back(arrows()[1]) && row.scrollLeft > 1 && !atEnd() ? 'PASS' : 'FAIL'} one page in, both arrows exist (${row.scrollLeft.toFixed(0)})`);
    for (let i = 0; i < 12 && !back(arrows()[1]); i++) { arrows()[1].click(); await sleep(900); }
    out.push(`${back(arrows()[1]) && off(arrows()[0]) && atEnd() ? 'PASS' : 'FAIL'} at the far end the left arrow folds and the one button is the way back (${row.scrollLeft.toFixed(0)} / ${longMax.toFixed(0)})`);
    arrows()[1].click();
    await sleep(900);
    const midPos = row.scrollLeft;
    out.push(`${!off(arrows()[0]) && !back(arrows()[1]) ? 'PASS' : 'FAIL'} a page back from the end, both exist again (${midPos.toFixed(0)})`);
    arrows()[0].click();
    await sleep(900);
    out.push(`${row.scrollLeft < midPos - 1 ? 'PASS' : 'FAIL'} the left arrow pages back too (${row.scrollLeft.toFixed(0)})`);
    row.style.maxWidth = '';
    row.scrollLeft = 0;
    await sleep(600);
    out.push(`${off(arrows()[0]) && !back(arrows()[1]) && !off(arrows()[1]) && row.scrollLeft <= 1 && row.style.maxWidth === '' ? 'PASS' : 'FAIL'} the row's own width, back at the start: the one forward arrow (${row.scrollLeft.toFixed(0)})`);
    // the generation clock slid 8 days BACK → every event has ended → the
    // section renders nothing (a negative offset ages the events)
    await ev.offset(-8 * 24 * H);
    for (let i = 0; i < 130 && document.querySelector('.vm-events'); i++) await sleep(100); // the 10s poll re-stamps
    out.push(`${!document.querySelector('.vm-events') ? 'PASS' : 'FAIL'} past every end the strip renders nothing`);
    await ev.offset(0);
    for (let i = 0; i < 130 && !document.querySelector('.vm-events'); i++) await sleep(100);

    // ---- RSVP across three surfaces (starts from empty stores)
    S.removeItem(K_RSVPS);
    window.dispatchEvent(new Event('vicem:community'));
    await sleep(200);
    const nav = (t) => [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === t)?.click();
    const cardOf = (chip) => [...document.querySelectorAll('.vm-ev-card')].find((c) => c.querySelector('.vm-ev-when')?.textContent === chip);
    const target = cardOf('in 2h');
    const count0 = +target.querySelector('.vm-ev-going').textContent.replace(/\D/g, '');
    // the words: no French — the button says what tapping does, in the verb
    // every other surface already uses, and the text fits the fixed width
    const rsvpBtns = [...document.querySelectorAll('.vm-ev-card .vm-rsvp-btn')];
    out.push(`${rsvpBtns.length > 0 && rsvpBtns.every((b) => b.textContent === "I'm going" && b.scrollWidth <= b.clientWidth) && ![...document.querySelectorAll('.vm-ev-card, .vm-ev-row, .vm-going')].some((e) => /RSVP/.test(e.textContent)) ? 'PASS' : 'FAIL'} the action reads I'm going on every strip card and nothing says RSVP`);
    // the tap animates — the check slides in, the rail's block rises, the
    // rail glides under it. Sampled between the ends (the headless paints
    // ~25 fps, so a value AT N ms can legitimately still be the start)
    const btnW0 = target.querySelector('.vm-rsvp-btn').getBoundingClientRect().width;
    const newsTop0 = document.querySelector('[data-flip="rail-news"]').getBoundingClientRect().top;
    target.querySelector('.vm-rsvp-btn').click();
    const mid = { check: false, going: false, news: false };
    for (let i = 0; i < 5; i++) {
      await sleep(50);
      const chk = document.querySelector('.vm-rsvp-btn.on .vm-rsvp-check');
      const going = document.querySelector('.vm-going');
      const news = document.querySelector('[data-flip="rail-news"]');
      if (chk) { const mw = parseFloat(getComputedStyle(chk).maxWidth); if (mw > 0.5 && mw < 23.5) mid.check = true; }
      if (going) { const y = new DOMMatrix(getComputedStyle(going).transform).m42; if (y > 0.05 && y < 5.95) mid.going = true; }
      if (news) { const y = new DOMMatrix(getComputedStyle(news).transform).m42; if (y < -0.05) mid.news = true; }
    }
    out.push(`${mid.check ? 'PASS' : 'FAIL'} the check slides in rather than popping`);
    out.push(`${mid.going ? 'PASS' : 'FAIL'} the rail's You are going block rises in`);
    out.push(`${mid.news ? 'PASS' : 'FAIL'} the rail glides under it instead of jumping`);
    await sleep(400);
    const target2 = cardOf('in 2h');
    out.push(`${target2.querySelector('.vm-rsvp-btn').classList.contains('on') && target2.querySelector('.vm-rsvp-btn').textContent === 'Going' ? 'PASS' : 'FAIL'} RSVP turns the button into Going`);
    out.push(`${+target2.querySelector('.vm-ev-going').textContent.replace(/\D/g, '') === count0 + 1 ? 'PASS' : 'FAIL'} the going count includes you (${count0} → ${target2.querySelector('.vm-ev-going').textContent})`);
    out.push(`${Math.abs(target2.querySelector('.vm-rsvp-btn').getBoundingClientRect().width - btnW0) < 0.5 ? 'PASS' : 'FAIL'} the button keeps its width across the tap (${btnW0.toFixed(1)} → ${target2.querySelector('.vm-rsvp-btn').getBoundingClientRect().width.toFixed(1)})`);
    // the pile leads with you once you're going — the same order the list shows
    // (its size is the row's: a narrow card folds the third face)
    const myHandle = JSON.parse(S.getItem('vicem.profile') || '{}').handle;
    const maxFaces = Math.max(...[...document.querySelectorAll('.vm-ev-card')].map((c) => shownFaces(c).length));
    out.push(`${target2.querySelector('.vm-pile-face')?.dataset.player === 'me' && target2.querySelector('.vm-pile-face')?.dataset.tip === myHandle && shownFaces(target2).length === maxFaces ? 'PASS' : 'FAIL'} after the tap you are the pile's first face (${target2.querySelector('.vm-pile-face')?.dataset.tip} of ${shownFaces(target2).length})`);
    const stored = JSON.parse(S.getItem(K_RSVPS) || '{}');
    out.push(`${Object.values(stored).some((v) => !!v.at) ? 'PASS' : 'FAIL'} vicem.rsvps is written with a timestamp`);
    const railRows = () => [...document.querySelectorAll('.vm-going-row')];
    out.push(`${railRows().length === 1 && railRows()[0].textContent.includes(target2.querySelector('.vm-ev-title').textContent) ? 'PASS' : 'FAIL'} the rail shows a You are going list with the event (${railRows().length} rows)`);
    out.push(`${document.querySelector('[data-flip="rail-news"]').getBoundingClientRect().top > newsTop0 + 40 ? 'PASS' : 'FAIL'} the rail's news block settled below it (${newsTop0.toFixed(0)} → ${document.querySelector('[data-flip="rail-news"]').getBoundingClientRect().top.toFixed(0)})`);
    // the going state is a check in the row's corner — nothing squeezed
    // into the row, nothing poking out of the rail's frame
    const railRow = railRows()[0];
    const rail = document.querySelector('.vm-home-rail');
    const ck = railRow?.querySelector('.vm-going-check')?.getBoundingClientRect();
    const rrb = railRow?.getBoundingClientRect();
    out.push(`${!!ck && !railRow.querySelector('.vm-rsvp-btn') && ck.right <= rrb.right && ck.top >= rrb.top && ck.left >= rrb.right - 32 ? 'PASS' : 'FAIL'} the going state is a check in the row's top-right corner`);
    // the title and the meta line are blocks that ellipsize short of that
    // corner — the other rail rows' grammar. (They were spans: an inline box
    // cannot clip, so a long title ran under the check.) Prove it with a
    // title far past the row's width.
    const name = railRow.querySelector('.vm-srv-card-name');
    const meta = railRow.querySelector('.vm-srv-card-meta');
    const savedTitle = name.textContent;
    name.textContent = 'A title far too long for a rail row, which used to run all the way under the corner check';
    const nameR = name.getBoundingClientRect();
    const metaR = meta.getBoundingClientRect();
    out.push(`${getComputedStyle(name).display === 'block' && name.scrollWidth > name.clientWidth + 1 && nameR.right <= ck.left - 6 && metaR.right <= ck.left - 6 ? 'PASS' : 'FAIL'} a long title ends in an ellipsis before the corner check (name ${name.scrollWidth}/${name.clientWidth}px, right ${nameR.right.toFixed(1)} / meta ${metaR.right.toFixed(1)} vs check ${ck.left.toFixed(1)})`);
    name.textContent = savedTitle;
    out.push(`${rail.scrollWidth <= rail.clientWidth + 1 && railRow.scrollWidth <= railRow.clientWidth + 1 ? 'PASS' : 'FAIL'} the row stays inside the rail's frame (rail ${rail.scrollWidth}/${rail.clientWidth}, row ${railRow.scrollWidth}/${railRow.clientWidth})`);
    // the rail's order: Friends online (when a friend is on) leads, You're going is next — never below the news
    const railHead = document.querySelector('.vm-home-rail');
    const goingIdx = [...railHead.children].findIndex((c) => c.classList.contains('vm-going'));
    out.push(`${goingIdx === 0 || (goingIdx === 1 && railHead.firstElementChild.classList.contains('vm-friends')) ? 'PASS' : 'FAIL'} it is the rail's first slot after Friends online (${[...railHead.children].map((c) => c.className).join(' ')})`);
    // the server card on the Servers page shows the same state
    nav('Servers');
    await sleep(500);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Keys Racing')).click();
    await sleep(700);
    const rows = [...document.querySelectorAll('.vm-ev-row')];
    const goingRow = rows.find((r) => r.querySelector('.vm-rsvp-btn.on'));
    out.push(`${rows.length >= 2 && goingRow && goingRow.textContent.includes('Season 3 finale') ? 'PASS' : 'FAIL'} the server card lists its upcoming events with your Going state (${rows.length} rows)`);
    out.push(`${document.querySelector('.vm-events-block .vm-detail-label')?.textContent === 'Upcoming events' ? 'PASS' : 'FAIL'} under an Upcoming events label`);
    // the row inside the card: beside the community column the about column
    // is ~400px, so the row is the two-line rail grammar (title over
    // tag · when · going, the action at the meta line's end) and the title
    // reads in full; a wide card keeps one line. Either way the column holds
    // its content — a nowrap single line sizes the column's auto
    // track to 450px inside 375px, and the gallery banner paints over the
    // community column (servers-card sweeps every server for that)
    const about = document.querySelector('.vm-detail-about');
    const r0 = rows[0];
    const t0 = r0.querySelector('.vm-ev-row-title');
    const tR = t0.getBoundingClientRect();
    const rowR = r0.getBoundingClientRect();
    const btnR = r0.querySelector('.vm-rsvp-btn, .vm-ev-join').getBoundingClientRect();
    const whenR = r0.querySelector('.vm-ev-when').getBoundingClientRect();
    const narrow = about.getBoundingClientRect().width < 520;
    const disp = getComputedStyle(r0).display;
    const grammar = narrow
      ? disp === 'grid' && tR.bottom <= whenR.top + 1 && tR.right >= rowR.right - 10 // title over the meta, spanning the row
      : disp === 'flex' && Math.abs(tR.top + tR.height / 2 - whenR.top - whenR.height / 2) <= 2; // one line, centred
    out.push(`${grammar ? 'PASS' : 'FAIL'} the card row's grammar follows the column width (${Math.round(about.getBoundingClientRect().width)}px column → ${disp})`);
    out.push(`${t0.scrollWidth <= t0.clientWidth + 1 && (narrow ? tR.bottom <= btnR.top + 1 : tR.right <= btnR.left) && Math.abs(btnR.right - (rowR.right - 9)) <= 1 ? 'PASS' : 'FAIL'} the mock titles read in full, clear of the action (title ${t0.scrollWidth}/${t0.clientWidth}px)`);
    goingRow.querySelector('.vm-rsvp-btn').click();
    await sleep(150);
    out.push(`${![...document.querySelectorAll('.vm-ev-row .vm-rsvp-btn')].some((b) => b.classList.contains('on')) && Object.keys(JSON.parse(S.getItem(K_RSVPS) || '{}')).length === 0 ? 'PASS' : 'FAIL'} withdrawing from the card clears the store`);
    nav('Home');
    await sleep(600);
    out.push(`${railRows().length === 0 && !document.querySelector('.vm-going') ? 'PASS' : 'FAIL'} the rail list is gone when you have no RSVPs`);
    // starring a server lifts its events up the strip. The list re-renders as
    // the query answers, so the row is re-read every time and the star's `.on`
    // is waited for — a click on a row the list is about to replace is lost
    const starBtn = () => [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Vice City Nights'))?.querySelector('.vm-star');
    const arcIndex = () => [...document.querySelectorAll('.vm-ev-card .vm-ev-title')].findIndex((t) => t.textContent.includes('Marcus Vale'));
    const setStar = async (on) => {
      nav('Servers');
      for (let i = 0; i < 40 && !starBtn()?.isConnected; i++) await sleep(100);
      await sleep(400);
      for (let i = 0; i < 20 && starBtn()?.classList.contains('on') !== on; i++) {
        starBtn()?.click();
        await sleep(200);
      }
      return `row ${!!starBtn()} on ${starBtn()?.classList.contains('on')} favs ${(S.getItem(K_FAVS) ?? '').replace(/"/g, '')}`;
    };
    await setStar(false);
    nav('Home'); await sleep(600);
    const idx0 = arcIndex();
    const starState = await setStar(true);
    nav('Home'); await sleep(600);
    const idx1 = arcIndex();
    out.push(`${idx1 < idx0 && idx1 >= 1 ? 'PASS' : 'FAIL'} starring a server lifts its events up the strip (index ${idx0} → ${idx1}; ${starState}; ${[...document.querySelectorAll('.vm-ev-card')].map((c) => (c.getAttribute('data-flip') || '').replace('event-', '')).join(' ')})`);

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
