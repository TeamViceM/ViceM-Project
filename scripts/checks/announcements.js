// Announcements is a two-pane page: the item list is a static column and the
// article pane scrolls on its own — selecting another post must not move the
// list (its sticky predecessor dropped whenever a selection reset the page
// scroll), and every swap starts the next article at its masthead. Both
// shells. Then the community layer under each post: a reaction row (one live
// thumb per post, counts move with it, tap again to withdraw), a thread with
// the team's replies chipped, posting a comment, and the list's meta line
// tracking both. Restores the player's settings and the two community stores.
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
  const top = (sel) => Math.round(document.querySelector(sel).getBoundingClientRect().top);
  const q = (sel) => document.querySelector(sel);
  const qa = (sel) => [...document.querySelectorAll(sel)];
  const K_VOTES = 'vicem.annoVotes';
  const K_COMMENTS = 'vicem.annoComments';
  const snap = { votes: S.getItem(K_VOTES), comments: S.getItem(K_COMMENTS) };
  const restore = () => {
    for (const [k, v] of [[K_VOTES, snap.votes], [K_COMMENTS, snap.comments]]) {
      if (v === null) S.removeItem(k);
      else S.setItem(k, v);
    }
    window.dispatchEvent(new Event('vicem:community'));
  };
  try {
    for (const nav of ['top', 'left']) {
      applyAppearance({ ...orig, nav });
      await sleep(500);
      [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'News').click();
      await sleep(600);
      const list = document.querySelector('.vm-anno-list');
      const items = [...document.querySelectorAll('.vm-anno-item')];
      const pane = document.querySelector('.vm-anno-pane');
      const content = document.querySelector('.vm-content');
      out.push(`${getComputedStyle(list).position === 'static' ? 'PASS' : 'FAIL'} ${nav}: list is a static column (${getComputedStyle(list).position})`);
      out.push(`${getComputedStyle(pane).overflowY === 'auto' ? 'PASS' : 'FAIL'} ${nav}: the article pane is the scroll container`);
      const top0 = top('.vm-anno-list');
      pane.scrollTop = 400;
      await sleep(50);
      const scrolled = pane.scrollTop;
      items[1].click();
      await sleep(600);
      out.push(`${top('.vm-anno-list') === top0 ? 'PASS' : 'FAIL'} ${nav}: selecting the 2nd post keeps the list at ${top0} (now ${top('.vm-anno-list')})`);
      out.push(`${document.querySelector('.vm-anno-pane').scrollTop === 0 ? 'PASS' : 'FAIL'} ${nav}: the new article starts at its masthead (pane was scrolled to ${scrolled})`);
      out.push(`${content.scrollHeight <= content.clientHeight + 1 ? 'PASS' : 'FAIL'} ${nav}: the page itself has nothing to scroll (${content.scrollHeight} vs ${content.clientHeight})`);
      document.querySelectorAll('.vm-anno-item')[2].click();
      await sleep(600);
      out.push(`${top('.vm-anno-list') === top0 ? 'PASS' : 'FAIL'} ${nav}: third post, list still at ${top0}`);
    }

    // ---- the community layer, on the first post (top bar). Starts from
    // empty stores: a leftover vote would make the first tap a withdrawal ----
    S.removeItem(K_VOTES);
    S.removeItem(K_COMMENTS);
    window.dispatchEvent(new Event('vicem:community'));
    applyAppearance({ ...orig, nav: 'top' });
    await sleep(400);
    document.querySelectorAll('.vm-anno-item')[0].click();
    await sleep(600);
    const counts = () => qa('.vm-anno-thumb').map((t) => +t.querySelector('b').textContent.replace(/,/g, ''));
    const base = counts();
    const listMeta = () => qa('.vm-anno-item')[0].querySelector('.vm-anno-item-meta').textContent.trim();
    out.push(`${base[0] > 0 && base[1] > 0 && listMeta().startsWith(`${base[0]}`) ? 'PASS' : 'FAIL'} the reaction row shows the post's counts (${base.join(' · ')}) and the list item mirrors them (${listMeta()})`);
    const upBtn = q('.vm-anno-thumb.up');
    const downBtn = q('.vm-anno-thumb.down');
    upBtn.click();
    await sleep(120);
    counts()[0] === base[0] + 1 && upBtn.classList.contains('on') && listMeta().startsWith(`${base[0] + 1}`) ? out.push(`PASS helpful: +1 (${counts()[0]}), the thumb is live, the list follows`) : out.push(`FAIL helpful: counts ${counts().join('/')}, class ${upBtn.className}, list ${listMeta()}`);
    downBtn.click();
    await sleep(120);
    counts()[0] === base[0] && counts()[1] === base[1] + 1 && downBtn.classList.contains('on') && !upBtn.classList.contains('on') ? out.push(`PASS changing your mind moves the vote to the other thumb (${counts().join('/')})`) : out.push(`FAIL change of mind: counts ${counts().join('/')}`);
    downBtn.click();
    await sleep(120);
    counts()[0] === base[0] && counts()[1] === base[1] && !downBtn.classList.contains('on') ? out.push(`PASS tapping again withdraws (${counts().join('/')})`) : out.push(`FAIL withdraw: counts ${counts().join('/')}`);
    // the thread
    const label = q('.vm-anno-comments .vm-detail-label').textContent.trim();
    const n = qa('.vm-anno-comments .vm-cmt').length;
    out.push(`${label === `Comments · ${n}` && n >= 4 && q('.vm-anno-comments .vm-role-badge')?.getAttribute('aria-label') === 'Staff — runs ViceM' ? 'PASS' : 'FAIL'} the thread renders (${label}), a Staff reply wears the real ribbon`);
    // post a comment: it leads the thread, the label and the list item follow
    const TEXT = 'Check rehearsal comment';
    const input = q('.vm-anno-composer .vm-cmt-input');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, TEXT);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(100);
    q('.vm-anno-composer .vm-btn').click();
    await sleep(150);
    const first = q('.vm-anno-comments .vm-cmt');
    const n2 = qa('.vm-anno-comments .vm-cmt').length;
    out.push(`${n2 === n + 1 && first.querySelector('.vm-player-handle')?.dataset.player === 'me' && first.querySelector('p').textContent === TEXT && q('.vm-anno-comments .vm-detail-label').textContent.trim() === `Comments · ${n2}` && listMeta().endsWith(`${n2}`) ? 'PASS' : 'FAIL'} your comment leads the thread (${first.textContent.trim().slice(0, 50)}), the label and the list count follow (${n} → ${n2})`);
    out.push(`${input.value === '' ? 'PASS' : 'FAIL'} the draft clears after posting`);
    // another post: its own thread, and a draft never leaks across
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'half-written');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(80);
    document.querySelectorAll('.vm-anno-item')[1].click();
    await sleep(600);
    out.push(`${q('.vm-anno-composer .vm-cmt-input').value === '' && q('.vm-anno-comments .vm-detail-label').textContent.trim() !== `Comments · ${n2}` ? 'PASS' : 'FAIL'} switching posts shows that post's own thread and clears the draft`);
    // the footer sits at the article's reading width (its paragraphs), not the
    // pane's full width
    out.push(`${Math.abs(q('.vm-anno-foot').getBoundingClientRect().width - q('.vm-anno-body p').getBoundingClientRect().width) <= 2 ? 'PASS' : 'FAIL'} the footer is held to the article's reading width (${Math.round(q('.vm-anno-foot').getBoundingClientRect().width)}px)`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    restore();
    applyAppearance(orig);
  }
  return out;
})()
