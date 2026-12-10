// The partner session end to end, through the fake partner client (a stand-in for a
// partner's in-game client): a connect writes the hand-off; the fake reads it and reports;
// the sweep follows — waiting → connecting → in session → left. Home's strip carries the
// live line; a short dev life expires; a failing client and a silent one each end in their
// own words; Join again re-arms; Leave clears.
(async () => {
  const call = (method, path, body) => window.__vicem.raw(method, path, body);
  const P = window.__vicem.partner;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  const nav = (label) => document.querySelector(`.vm-topbar-item[title="${label}"], .vm-nav-item[title="${label}"]`);
  const state = async () => (await call('GET', '/v1/partner/session')).json;
  const until = async (states, ms) => {
    let s = null;
    for (const end = Date.now() + ms; Date.now() < end; ) {
      s = await state();
      if (states.includes(s?.state)) return s;
      await sleep(250);
    }
    return s;
  };
  const key = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true, cancelable: true }));
  const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const dialogLine = () => document.querySelector('.vm-connect-dialog .vm-partner-line');
  const strip = () => document.querySelector('.vm-partner-strip');
  const waitFor = async (f, ms = 4000) => {
    for (const end = Date.now() + ms; Date.now() < end; ) {
      if (f()) return true;
      await sleep(150);
    }
    return f();
  };
  // A connect made here is made OUTSIDE the page's store, which polls every ten
  // seconds while idle — so the page is told at once, the way its own connect does
  // (the UI's connectPartner refreshes before it returns). Without this the strip's
  // first line depended on where in the idle interval the join happened to fall.
  const join = async () => {
    const r = await call('POST', '/v1/partner/join', { code: 'K7QM2X', server: 'their-vps', name: 'me' });
    await P.refresh();
    return r;
  };
  try {
    await call('POST', '/v1/partner/leave', {});
    const first = await join();
    out.push(`${first.status === 200 && first.json.state === 'waiting' ? 'PASS' : 'FAIL'} a connect arms the hand-off (${first.status} ${first.json?.state})`);
    out.push(`${first.json.expiresMs - first.json.sinceMs === 600000 ? 'PASS' : 'FAIL'} for ten minutes (${first.json.expiresMs - first.json.sinceMs} ms)`);
    nav('Home').click();
    const shown = await waitFor(() => strip()?.dataset.state === 'waiting' && strip().textContent.includes('Start the game') && strip().textContent.includes('code K7QM2X'));
    out.push(`${shown ? 'PASS' : 'FAIL'} the Home strip carries the waiting line (${strip()?.dataset.state})`);
    out.push(`${document.querySelector('.vm-game-strip') && document.querySelector('.vm-game-strip').dataset.state !== 'running' ? 'PASS' : 'FAIL'} and the game's own strip is untouched (${document.querySelector('.vm-game-strip')?.dataset.state})`);
    const fake = await call('POST', '/v1/dev/partner-fake', { forMs: 5000, players: 2 });
    out.push(`${fake.status === 200 && fake.json.ok && fake.json.pid > 0 ? 'PASS' : 'FAIL'} the fake partner client starts (pid ${fake.json?.pid})`);
    const up = await until(['inSession'], 12000);
    out.push(`${up?.state === 'inSession' && up.players === 2 ? 'PASS' : 'FAIL'} it reads the hand-off: the record is in session with ${up?.players} players (${up?.state})`);
    const followed = await waitFor(() => strip()?.dataset.state === 'inSession' && /in session · 2 players/.test(strip().textContent));
    out.push(`${followed ? 'PASS' : 'FAIL'} the strip follows it (${(strip()?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 90)})`);
    key();
    const inDialog = await waitFor(() => dialogLine()?.dataset.state === 'inSession');
    out.push(`${inDialog ? 'PASS' : 'FAIL'} the dialog shows the live line (${dialogLine()?.dataset.state})`);
    esc();
    const left = await until(['left'], 12000);
    out.push(`${left?.state === 'left' ? 'PASS' : 'FAIL'} the fake's life over, the record says the game left (${left?.state})`);
    out.push(`${await waitFor(() => !strip()) ? 'PASS' : 'FAIL'} an ended session leaves the strip`);
    key();
    await waitFor(() => dialogLine()?.dataset.state === 'left');
    const again = [...document.querySelectorAll('.vm-connect-dialog button')].find((b) => b.textContent.trim() === 'Join again');
    out.push(`${dialogLine()?.dataset.state === 'left' && !!again ? 'PASS' : 'FAIL'} the dialog offers Join again (${dialogLine()?.dataset.state})`);
    again.click();
    out.push(`${await waitFor(() => dialogLine()?.dataset.state === 'waiting') ? 'PASS' : 'FAIL'} Join again re-arms the same code (${dialogLine()?.dataset.state})`);
    esc();
    await call('POST', '/v1/partner/join', { code: 'K7QM2X', server: 'their-vps', name: 'me', ttlMs: 1500 });
    const expired = await until(['expired'], 6000);
    out.push(`${expired?.state === 'expired' ? 'PASS' : 'FAIL'} a life with no game in it ends expired (${expired?.state})`);
    await join();
    await call('POST', '/v1/dev/partner-fake', { forMs: 3000, fail: 'server full' });
    const failed = await until(['failed'], 12000);
    out.push(`${failed?.state === 'failed' && failed.detail === 'server full' ? 'PASS' : 'FAIL'} a failing client ends it with its own words (${failed?.state} ${failed?.detail})`);
    await join();
    await call('POST', '/v1/dev/partner-fake', { forMs: 25000, silent: true });
    const quiet = await until(['inSession'], 12000);
    const stopped = quiet?.state === 'inSession' ? await until(['stopped'], 9000) : quiet;
    out.push(`${stopped?.state === 'stopped' ? 'PASS' : 'FAIL'} a client that stops reporting is noticed after five seconds (${stopped?.state})`);
    await join();
    nav('Home').click();
    await waitFor(() => strip()?.dataset.state === 'waiting');
    [...document.querySelectorAll('.vm-partner-strip button')].find((b) => b.textContent.trim() === 'Leave').click();
    out.push(`${await waitFor(() => !strip()) && (await state()) === null ? 'PASS' : 'FAIL'} Leave on the strip clears it`);
  } catch (e) {
    out.push(`FAIL the check threw: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    // no stand-in is started here on purpose: one would wait for the NEXT run's hand-off
    // and answer it. Every fake this check starts ends by itself (5 s, 3 s, 25 s silent).
    await call('POST', '/v1/partner/leave', {});
    await P.refresh();
  }
  return out;
})()
