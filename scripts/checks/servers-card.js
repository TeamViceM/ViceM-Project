// The wide Servers page and its server card: the page is full-width with the
// list hugging the left edge, the card takes the rest; the gallery leads the
// about column (16:9 banner, 4 thumbs + "+N"), the community column sits
// beside it with comments visible without scrolling the card; highlights,
// activity band, rules rows, facts tiles and your history all render; the
// side column leads with bumps, every review carries its verdict. Then a REAL
// session (join rehearsal), a review posted and removed, and a sweep of every
// server's card for column leaks — run in a throwaway profile. Run at 1536x775 (the 125% layout of a 1920 window):
//   python scripts/cdp.py --size 1536x775 --eval "$(cat scripts/checks/servers-card.js)"
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)

  // wait for the app (a fresh --goto is still mounting), then take the LIVE
  // store — window.__vicem (a bare import() would be a second module instance
  // under Vite's ?t= stamps)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const { applyAppearance } = window.__vicem.appearance;
  const { load: loadSettings } = window.__vicem.settings;
  const orig = loadSettings();
  const out = [];
  const q = (sel) => document.querySelector(sel);
  const rect = (el) => el.getBoundingClientRect();
  const r2 = (v) => Math.round(v * 100) / 100;
  try {
    applyAppearance({ ...orig, nav: 'top', uiScale: 100 });
    await sleep(400);
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers').click();
    await sleep(600);
    const row = [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Leonida Life'));
    row.click();
    await sleep(800);
    const content = q('.vm-content');
    const list = q('.vm-srv-list');
    const col = q('.vm-detail-col');
    const card = q('.vm-detail');
    const body = q('.vm-detail-body');
    const about = q('.vm-detail-about');
    const side = q('.vm-detail-side');
    const banner = q('.vm-gallery-banner');
    const cr = rect(content);
    // the banner's clip is float-precise: the hover zoom makes the <img> a
    // composited layer, and `overflow: hidden` alone is an INTEGER scissor
    // there — at 125% the box sits on fractions and the half-blended right
    // column snapped to fully covered (a 1px line) as the box jumped (a shake)
    out.push(`${/inset\(0(?:px)? round/.test(getComputedStyle(banner).clipPath) && getComputedStyle(banner).overflow === 'hidden' ? 'PASS' : 'FAIL'} the banner clips with a float-precise clip-path over the overflow fallback (${getComputedStyle(banner).clipPath})`);
    // the hover zoom is tweened on the MAIN thread: no CSS transition on the
    // picture (a transitioned transform is composited for the ride and demoted
    // at the end — the picture snapped a pixel sideways every time the hover
    // ended at 125%), and the computed transform reads intermediate values
    // while the pointer is on it (a compositor animation reports the end at once)
    const bimg = banner.querySelector('img');
    const tr = getComputedStyle(bimg);
    out.push(`${tr.transitionDuration === '0s' && tr.willChange === 'auto' && tr.transform === 'none' ? 'PASS' : 'FAIL'} the picture has no CSS transition, no will-change and no transform at rest (${tr.transitionDuration}, ${tr.willChange}, ${tr.transform})`);
    banner.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' }));
    const mid = [];
    for (let i = 0; i < 6; i++) {
      await sleep(40);
      const m = new DOMMatrix(getComputedStyle(banner.querySelector('img')).transform);
      mid.push(+m.a.toFixed(4));
    }
    await sleep(200); // the tween is 320ms; the samples above are the ride
    const end = +new DOMMatrix(getComputedStyle(banner.querySelector('img')).transform).a.toFixed(4);
    out.push(`${mid.some((a) => a > 1.001 && a < 1.0149) && end === 1.015 ? 'PASS' : 'FAIL'} the zoom is a main-thread tween — intermediate scales read while hovering (${mid.join(' ')} → ${end})`);
    banner.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false, pointerType: 'mouse' }));
    await sleep(450);
    out.push(`${getComputedStyle(banner.querySelector('img')).transform === 'none' && banner.querySelector('img').style.transform === '' ? 'PASS' : 'FAIL'} leaving brings the picture back to no transform at all`);
    out.push(`${q('.vm-page').classList.contains('vm-page-wide') ? 'PASS' : 'FAIL'} the page is full-width`);
    const headJoin = q('.vm-detail-head .vm-detail-join');
    out.push(`${headJoin && headJoin.textContent.includes('Join server') && !q('.vm-join-dock') ? 'PASS' : 'FAIL'} Join lives in the card head, no separate dock (${headJoin?.textContent.trim()})`);
    // the head: avatar | title (+ the star riding it) | join. The button is
    // pinned to the card's right edge; its status comes and goes on its LEFT
    const headR = rect(q('.vm-detail-head'));
    const starR = rect(q('.vm-detail-star'));
    const titleR = rect(q('.vm-detail-name-text'));
    const joinR = rect(headJoin);
    out.push(`${starR.left >= titleR.right - 1 && Math.abs(starR.top + starR.height / 2 - (titleR.top + titleR.height / 2)) <= 2 ? 'PASS' : 'FAIL'} the favorite star rides the title`);
    out.push(`${Math.abs(joinR.right - headR.right) <= 1 ? 'PASS' : 'FAIL'} the join button is pinned to the card's right edge (x ${Math.round(joinR.right)})`);
    out.push(`${Math.abs(rect(list).left - (cr.left + 24)) < 2 ? 'PASS' : 'FAIL'} the list hugs the left edge (x ${Math.round(rect(list).left)})`);
    out.push(`${rect(list).width > 650 && rect(list).width <= 760 ? 'PASS' : 'FAIL'} list keeps its width (${Math.round(rect(list).width)}px)`);
    out.push(`${rect(col).width >= 700 ? 'PASS' : 'FAIL'} the card takes the rest (${Math.round(rect(col).width)}px)`);
    // the scrollbar gutter sits between the card and the padding — compare
    // against the toolbar, which shares the content box
    out.push(`${Math.abs(rect(col).right - rect(q('.vm-servers-toolbar')).right) < 2 ? 'PASS' : 'FAIL'} the card reaches the right edge (x ${Math.round(rect(col).right)})`);
    out.push(`${getComputedStyle(body).gridTemplateColumns.split(' ').length === 2 ? 'PASS' : 'FAIL'} two columns on a wide card (${getComputedStyle(body).gridTemplateColumns})`);
    out.push(`${Math.round(rect(side).width) === 300 ? 'PASS' : 'FAIL'} the community column is 300px (${Math.round(rect(side).width)})`);
    out.push(`${Math.abs(rect(side).top - rect(about).top) < 2 ? 'PASS' : 'FAIL'} community column starts beside the gallery, not below it`);
    out.push(`${Math.abs(rect(about).left - rect(col).left - 23) < 3 ? 'PASS' : 'FAIL'} the gallery leads the about column (banner x ${Math.round(rect(about).left)})`);
    const br = rect(banner);
    out.push(`${Math.abs(r2(br.width / br.height) - 1.778) < 0.02 ? 'PASS' : 'FAIL'} banner is 16:9 (${Math.round(br.width)}x${Math.round(br.height)})`);
    out.push(`${rect(banner).width > 340 ? 'PASS' : 'FAIL'} banner is bigger than the old pane strip (${Math.round(br.width)}px wide)`);
    const thumbs = [...document.querySelectorAll('.vm-gallery-thumb')];
    out.push(`${thumbs.length === 4 && q('.vm-gallery-thumb.more b')?.textContent === '+3' ? 'PASS' : 'FAIL'} 4 thumbs with a +3 tile (${thumbs.length}, ${q('.vm-gallery-thumb.more b')?.textContent})`);
    const src0 = q('.vm-gallery-banner img').getAttribute('src');
    thumbs[1].click();
    await sleep(150);
    out.push(`${q('.vm-gallery-banner img').getAttribute('src') !== src0 && thumbs[1].getAttribute('aria-pressed') === 'true' && thumbs[1].classList.contains('on') ? 'PASS' : 'FAIL'} a thumb click swaps the banner and takes the seam`);
    out.push(`${getComputedStyle(thumbs[1], '::after').height === '2px' ? 'PASS' : 'FAIL'} the selected thumb wears the sunset seam`);
    thumbs[0].click();
    await sleep(100);
    // the side column: bumps LEAD (the live number + the one button a player
    // came for), the rating follows, the reviews take the rest
    const cardR = rect(card);
    const bumpBtn = q('.vm-detail-side .vm-bump-btn');
    const bumpBtnR = rect(bumpBtn);
    const cmts = rect(q('.vm-cmts'));
    const sideSections = [...document.querySelectorAll('.vm-detail-side > div')].map((d) => d.querySelector('.vm-detail-label')?.textContent.trim().slice(0, 7));
    out.push(`${sideSections[0]?.startsWith('Bumps') && sideSections[1]?.startsWith('Rating') && sideSections[2]?.startsWith('Communi') ? 'PASS' : 'FAIL'} bumps → rating → community (${sideSections.join(' · ')})`);
    out.push(`${bumpBtnR.bottom < cardR.bottom && bumpBtnR.top < cmts.top && /Bump/.test(bumpBtn.textContent) ? 'PASS' : 'FAIL'} the bump button is labelled and inside the card's first screen`);
    out.push(`${cmts.top > 0 ? 'PASS' : 'FAIL'} reviews render under the rating (top ${Math.round(cmts.top - cardR.top)} of ${Math.round(cardR.height)} at rest — the card grows to the whole side once pinned)`);
    // every review leads with its verdict, and a thread shows both sides
    const verdicts = [...document.querySelectorAll('.vm-cmt-verdict')];
    const ups = verdicts.filter((v) => v.classList.contains('up')).length;
    out.push(`${verdicts.length >= 6 && ups >= 2 && verdicts.length - ups >= 2 && [...document.querySelectorAll('.vm-cmt')].every((c) => c.querySelector('.vm-cmt-verdict')) ? 'PASS' : 'FAIL'} ${verdicts.length} reviews, each with its verdict (${ups} recommend · ${verdicts.length - ups} don't)`);
    out.push(`${rect(col).bottom <= cr.bottom - parseFloat(getComputedStyle(content).paddingBottom) + 1 ? 'PASS' : 'FAIL'} the card ends where the content box does (nothing hidden below)`);
    out.push(`${q('.vm-highlights li')?.textContent.trim().length > 10 && document.querySelectorAll('.vm-highlights li').length >= 3 ? 'PASS' : 'FAIL'} owner highlights render (${document.querySelectorAll('.vm-highlights li').length})`);
    const act = q('.vm-activity');
    out.push(`${act && act.querySelectorAll('.vm-activity-stats b').length === 3 && q('.vm-activity-chart polyline') && /rising|falling|flat/.test(q('.vm-activity-trend').className) ? 'PASS' : 'FAIL'} live activity band: now / peak / average + chart + trend (${q('.vm-activity-trend').textContent.trim()})`);
    out.push(`${document.querySelectorAll('.vm-rule').length === 7 && q('.vm-rule.req dd').textContent.includes('Required') ? 'PASS' : 'FAIL'} rules rows (${document.querySelectorAll('.vm-rule').length}) with requirements flagged`);
    out.push(`${document.querySelectorAll('.vm-detail-stats > div').length === 6 ? 'PASS' : 'FAIL'} six fact tiles`);
    out.push(`${q('.vm-history .vm-btn')?.textContent.includes('Jump back in') ? 'PASS' : 'FAIL'} your history block with a jump back in (seeded lastPlayed)`);
    // a real session: join rehearsal through the head's button — probed mid-flight
    // (the status must sit between the title and the button, never over
    // anything) and once connected (the rate prompt takes the status slot)
    const id = 'leonida-life';
    const before = JSON.parse(S.getItem('vicem.sessionCounts') ?? '{}')[id] ?? 0;
    headJoin.click();
    await sleep(1600);
    const status = q('.vm-detail-head .vm-join-state');
    const statusR = status ? rect(status) : null;
    const idR = () => rect(q('.vm-detail-id'));
    out.push(`${status && /Downloading assets/.test(status.textContent) && statusR.right <= rect(headJoin).left && statusR.left >= idR().right - 1 ? 'PASS' : 'FAIL'} in flight: the state line + bar sit left of the button (${status?.textContent.trim()})`);
    out.push(`${headJoin.disabled && Math.abs(rect(headJoin).left - joinR.left) <= 1 && /Join server/.test(headJoin.textContent) ? 'PASS' : 'FAIL'} the button stays put and locked while the join runs`);
    await sleep(4700);
    const prompt = q('.vm-detail-head .vm-rate-prompt');
    out.push(`${prompt && rect(prompt).right <= rect(headJoin).left && rect(prompt).left >= idR().right - 1 && /Connected/.test(headJoin.textContent) ? 'PASS' : 'FAIL'} connected: the rate prompt takes the status slot, the button reads Connected`);
    await sleep(2700);
    const after = JSON.parse(S.getItem('vicem.sessionCounts') ?? '{}')[id] ?? 0;
    out.push(`${after === before + 1 ? 'PASS' : 'FAIL'} a join rehearsal counts a session (${before} → ${after})`);
    const hist = q('.vm-history-stats')?.textContent ?? '';
    out.push(`${new RegExp(`${after}\s*session`).test(hist) && /last joined/.test(hist) ? 'PASS' : 'FAIL'} the history shows ${after} session + last joined (${hist.trim()})`);
    // a review carries its verdict: the session unlocked the vote — pick 👍,
    // type, post; your review leads with Recommended. Without a verdict the
    // post waits. Cleans its own review/vote up so reruns don't stack.
    const upBtn = q('.vm-community .vm-vote-btn.up');
    if (!upBtn.classList.contains('on')) upBtn.click();
    await sleep(100);
    const REVIEW = 'Check rehearsal review';
    const input = q('.vm-cmt-input');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, REVIEW);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(100);
    q('.vm-cmt-compose .vm-btn').click();
    await sleep(150);
    const mineCmt = q('.vm-cmts .vm-cmt');
    out.push(`${/ViceTest|Player/.test(mineCmt.querySelector('.vm-player-handle')?.textContent ?? '') && mineCmt.querySelector('.vm-chip')?.textContent === 'you' && mineCmt.querySelector('.vm-cmt-verdict.up') && mineCmt.querySelector('p').textContent === REVIEW ? 'PASS' : 'FAIL'} your review posts with your handle and verdict (${mineCmt.querySelector('.vm-player-handle')?.textContent.trim()} · ${mineCmt.querySelector('.vm-cmt-verdict')?.textContent.trim()})`);
    upBtn.click(); // withdraw the vote
    await sleep(100);
    out.push(`${q('.vm-cmt-compose .vm-btn').disabled && /needs a verdict/.test(q('.vm-community').textContent) ? 'PASS' : 'FAIL'} no verdict → no post, and the hint says why`);
    const all = JSON.parse(S.getItem('vicem.comments') ?? '{}');
    all[id] = (all[id] ?? []).filter((c) => c.text !== REVIEW);
    S.setItem('vicem.comments', JSON.stringify(all));
    window.dispatchEvent(new Event('vicem:community'));
    // narrow: the card folds to one column (1280 CSS px), hides under 1080 —
    // the window can't be resized from here, so this is the container logic
    // exercised by the computed rule only
    out.push(`SKIP narrow card / hidden card: resize with --size 1280x775 and --size 1000x775`);
    // every server's card keeps its two columns to themselves: the about
    // column is a grid, and an implicit `auto` track grows to the widest
    // item's min-content — a nowrap events row (tag · when · title · going ·
    // RSVP) pushed the whole column 50px under the community column, gallery
    // banner and all. Sweep every row; the events servers are the ones that
    // leak.
    const leaks = [];
    let withEvents = 0;
    const rowsAll = [...document.querySelectorAll('.vm-srv-row')];
    for (const r of rowsAll) {
      r.click();
      await sleep(350);
      const ab = q('.vm-detail-about');
      const sd = q('.vm-detail-side');
      const bn = q('.vm-gallery-banner');
      const ev = q('.vm-ev-rows');
      const evN = document.querySelectorAll('.vm-ev-row').length;
      if (evN) withEvents++;
      const over = (el) => (el ? Math.round((rect(el).right - rect(ab).right) * 10) / 10 : 0);
      const bad = [];
      if (ab.scrollWidth > ab.clientWidth + 1) bad.push(`about scrolls ${ab.scrollWidth}/${ab.clientWidth}`);
      if (sd.scrollWidth > sd.clientWidth + 1) bad.push(`side scrolls ${sd.scrollWidth}/${sd.clientWidth}`);
      if (over(bn) > 0.5) bad.push(`banner +${over(bn)}px`);
      if (over(ev) > 0.5) bad.push(`events rows +${over(ev)}px`);
      if (Math.round(rect(sd).width) !== 300) bad.push(`side ${Math.round(rect(sd).width)}px`);
      if (bad.length) leaks.push(`${q('.vm-detail-name-text').textContent.trim()}: ${bad.join(', ')}`);
    }
    out.push(`${leaks.length === 0 ? 'PASS' : 'FAIL'} every server's card keeps its columns to themselves (${rowsAll.length} checked, ${withEvents} with events)${leaks.length ? ' — ' + leaks.join(' | ') : ''}`);
    out.push(`${withEvents > 0 ? 'PASS' : 'FAIL'} the sweep covered the events rows (${withEvents} servers carry them)`);
    [...rowsAll].find((x) => x.textContent.includes('Leonida Life')).click();
    await sleep(200);
    // ---- the banner's picture is on the DEVICE grid at 125%: the painter
    // snaps an untransformed box but draws a transformed one exactly, so a
    // fractional box flashed a line at its right edge as the hover zoom came
    // off (hooks/useHoverZoom.ts snaps it; the ride is a main-thread tween)
    applyAppearance({ ...orig, nav: 'top', uiScale: 125 });
    await sleep(900); // the card's slide-in is a transform — wait it out before reading
    const dev = (el) => { const r = el.getBoundingClientRect(); const k = Math.abs(r.width / el.offsetWidth - 1) < 0.02 ? 1.25 : 1; return { l: r.left * k, t: r.top * k, r: (r.left + r.width) * k, w: r.width * k, h: r.height * k }; };
    const whole = (v) => Math.abs(v - Math.round(v)) < 0.05;
    const live = q('.vm-gallery-banner'); // the sweep remounted the card — the old node is detached
    const p = dev(live.querySelector('img'));
    const hb = dev(live);
    const th = dev(q('.vm-gallery-thumbs'));
    const galleryCol = dev(live.parentElement);
    out.push(`${whole(hb.l) && whole(hb.t) && whole(hb.w) && whole(hb.h) && whole(p.l) && whole(p.r) && whole(p.w) && whole(p.h) ? 'PASS' : 'FAIL'} at 125% the banner and its picture sit on whole device px (${hb.l.toFixed(2)}, ${hb.t.toFixed(2)}, ${hb.w.toFixed(2)}×${hb.h.toFixed(2)}) — no anti-aliased edge row for the bed or the picture to show through`);
    out.push(`${Math.abs(th.r - galleryCol.r) < 0.01 && Math.abs(th.w - galleryCol.w) < 0.01 ? 'PASS' : 'FAIL'} and the thumbs row keeps the column's own width (the banner's snapped width does not grow the track: thumbs right ${th.r.toFixed(2)} vs column ${galleryCol.r.toFixed(2)})`);
    // the card's entrance is a main-thread tween too: a CSS animation
    // composited the card for its 430ms and the banner's edges rode fractions
    const cardEl = q('.vm-detail');
    out.push(`${getComputedStyle(cardEl).animationName === 'none' && cardEl.style.transform === '' && cardEl.style.opacity === '' ? 'PASS' : 'FAIL'} the card has no CSS animation and rests with no transform (${getComputedStyle(cardEl).animationName}, transform [${cardEl.style.transform}])`);
    rowsAll.find((x) => x.textContent.includes('Ocean Drive')).click();
    const ride = [];
    for (let i = 0; i < 4; i++) {
      await sleep(60);
      ride.push(q('.vm-detail').style.transform);
    }
    await sleep(500);
    out.push(`${ride.some((t) => /translateX\((0\.\d|[1-9])/.test(t)) && q('.vm-detail').style.transform === '' ? 'PASS' : 'FAIL'} switching servers rides the entrance in on the main thread and ends at rest (${ride.join(' ')})`);
    const live2 = q('.vm-gallery-banner'); // the entrance test above remounted the card
    live2.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' }));
    await sleep(450);
    live2.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false, pointerType: 'mouse' }));
    await sleep(450);
    const p2 = dev(live2.querySelector('img'));
    out.push(`${live2.querySelector('img').style.transform === '' && whole(p2.l) && whole(p2.w) && Math.abs(p2.w - p.w) < 0.01 ? 'PASS' : 'FAIL'} after a ride the picture is back on a whole-pixel box of the same size, no transform at rest (${p2.l.toFixed(2)} × ${p2.w.toFixed(2)}; before ${p.l.toFixed(2)})`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    applyAppearance(orig);
  }
  return out;
})()
