// The connect box on the Direct Connect page: what it reads (an address, a join link,
// a session code — a bare word is a code), the line under it, the ask-once code server,
// the recents, a connect by Enter and Leave. Restores the three keys it touches.
(async () => {
  const P = window.__vicem.partner;
  const S = window.__vicem.store;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  const keys = ['vicem.codeServer', 'vicem.recentCodes', 'vicem.recentAddrs'];
  const saved = Object.fromEntries(keys.map((k) => [k, S.getItem(k)]));
  const type = async (el, t) => {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, t);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(150);
  };
  try {
    for (const k of keys) S.removeItem(k);
    S.setItem('vicem.recentCodes', JSON.stringify([{ code: 'QQT4Z9', server: 'old.example:30120' }]));
    S.setItem('vicem.recentAddrs', JSON.stringify(['play.xyz:30120']));
    await window.__vicem.store.settled();
    await P.leave();
    const r = (t) => P.read(t);
    out.push(`${r('play.example.com').kind === 'address' && r('play.example.com').server === 'play.example.com:30120' ? 'PASS' : 'FAIL'} a host is an address with the port filled in`);
    out.push(`${r('host:30121').server === 'host:30121' && r('vicem://join/host:30120').server === 'host:30120' ? 'PASS' : 'FAIL'} a port is kept and a join link is an address`);
    out.push(`${r('K7QM2X').kind === 'code' && r('K7QM2X').code === 'K7QM2X' && r('desktop').kind === 'code' ? 'PASS' : 'FAIL'} a bare word is a session code (a one-word LAN host included)`);
    out.push(`${r('host:99999').kind === 'invalid' && r('a b').kind === 'invalid' && r('').kind === 'invalid' ? 'PASS' : 'FAIL'} a port past 65535, a space and nothing are not a target`);
    document.querySelector('.vm-topbar-item[title="Direct Connect"], .vm-nav-item[title="Direct Connect"]').click();
    for (let i = 0; i < 30 && !document.querySelector('.vm-direct-card'); i++) await sleep(100);
    await sleep(300);
    const box = () => document.querySelector('.vm-direct-card');
    const input = () => box().querySelector('input');
    const ok = () => box().querySelector('.vm-direct-ok')?.textContent ?? '';
    const errs = () => [...box().querySelectorAll('.vm-direct-err')].map((e) => e.textContent);
    out.push(`${box().querySelector('h1')?.textContent === 'Direct connect' && !!input() ? 'PASS' : 'FAIL'} the page is there with its box`);
    await type(input(), 'play.example.com');
    out.push(`${ok().includes('Connects to play.example.com:30120') ? 'PASS' : 'FAIL'} the line states an address reading (${ok()})`);
    await type(input(), 'K7QM2X');
    out.push(`${!!box().querySelector('.vm-direct-ask') ? 'PASS' : 'FAIL'} a code with no server remembered asks where codes go`);
    const ask = () => box().querySelector('.vm-direct-ask input');
    const save = () => [...box().querySelectorAll('.vm-direct-ask button')].find((b) => b.textContent.trim() === 'Save').click();
    await type(ask(), 'nope');
    save();
    await sleep(150);
    out.push(`${!!box().querySelector('.vm-direct-ask') && S.getItem('vicem.codeServer') === null ? 'PASS' : 'FAIL'} an answer that is not a server is refused (${S.getItem('vicem.codeServer')})`);
    await type(ask(), 'their-vps:30120');
    save();
    await sleep(300);
    out.push(`${S.getItem('vicem.codeServer') === JSON.stringify('their-vps:30120') && !box().querySelector('.vm-direct-ask') ? 'PASS' : 'FAIL'} the code server is saved once and the question goes (${S.getItem('vicem.codeServer')})`);
    out.push(`${ok().includes('Joins with code K7QM2X') && ok().includes('on their-vps:30120') ? 'PASS' : 'FAIL'} the line states a code reading (${ok()})`);
    const chips = [...box().querySelectorAll('.vm-direct-chips .vm-chip')].map((c) => c.textContent.trim());
    out.push(`${chips.includes('QQT4Z9') && chips.includes('play.xyz:30120') ? 'PASS' : 'FAIL'} recent codes and addresses are one list (${chips.join(' | ')})`);
    [...box().querySelectorAll('.vm-direct-chips .vm-chip')].find((c) => c.textContent.trim() === 'QQT4Z9').click();
    await sleep(150);
    out.push(`${input().value === 'QQT4Z9' && ok().includes('Joins with code QQT4Z9') ? 'PASS' : 'FAIL'} a recent code refills the box (${input().value})`);
    await type(input(), 'a b');
    out.push(`${errs().some((e) => e.includes("doesn't look like a code")) ? 'PASS' : 'FAIL'} a target that is neither says so (${errs().join(' / ')})`);
    await type(input(), 'K7QM2X');
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    for (let i = 0; i < 20 && !box().querySelector('.vm-partner-line'); i++) await sleep(100);
    const line = box().querySelector('.vm-partner-line');
    out.push(`${line?.dataset.state === 'waiting' && line.textContent.includes('code K7QM2X') ? 'PASS' : 'FAIL'} Enter connects: the waiting line takes the box's place (${line?.dataset.state})`);
    out.push(`${!box().querySelector('.vm-direct-input') && !!box().querySelector('.vm-partner-line button') ? 'PASS' : 'FAIL'} the box is gone while it waits, one control stays`);
    const codes = JSON.parse(S.getItem('vicem.recentCodes') ?? '[]');
    out.push(`${codes.some((c) => c.code === 'K7QM2X' && c.server === 'their-vps:30120') ? 'PASS' : 'FAIL'} the code is remembered with the server it went to`);
    await P.leave();
    for (let i = 0; i < 20 && !box().querySelector('.vm-direct-input'); i++) await sleep(100);
    out.push(`${!!box().querySelector('.vm-direct-input') && !box().querySelector('.vm-partner-line') ? 'PASS' : 'FAIL'} Leave brings the box back`);
  } catch (e) {
    out.push(`FAIL the check threw: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === null) S.removeItem(k);
      else S.setItem(k, v);
    }
    await window.__vicem.store.settled();
  }
  return out;
})()
