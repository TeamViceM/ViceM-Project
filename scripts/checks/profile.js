// The profile page's relayout, the marks beside the handle, the roles, the
// feed and the account tile's ring (XP + badges). RESETS the personal stores —
// the suite's scratch store only. Headless 9224 ONLY.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const v = window.__vicem;
  const ph = v.players;
  const out = [];
  const openProfile = async () => {
    document.querySelector('.vm-topbar-account').click();
    await sleep(200);
    [...document.querySelectorAll('.vm-account-menu [role=menuitem]')].find((b) => b.textContent.includes('Profile')).click();
    await sleep(800);
  };
  const secs = () => [...document.querySelectorAll('.vm-profile h3 .vm-detail-label, .vm-profile h3.vm-detail-label')].map((h) => h.textContent.trim().replace(/\s*\d+ of \d+ earned$/, '')).join();
  try {
    ph.reset();
    ph.setRoles(['staff']);
    v.posts.clear();
    for (const id of ['rockridge', 'kelly-cnr', 'ocean-drive']) ph.join(id);
    ph.bump('rockridge');
    await sleep(400);
    await openProfile();
    const page = document.querySelector('.vm-profile');
    const content = document.querySelector('.vm-content').getBoundingClientRect();
    const box = page.getBoundingClientRect();
    // the deck is full bleed: it spans the scroller's padding box — the only
    // slack is the scrollbar's gutter at the right
    const bleed = Math.abs(box.left - content.left) <= 1 && content.right - box.right <= 14 && box.width > 1240;
    out.push(`${bleed ? 'PASS' : 'FAIL'} the deck is full bleed — the page spans the content area (${Math.round(box.left)} + ${Math.round(box.width)} of ${Math.round(content.left)}..${Math.round(content.right)})`);
    const col = (i) => [...document.querySelectorAll('.vm-profile-col')[i].querySelectorAll('.vm-profile-panel > h3')].map((h) => h.textContent.trim().replace(/\s*\d+ of \d+ earned$/, '')).join('/');
    const left = col(0);
    const right = col(1);
    out.push(`${left === 'Badges/Achievements/Your servers/Your bumps' && right === 'Friends/Recent activity' ? 'PASS' : 'FAIL'} two columns that stack on their own: the rank, then the record left; the people, then the feed right (${left} · ${right})`);
    const lc = document.querySelectorAll('.vm-profile-col')[0].getBoundingClientRect();
    const rc = document.querySelectorAll('.vm-profile-col')[1].getBoundingClientRect();
    out.push(`${Math.round(lc.top) === Math.round(rc.top) && rc.left >= lc.right - 1 && Math.abs(lc.width / rc.width - 1) < 0.05 ? 'PASS' : 'FAIL'} the columns sit side by side, even, divided by a hairline (${Math.round(lc.width)} : ${Math.round(rc.width)})`);
    // no holes: within a column, each panel starts where the one above it ends
    // — a hairline, not a gap
    const gaps = [...document.querySelectorAll('.vm-profile-col')].map((c) => [...c.querySelectorAll('.vm-profile-panel')].slice(1).map((p, i) => Math.round(p.getBoundingClientRect().top - c.querySelectorAll('.vm-profile-panel')[i].getBoundingClientRect().bottom)));
    out.push(`${gaps.every((g) => g.every((x) => Math.abs(x) <= 1)) ? 'PASS' : 'FAIL'} every panel in a column follows the one above it with only a hairline (${gaps.map((g) => g.join(',')).join(' | ')})`);
    // the hero: the top server's cover, the level plate, the XP bar as the foot
    const prog = await v.progression.read();
    const hero = document.querySelector('.vm-deck-hero').getBoundingClientRect();
    const bar = document.querySelector('.vm-deck-xp');
    const fill = bar?.querySelector('i').getBoundingClientRect();
    const f = prog.floor.into / (prog.floor.next - prog.floor.floor);
    out.push(`${document.querySelector('.vm-deck-art img') && document.querySelector('.vm-deck-level-n')?.textContent === String(prog.floor.level) && Math.abs(fill.width / hero.width - f) < 0.01 ? 'PASS' : 'FAIL'} the hero: the most-played server's cover, the level plate (${document.querySelector('.vm-deck-level-n')?.textContent}), the XP bar at its foot is the progress (${((fill.width / hero.width) * 100).toFixed(0)}% vs ${(f * 100).toFixed(0)}%)`);
    const tiles = () => [...document.querySelectorAll('.vm-stat')].map((t) => t.textContent.trim());
    out.push(`${tiles().join('|') === `${(await ph.me()).stats.sessions}Sessions|${(await ph.me()).stats.servers}Servers|${prog.xp}XP|${prog.badges.filter((b) => b.level > 0).length}Badges|${(await ph.me()).stats.reviews}Reviews|${(await ph.me()).stats.going}Going` ? 'PASS' : 'FAIL'} the stat strip carries the derived numbers (${tiles().join(' · ')})`);
    // the marks beside the handle: Staff first, then the top badges
    const marks = [...document.querySelectorAll('.vm-profile-handle .vm-handle-badges > .vm-cursor-tip, .vm-profile-handle .vm-handle-badges > span')].map((m) => m.textContent.trim());
    const roleMark = document.querySelector('.vm-profile-handle .vm-role-badge');
    out.push(`${roleMark?.getAttribute('aria-label') === 'Staff — runs ViceM' && document.querySelectorAll('.vm-profile-handle .vm-handle-badges .vm-badge-emblem').length === 1 ? 'PASS' : 'FAIL'} the marks beside the handle: Staff, then one long-road badge, Explorer (${marks.length})`);
    // the role marks are ribbons: Staff carries the logo, Creator a stick
    const logo = roleMark?.querySelector('img.vm-role-logo');
    for (let i = 0; i < 30 && !(logo?.complete && logo.naturalWidth); i++) await sleep(100);
    out.push(`${logo?.getAttribute('src') === '/brand/logo-128.png' && (logo?.getAttribute('srcset') ?? '').includes('logo-256.png') && roleMark?.textContent.trim() === 'Staff' && getComputedStyle(roleMark).transform !== 'none' ? 'PASS' : 'FAIL'} the Staff mark is a ribbon — skewed, the logo before the word (${roleMark?.textContent.trim()} · ${logo?.naturalWidth}px)`);
    out.push(`${document.querySelector('.vm-profile-badges .vm-badge-family-name')?.textContent === 'Roles' && document.querySelector('.vm-profile-badges .vm-badge-item b')?.textContent === 'runs ViceM' ? 'PASS' : 'FAIL'} the badge case leads with Roles`);
    // the tile's ring: the arc is the progress, the number hides until hover
    const tile = document.querySelector('.vm-topbar-account .vm-avatar-ring');
    const arc = tile?.querySelectorAll('svg circle')[1];
    const lvl = tile?.querySelector('.vm-avatar-ring-level');
    out.push(`${tile?.classList.contains('reveal') && !!arc && lvl?.textContent === tile?.getAttribute('aria-label')?.replace('Level ', '') ? 'PASS' : 'FAIL'} the account tile's picture wears the ring, the number behind the hover (${tile?.getAttribute('aria-label')}; arc ${arc ? 'drawn' : 'missing'})`);
    // ---- the feed: write, order, delete, the empty refused, persistence
    const input = document.querySelector('.vm-post-input');
    const setDraft = (text) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    out.push(`${!!input && document.querySelector('.vm-post-compose .vm-btn')?.disabled === true ? 'PASS' : 'FAIL'} the composer is there and Post is disabled while empty`);
    setDraft('First line on the new page.');
    await sleep(150);
    document.querySelector('.vm-post-compose .vm-btn').click();
    await sleep(300);
    setDraft('Second — with a break.\nTwo lines.');
    await sleep(150);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    await sleep(300);
    const posts = () => [...document.querySelectorAll('.vm-post')];
    out.push(`${posts().length === 2 && posts()[0].querySelector('p').textContent.startsWith('Second') && posts()[0].querySelector('p').textContent.includes('\n') && posts()[1].querySelector('p').textContent === 'First line on the new page.' ? 'PASS' : 'FAIL'} two posts, newest first, line breaks kept (${posts().length})`);
    out.push(`${posts()[0].querySelector('.vm-post-head span').textContent === 'just now' && JSON.parse(S.getItem('vicem.posts')).length === 2 ? 'PASS' : 'FAIL'} the clock reads "just now" and the store has them`);
    out.push(`${v.posts.write('   ') === null ? 'PASS' : 'FAIL'} a blank post is refused`);
    posts()[1].querySelector('.vm-post-x').click();
    await sleep(300);
    out.push(`${posts().length === 1 && posts()[0].querySelector('p').textContent.startsWith('Second') ? 'PASS' : 'FAIL'} deleting your own removes it (${posts().length})`);
    out.push(`${v.posts.write('x'.repeat(400))?.text.length === 280 ? 'PASS' : 'FAIL'} a post is capped at 280`);
    await sleep(300); // the feed re-derives on the store's event
    // ---- the feed is ONE list: your posts among the joins and the bump, newest
    // first; a join row names the server and which session it was
    const entry = (e) => (e.classList.contains('vm-post') ? `post:${e.querySelector('p').textContent.slice(0, 6)}` : e.querySelector('.vm-act-text').textContent.trim());
    const acts = () => [...document.querySelectorAll('.vm-act-list > *')].map(entry);
    out.push(`${acts().filter((a) => a.startsWith('Played')).length === 3 && acts().some((a) => a.startsWith('Bumped')) && acts().filter((a) => a.startsWith('post:')).length === 2 && acts()[0].startsWith('post:xxxxx') && acts()[1].startsWith('post:Second') ? 'PASS' : 'FAIL'} the feed is one list — your posts newest, among the three joins and the bump (${acts().join(' · ')})`);
    const names = (await ph.list()).filter((s) => ['rockridge', 'kelly-cnr', 'ocean-drive'].includes(s.id)).map((s) => s.name);
    const firstJoin = [...document.querySelectorAll('.vm-act')].find((r) => r.querySelector('.vm-act-text').textContent.startsWith('Played'));
    out.push(`${acts().filter((a) => a.startsWith('Played')).every((a) => names.some((n) => a.endsWith(n))) && firstJoin?.querySelector('.vm-act-meta').textContent === '1st session · just now' ? 'PASS' : 'FAIL'} a join row names the server and the session (${firstJoin?.querySelector('.vm-act-text').textContent.trim()} — ${firstJoin?.querySelector('.vm-act-meta').textContent})`);
    // every server row carries its level and its bar
    const srows = () => [...document.querySelectorAll('.vm-profile-servers .vm-srow')];
    out.push(`${srows().length === 3 && srows().every((r) => r.querySelector('.vm-lvl-bar > i') && r.querySelector('.vm-srow-level')?.textContent === 'L1') ? 'PASS' : 'FAIL'} every server row carries its level and bar (${srows().map((r) => `${r.querySelector('.vm-srow-name').textContent} ${r.querySelector('.vm-srow-level')?.textContent}`).join(', ')})`);
    // ---- someone else's: Staff from the record, Creator derived from owning, their seeded posts
    await openProfile();
    document.querySelector('.vm-back').click();
    await sleep(500);
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers').click();
    await sleep(900);
    const servers = await ph.list();
    // an owner WITH seeded posts (data/mockPlayers.ts SEED_POSTS)
    const creator = servers.find((s) => s.owner?.id === 'dokan_gg') ?? servers[0];
    [...document.querySelectorAll('.vm-srv-row')].find((r) => (r.getAttribute('data-flip') ?? '').includes(creator.id))?.click();
    await sleep(900);
    // player cards answer to THEIR switch: the server peek off, the card still comes
    const before = v.settings.load();
    v.settings.save({ ...before, hoverCards: false, playerCards: true });
    v.appearance.applyAppearance(v.settings.load());
    await sleep(200);
    // preventScroll: a focus that scrolls would trip the card's "any scroll closes it"
    document.querySelector('.vm-detail-owner .vm-player-handle').focus({ preventScroll: true });
    await sleep(700);
    const card = document.querySelector('.vm-player-card');
    out.push(`${card && !document.querySelector('.vm-hovercard') ? 'PASS' : 'FAIL'} player cards have their own switch: with server peeks off, focusing a name still opens the card`);
    const cardMarks = [...(card?.querySelectorAll('.vm-handle-badges .vm-role-badge') ?? [])].map((m) => m.getAttribute('aria-label'));
    out.push(`${cardMarks.includes('Creator — makes servers') && card?.querySelector('.vm-pc-handle .vm-level-chip')?.textContent === String(v.progression.levelOfRecord(await ph.get(creator.owner.id))) ? 'PASS' : 'FAIL'} an owner's card carries the Creator mark and their level chip (${cardMarks.join(' · ')})`);
    const creatorMark = card?.querySelector('.vm-role-creator');
    out.push(`${card?.querySelector('.vm-pc-banner') && card?.querySelector('.vm-pc-head .vm-avatar-ring') && card?.querySelector('.vm-pc-level-bar > i') ? 'PASS' : 'FAIL'} the card is a vertical mini profile: the banner, the ringed avatar over its foot, the level bar`);
    out.push(`${creatorMark?.querySelector('svg') && !creatorMark?.querySelector('.vm-role-logo') && creatorMark?.textContent.trim() === 'Creator' ? 'PASS' : 'FAIL'} the Creator ribbon: the stick before the word (${creatorMark?.textContent.trim()})`);
    v.settings.save(before);
    v.appearance.applyAppearance(v.settings.load());
    document.querySelector('.vm-pc-foot')?.click();
    await sleep(800);
    const their = await ph.get(creator.owner.id);
    const theirPosts = [...document.querySelectorAll('.vm-post')];
    out.push(`${theirPosts.length === (their.posts?.length ?? 0) && !document.querySelector('.vm-post-input') && !document.querySelector('.vm-profile-badges') && document.querySelector('.vm-profile-head .vm-role-badge')?.getAttribute('aria-label') === 'Creator — makes servers' ? 'PASS' : 'FAIL'} an owner's profile: the Creator mark, their seeded posts read-only (${theirPosts.length} posts), no badge case`);
    out.push(`${theirPosts.length > 0 && /\d+[mhd] ago|just now/.test(theirPosts[0].querySelector('.vm-post-head span')?.textContent ?? '') ? 'PASS' : 'FAIL'} their posts carry the clock (${theirPosts[0]?.querySelector('.vm-post-head span')?.textContent})`);
    // Staff from the record: a roster player seeded with it
    const staff = await ph.get('marcusv');
    out.push(`${JSON.stringify(staff.roles) === '["staff"]' && JSON.stringify((await ph.get('baker')).roles) === '["staff"]' && (await ph.get('l3on')).roles === undefined ? 'PASS' : 'FAIL'} two roster players carry Staff from the record, the rest none`);
    // your own roles are the profile's: an explicit empty list means none
    ph.setRoles([]);
    await sleep(200);
    await openProfile();
    out.push(`${!document.querySelector('.vm-profile-handle .vm-role-badge') && document.querySelector('.vm-profile-badges .vm-badge-family-name')?.textContent !== 'Roles' ? 'PASS' : 'FAIL'} an explicit empty role list shows no Staff mark`);
    ph.setRoles(['staff']);
    await sleep(200);
  } catch (e) {
    out.push(`FAIL ${e}`);
  }
  return out;
})()
