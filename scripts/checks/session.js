// The online seam end to end (Task 15): the fake plugin through the REAL launch
// path → the pipe the dev server hosts → the pid gate → the sessions brain →
// presence, the strip, Settings → Game's session card, the account menu → the
// fake's bye → the summary → the expiry sweep. The fake stands in for the game,
// which no check ever launches (the strip's Stop is read, never clicked).
// M4 (Task 18): a fake SECOND client — the peer through the real transport — is
// on a server and in game beside you: the server holds both, the rail says so,
// and it leaves at its forMs. M5 (two processes over the LAN) is run by hand.
// Headless 9224 ONLY (it runs a process and writes the home's state.json).
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  // the service is reached the way the UI reaches it: HTTP in the browser loop,
  // IPC in the window — the transport is on the handle (`raw` gives the status too)
  const wire = window.__vicem.wire;
  const call = async (path, body) => {
    try {
      const r = await wire.raw('POST', path, body ?? {});
      return { status: r.status, json: r.json };
    } catch (e) {
      return { status: 0, json: { error: String(e?.message ?? e) } };
    }
  };
  const get = async (path) => (await wire.raw('GET', path)).json;
  // polls `f` (async) until it returns truthy or `ms` passes (then null)
  const waitFor = async (f, ms, every = 100) => {
    const until = Date.now() + ms;
    for (;;) {
      const v = await Promise.resolve().then(f).catch(() => null); // sync or async, a throw is a miss
      if (v) return v;
      if (Date.now() >= until) return null;
      await sleep(every);
    }
  };
  const runtime = () => get('/v1/runtime');
  const inGameHere = async () => (await call('/v1/presence', { ids: ['me'] })).json?.find((x) => x.id === 'me' && x.inGame === true) ?? null;
  // Settings opens through the rail's item or, on the topbar layout, the account menu
  // (runtime.js's pattern) — never through the strip's control, which is Play
  const openSettings = async () => {
    const rail = document.querySelector('.vm-nav-item[title="Settings"]');
    if (rail) {
      rail.click();
    } else {
      document.querySelector('[aria-haspopup="menu"]').click();
      await waitFor(() => document.querySelector('.vm-am-item'), 4000, 50);
      [...document.querySelectorAll('.vm-am-item')].find((x) => x.textContent.trim() === 'Settings').click();
    }
    await waitFor(() => document.querySelector('.vm-settings-tab'), 6000, 50);
    const gameTab = [...document.querySelectorAll('.vm-settings-tab')].find((t) => t.textContent.trim() === 'Game');
    if (gameTab && gameTab.getAttribute('aria-selected') !== 'true') gameTab.click();
  };
  const goHome = () => [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Home')?.click();
  try {
    // ---- 0 never touch a live session: a check does not launch, stop or poke one
    const st0 = await runtime();
    if (st0.session?.phase !== 'idle') return [`SKIP the session check — a session is ${st0.session?.phase}; a check never touches one`];
    const host = await get('/v1/status');
    out.push(`${host.pipe === 'vicem-sixm' ? 'PASS' : 'FAIL'} the dev server hosts the pipe (${host.pipe ?? 'off'})`);

    // ---- 1 the fake through the real launch path: the strip flips on its own —
    //   at the store's next IDLE poll (10 s): a session started outside the UI is
    //   the one case the strip does not re-poll for at once (Play always does)
    const l = await call('/v1/dev/launch-fake', { forMs: 22000 });
    out.push(`${l.status === 200 && l.json?.phase === 'running' && l.json?.fake === true ? 'PASS' : 'FAIL'} the fake is running through the launch path (${l.status} ${l.json?.error ?? ''})`);
    // M4: a fake SECOND client leaves at the same moment — a peer speaking to this
    // server's session routes through the real transport, the way another ViceM's
    // transport would (M5: the same thread, over the LAN). It lives 16 s: the rail
    // reads presence at the servers poll (≤ 10 s), so it must still be there.
    const peer = await call('/v1/dev/fake-peer', { playerId: 'vacay_mike', serverId: 'kelly-cnr', forMs: 16000 });
    out.push(`${peer.status === 200 && peer.json?.ok === true && peer.json?.via ? 'PASS' : 'FAIL'} the fake peer is away through the transport (${peer.status} ${peer.json?.error ?? `via ${peer.json?.via}`})`);
    const strip = await waitFor(() => document.querySelector('.vm-game-strip[data-state="running"]'), 12500, 100);
    const control = strip?.querySelector('.vm-game-strip-btn button')?.textContent.trim() ?? '';
    out.push(`${strip && control === 'Stop' ? 'PASS' : 'FAIL'} the strip says running with a Stop, untouched (${strip?.dataset.state} · ${control})`);

    // ---- 2 the hello reached the brain through the pid gate: presence carries inGame
    const p = await waitFor(inGameHere, 6000, 150);
    out.push(`${p ? 'PASS' : 'FAIL'} presence says in game (${p?.since ?? 'never'})`);
    const ui = await waitFor(() => window.__vicem.players.presence(['me']).then((r) => r.find((x) => x.inGame === true)), 6000, 150);
    out.push(`${ui ? 'PASS' : 'FAIL'} the UI's own presence read carries inGame`);

    // ---- 3 beats climb at 1 Hz; the view and the brain hold the plugin
    const live = await waitFor(async () => {
      const s = (await runtime()).session;
      return s.plugin?.connected === true && s.plugin.beats >= 2 ? s : null;
    }, 8000, 250);
    out.push(`${live ? 'PASS' : 'FAIL'} plugin connected, beats climbing (${live?.plugin?.beats ?? 0})`);
    const sess = (await get('/v1/sessions')).find((s) => s.playerId === 'me');
    out.push(`${sess?.runtimeId === 'victory-nvidia' && /^fake-/.test(sess?.hello?.plugin ?? '') && sess?.hello?.pid > 0 && sess?.beats >= 1 ? 'PASS' : 'FAIL'} the server holds the session — M4: ViceM ⇄ the local dev server (${sess?.hello?.plugin} pid ${sess?.hello?.pid} · ${sess?.profileId})`);
    const st = await runtime();
    out.push(`${st.session?.phase === 'running' && st.session?.fake === true && st.session?.elapsedMs > 1000 && st.session?.plugin?.titleImage == null ? 'PASS' : 'FAIL'} the running view: the fake, its clock, no title yet (${st.session?.elapsedMs} ms)`);

    // ---- 3d M4: the server holds both — you in the menus, the peer on a server —
    //   presence says "in game" where the peer is, and the rail's row says so
    const both = await waitFor(async () => {
      const l = await get('/v1/sessions');
      return l.length === 2 && l.some((s) => s.playerId === 'me' && s.serverId == null) && l.some((s) => s.playerId === 'vacay_mike' && s.serverId === 'kelly-cnr') ? l : null;
    }, 6000, 150);
    out.push(`${both ? 'PASS' : 'FAIL'} the server holds both sessions — you in the menus, the peer on Kelly CNR (${(both ?? []).map((s) => `${s.playerId}@${s.serverId ?? 'menus'}`).join(' · ')})`);
    const pv = await waitFor(async () => (await call('/v1/presence', { ids: ['vacay_mike'] })).json?.find((x) => x.id === 'vacay_mike' && x.inGame === true && x.serverId === 'kelly-cnr') ?? null, 6000, 150);
    out.push(`${pv ? 'PASS' : 'FAIL'} presence: vacay_mike is on Kelly CNR, in game`);
    // the mock's own presence keeps vacay_mike on this server (the seed's drift), so
    // the row may be there WITHOUT "in game" — the words are what the peer adds
    const kellyName = (await get('/v1/servers')).find((s) => s.id === 'kelly-cnr')?.name ?? 'kelly-cnr';
    const peerRow = await waitFor(() => [...document.querySelectorAll('.vm-friends-row')].find((r) => r.textContent.includes(kellyName) && /vacay_mike/.test(r.textContent) && /in game/.test(r.textContent)) ?? null, 12000, 200);
    out.push(`${peerRow && !!peerRow.querySelector('.vm-friends-join') ? 'PASS' : 'FAIL'} Friends online: vacay_mike · ${kellyName} · in game, with its Join cap (untouched; ${peerRow?.querySelector('.vm-srv-card-meta')?.textContent.trim() ?? 'no row'})`);

    // ---- 3b Settings → Game: the session card says the plugin's words
    await openSettings();
    const note = await waitFor(() => {
      const n = document.querySelector('.vm-settings-body .vm-game-note');
      return n && /plugin connected · \d+ beats/.test(n.textContent) ? n : null;
    }, 6000, 150);
    out.push(`${note ? 'PASS' : 'FAIL'} Settings → Game's session card: plugin connected · N beats (${note?.textContent?.split('·').slice(0, 3).join('·').trim().slice(0, 60)})`);
    const runningCard = [...document.querySelectorAll('.vm-settings-body .vm-card')].find((c) => /^Running/.test(c.textContent.trim()));
    out.push(`${runningCard && /the fake plugin — the checks’ stand-in for the game/.test(runningCard.textContent) && [...runningCard.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Stop') ? 'PASS' : 'FAIL'} the Running card names the fake as the checks' stand-in, with its Stop (untouched)`);

    // ---- 3c the account menu says In game · menus
    const slot = document.querySelector('.vm-topbar-account');
    slot?.click();
    await sleep(200);
    const ingame = document.querySelector('.vm-account-menu .vm-am-ingame');
    out.push(`${ingame && /In game · menus/.test(ingame.textContent) ? 'PASS' : 'FAIL'} the account menu says In game · menus (${ingame?.textContent?.trim()})`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    out.push(`${!document.querySelector('.vm-account-menu') ? 'PASS' : 'FAIL'} Esc closes the menu`);

    // ---- 4 the fake ends on its own: bye → the summary keeps the plugin
    const idle = await waitFor(async () => ((await runtime()).session.phase === 'idle' ? true : null), 15000, 250);
    const last = (await runtime()).sessions?.[0];
    out.push(`${idle && last?.fake === true && last?.plugin?.connected === false && last?.plugin?.beats >= 8 ? 'PASS' : 'FAIL'} the summary keeps the plugin's beats and its disconnect (${last?.plugin?.beats} beats)`);
    // 1 Hz: the run's seconds, give or take the hello's moment — never twice that
    // (the one-process dev loop is both the manager and the session server: two
    // brains, each written once per beat — a shared one counted every beat twice)
    const seconds = Math.round((last?.elapsedMs ?? 0) / 1000);
    out.push(`${last?.plugin?.beats >= seconds - 2 && last?.plugin?.beats <= seconds + 1 ? 'PASS' : 'FAIL'} the beats are the run's seconds at 1 Hz (${last?.plugin?.beats} beats in ${seconds} s)`);
    out.push(`${last?.exitCode === 0 && last?.how === 'ended on its own' && last?.elapsedMs >= 17500 ? 'PASS' : 'FAIL'} bye, then a clean exit (${last?.how} · exit ${last?.exitCode} · ${last?.elapsedMs} ms)`);
    out.push(`${!(await inGameHere()) && (await get('/v1/sessions')).length === 0 ? 'PASS' : 'FAIL'} in game is over everywhere`);
    // the card's words for the run that just ended: its row under the check runs' line
    // says the beats it counted (the store's own poll brings the summary — never a
    // click on the strip; the line is the card's own control)
    const beatsRe = new RegExp(`plugin: ${last?.plugin?.beats} beats`);
    const sessBody = await waitFor(() => {
      const b = document.querySelector('.vm-settings-body');
      return b && /check run/.test(b.textContent) ? b : null;
    }, 6000, 150);
    const checkLine = sessBody && [...sessBody.querySelectorAll('.vm-sess-more')].find((b) => /check run/.test(b.textContent));
    if (checkLine && checkLine.getAttribute('aria-expanded') !== 'true') checkLine.click();
    const row = await waitFor(() => [...document.querySelectorAll('.vm-sess-row')].find((r) => beatsRe.test(r.textContent)) ?? null, 6000, 150);
    out.push(`${row && checkLine && /check runs/.test(checkLine.textContent) ? 'PASS' : 'FAIL'} the Sessions card lists the run with the plugin's beats (${last?.plugin?.beats}) under the check runs`);

    // ---- 5 the expiry: a hello that never beats is ended by the sweep
    const l2 = await call('/v1/dev/launch-fake', { forMs: 6000, beatMs: 3600000 });
    out.push(`${l2.status === 200 && l2.json?.phase === 'running' ? 'PASS' : 'FAIL'} a second fake, silent by ask (${l2.json?.error ?? ''})`);
    const p2 = await waitFor(inGameHere, 6000, 150);
    out.push(`${p2 ? 'PASS' : 'FAIL'} its hello reached the brain`);
    await sleep(600);
    out.push(`${(await get('/v1/sessions')).find((s) => s.playerId === 'me')?.beats === 0 ? 'PASS' : 'FAIL'} no beat came`);
    const exp = await call('/v1/dev/expire', { afterMs: 5001 });
    out.push(`${exp.json?.ended?.length === 1 && exp.json.ended[0] === 'me' ? 'PASS' : 'FAIL'} a silent plugin expires after the timeout (${exp.json?.ended})`);
    out.push(`${!(await inGameHere()) && (await get('/v1/sessions')).length === 0 ? 'PASS' : 'FAIL'} the sweep ended in game`);
    const idle2 = await waitFor(async () => ((await runtime()).session.phase === 'idle' ? true : null), 12000, 250);
    const last2 = (await runtime()).sessions?.[0];
    out.push(`${idle2 && last2?.plugin?.connected === false && last2?.plugin?.beats === 0 && last2?.exitCode === 0 ? 'PASS' : 'FAIL'} the silent fake ends on its deadline with no beats (${last2?.plugin?.beats} · exit ${last2?.exitCode})`);
    // the strip is back to its old state with its control whole — read, never clicked
    // (the store's own 1 s poll while it still believes the session runs catches up)
    goHome();
    const back = await waitFor(() => {
      const s = document.querySelector('.vm-game-strip');
      return s && s.dataset.state !== 'running' && s.dataset.state !== 'loading' ? s : null;
    }, 8000, 150);
    out.push(`${back && !back.querySelector('.vm-game-strip-btn svg') ? 'PASS' : 'FAIL'} back on Home the strip is ${back?.dataset.state}, its control plain`);

    // ---- 6 M4: the peer left at its forMs — gone from the sessions, and the rail
    //   forgot its row at the next re-read (the servers poll)
    const gone = await waitFor(async () => ((await get('/v1/sessions')).some((s) => s.playerId === 'vacay_mike') ? null : true), 12000, 250);
    out.push(`${gone ? 'PASS' : 'FAIL'} the peer left at its forMs — gone from the sessions (${(await get('/v1/sessions')).map((s) => s.playerId).join(' ') || 'nobody'})`);
    const noRow = await waitFor(() => (![...document.querySelectorAll('.vm-friends-row')].some((r) => /vacay_mike/.test(r.textContent) && /in game/.test(r.textContent)) || null), 12000, 250);
    out.push(`${noRow ? 'PASS' : 'FAIL'} and the rail dropped the words at its next re-read (${[...document.querySelectorAll('.vm-friends-row .vm-srv-card-meta')].map((m) => m.textContent.trim()).join(' / ') || 'no rows'})`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  }
  return out;
})();
