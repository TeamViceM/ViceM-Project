// The News page's two sections:
// the switch; a staff article with its whole text; the filters in plain
// words; Creators — posts only from the servers you follow or have joined,
// the joined switch, mute; a creator article naming its server and opening
// it; what's new (nothing after the baseline, a dot for a post not yet
// opened); a reaction and a comment under a creator post. WRITES the
// personal stores and the three news stores — the suite's scratch store
// only. Headless 9224 ONLY.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const v = window.__vicem;
  const ph = v.players;
  const base = v.serveUrl ?? 'http://127.0.0.1:8901';
  const out = [];
  const q = (sel) => document.querySelector(sel);
  const qa = (sel) => [...document.querySelectorAll(sel)];
  const rows = () => qa('.vm-anno-item');
  const rowServers = () => [...new Set(qa('.vm-anno-item-server').map((s) => s.dataset.server))];
  const seg = (name) => qa('.vm-news-seg button').find((b) => b.textContent.startsWith(name));
  const waitRows = async () => {
    for (let i = 0; i < 80 && !q('.vm-anno-item'); i++) await sleep(100);
    await sleep(400);
  };
  try {
    await fetch(`${base}/v1/dev/reset`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    ph.reset();
    for (const id of ['rockridge', 'kelly-cnr', 'rockridge']) ph.join(id);
    S.setItem('vicem.favorites', JSON.stringify(['keys-racing']));
    for (const k of ['vicem.newsMuted', 'vicem.newsJoined', 'vicem.newsRead', 'vicem.annoVotes', 'vicem.annoComments']) S.removeItem(k);
    await v.store.settled();
    ph.sync();
    await sleep(400);
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'News').click();
    await waitRows();
    const list = await ph.list();
    const name = (id) => list.find((s) => s.id === id)?.name;
    // ---- the page and the switch
    out.push(`${q('.vm-news-head h1')?.textContent === 'News' && !!seg('ViceM') && !!seg('Creators') && seg('ViceM').getAttribute('aria-selected') === 'true' ? 'PASS' : 'FAIL'} News: two sections, ViceM first (${qa('.vm-news-seg button').map((b) => b.textContent.trim()).join(' | ')})`);
    // ---- a staff article: its deck, its byline, every paragraph
    out.push(`${rows().length === 6 && qa('.vm-anno-body p').length >= 4 && (q('.vm-anno-deck')?.textContent.length ?? 0) > 10 && /^by /.test(q('.vm-anno-byline')?.textContent.trim() ?? '') ? 'PASS' : 'FAIL'} the staff article carries its deck, its byline and every paragraph (${rows().length} posts · ${qa('.vm-anno-body p').length} paragraphs)`);
    // ---- the filters, in plain words
    const words = qa('.vm-anno-tags [data-tag]').map((f) => f.textContent.trim()).join('/');
    q('.vm-anno-tags [data-tag="patch"]').click();
    await sleep(400);
    out.push(`${words === 'All/Announcement/Dev post/Patch' && rows().length === 1 && q('.vm-anno-article h2')?.textContent === 'Pre-alpha 0.1.0' ? 'PASS' : 'FAIL'} the filters are plain words, and Patch leaves the patch (${words} · ${rows().length})`);
    q('.vm-anno-tags [data-tag="all"]').click();
    await sleep(300);
    // ---- what's new: nothing, the first time
    out.push(`${qa('.vm-anno-item.new').length === 0 && qa('.vm-seg-count').every((c) => c.hidden) ? 'PASS' : 'FAIL'} nothing is marked new the first time you arrive`);
    // ---- Creators: only the servers you follow or have joined
    seg('Creators').click();
    await waitRows();
    const servers = rowServers().sort().join();
    out.push(`${servers === 'kelly-cnr,keys-racing,rockridge' ? 'PASS' : 'FAIL'} creators: posts only from the followed and the joined servers (${servers})`);
    const line = q('.vm-news-sources')?.textContent ?? '';
    out.push(`${/From 1 you follow/.test(line) && /2 you.?ve joined/.test(line) && rows().every((r) => name(r.querySelector('.vm-anno-item-server').dataset.server) === r.querySelector('.vm-anno-item-server-name').textContent.trim()) ? 'PASS' : 'FAIL'} the sources line counts both, and every row wears its server's name (${line})`);
    // ---- the joined switch
    q('.vm-news-sources').click();
    await sleep(300);
    q('.vm-news-joined').click();
    await sleep(400);
    out.push(`${rowServers().join() === 'keys-racing' ? 'PASS' : 'FAIL'} the joined servers can be left out (${rowServers().join()})`);
    q('.vm-news-joined').click();
    await sleep(400);
    // ---- mute
    qa('.vm-news-mute').find((b) => b.dataset.server === 'keys-racing').click();
    await sleep(400);
    out.push(`${!rowServers().includes('keys-racing') && rowServers().length === 2 && JSON.parse(S.getItem('vicem.favorites')).includes('keys-racing') ? 'PASS' : 'FAIL'} muting a server hides its posts and keeps it followed (${rowServers().join()})`);
    qa('.vm-news-mute').find((b) => b.dataset.server === 'keys-racing').click();
    await sleep(400);
    q('.vm-news-sources').click();
    await sleep(200);
    q('.vm-anno-tags [data-tag="all"]').click();
    await sleep(300);
    // ---- a creator article: its server in the byline, the deck and the body
    rows()[0].click();
    await sleep(500);
    const sid = q('.vm-anno-item.on .vm-anno-item-server').dataset.server;
    const by = q('.vm-anno-byline');
    out.push(`${by?.textContent.includes(name(sid)) && !!by?.querySelector('.vm-avatar') && qa('.vm-anno-body p').length >= 2 && (q('.vm-anno-deck')?.textContent.length ?? 0) > 10 ? 'PASS' : 'FAIL'} a creator article names its server in the byline with its tile, and shows its deck and body (${by?.textContent.trim()})`);
    const counts = () => qa('.vm-anno-thumb').map((t) => +t.querySelector('b').textContent.replace(/,/g, ''));
    const before = counts();
    q('.vm-anno-thumb.up').click();
    await sleep(150);
    out.push(`${counts()[0] === before[0] + 1 && q('.vm-anno-thumb.up').classList.contains('on') ? 'PASS' : 'FAIL'} "was this useful?" works under a creator post (${before[0]} → ${counts()[0]})`);
    const input = q('.vm-anno-composer .vm-cmt-input');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'A note under a creator post');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(100);
    q('.vm-anno-composer .vm-btn').click();
    await sleep(200);
    out.push(`${q('.vm-anno-comments .vm-cmt')?.querySelector('p')?.textContent === 'A note under a creator post' ? 'PASS' : 'FAIL'} a comment lands under a creator post`);
    // ---- what's new: a post not yet opened
    const key = rows()[1].dataset.key;
    S.setItem('vicem.newsRead', JSON.stringify(JSON.parse(S.getItem('vicem.newsRead')).filter((k) => k !== key)));
    window.dispatchEvent(new Event('vicem:community'));
    await sleep(400);
    out.push(`${rows()[1].classList.contains('new') && !rows()[1].classList.contains('on') ? 'PASS' : 'FAIL'} a post not yet opened wears the new dot`);
    const vc = qa('.vm-seg-count').find((c) => c.closest('button').textContent.startsWith('ViceM'));
    const cc = qa('.vm-seg-count').find((c) => c.closest('button').textContent.startsWith('Creators'));
    out.push(`${cc.textContent === '1' && !cc.hidden && vc.hidden ? 'PASS' : 'FAIL'} the section counts it, and only that section (${qa('.vm-news-seg button').map((b) => b.textContent.trim()).join(' | ')})`);
    rows()[1].click();
    await sleep(400);
    out.push(`${!rows()[1].classList.contains('new') && JSON.parse(S.getItem('vicem.newsRead')).includes(key) ? 'PASS' : 'FAIL'} opening it marks it read`);
    // ---- the byline opens the server
    const sid2 = q('.vm-anno-item.on .vm-anno-item-server').dataset.server;
    q('.vm-anno-server-open').click();
    await sleep(900);
    out.push(`${q('.vm-detail-name-text')?.textContent === name(sid2) ? 'PASS' : 'FAIL'} the byline opens the server (${q('.vm-detail-name-text')?.textContent})`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  }
  return out;
})()
