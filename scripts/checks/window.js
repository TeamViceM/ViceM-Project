// The window (Tauri) — the whole service in-process behind one command: the
// transport is Tauri's IPC, the brain and the runtime manager answer through the
// router without a socket, a refusal keeps its words and its status, the strip
// follows the install, Settings → Game renders its rows, the footer names the
// service. No launch — the strip's control is read. The WebView on 9226:
//   VICEM_WINDOW_CDP=1 pnpm tauri:dev
//   VICEM_CDP=http://127.0.0.1:9226 bash scripts/runcheck.sh window
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  const v = window.__vicem;
  try {
    // ---- 0 never touch a live session
    const st0 = await v.runtime.status();
    if (st0.session?.phase !== 'idle') return [`SKIP the window check — a session is ${st0.session?.phase}; a check never touches one`];

    // ---- 1 the transport: Tauri's IPC, the service in-process
    out.push(`${v.kind === 'tauri' ? 'PASS' : 'FAIL'} the app runs in the window — the transport is Tauri's (${v.kind})`);
    const servers = await v.players.list();
    out.push(`${servers.length === 20 ? 'PASS' : 'FAIL'} the brain answers over IPC (${servers.length} servers)`);
    const st = await v.runtime.status();
    out.push(`${typeof st.home === 'string' && st.session.phase === 'idle' && Array.isArray(st.sessions) && st.mods?.built === true ? 'PASS' : 'FAIL'} the runtime manager answers over IPC (${st.home} · ${st.sessions.length} runs · mods built ${st.mods?.built})`);
    const raw = await v.raw('POST', '/v1/runtime/build/stop', {});
    out.push(`${raw.status === 400 && /no build/.test(raw.json?.error ?? '') ? 'PASS' : 'FAIL'} a refusal keeps its words and its status over IPC (${raw.status} ${raw.json?.error})`);
    const host = (await v.raw('GET', '/v1/status')).json;
    out.push(`${host?.pipe === 'vicem-sixm' ? 'PASS' : 'FAIL'} the window hosts the pipe (${host?.pipe ?? 'off'})`);
    const presence = await v.players.presence(['vacay_mike']);
    out.push(`${presence.length === 1 && presence[0].id === 'vacay_mike' ? 'PASS' : 'FAIL'} presence reads through the same router (${presence.map((p) => p.id).join(' ')})`);
    // the query lifecycle over IPC — the cursor rides in the path, the same router
    const wire = v.wire;
    const t = await wire.post('/v1/servers/query', {});
    let b = t.batch;
    const ids = new Set(b.servers.map((s) => s.id));
    for (let i = 0; !b.done && i < 60; i++) {
      await sleep(100);
      b = await wire.get(`/v1/servers/query/${t.queryId}?cursor=${b.cursor}`);
      b.servers.forEach((s) => ids.add(s.id));
    }
    await wire.delete(`/v1/servers/query/${t.queryId}`);
    const ping = await v.raw('POST', '/v1/servers/ping', { id: 'kelly-cnr' });
    out.push(`${b.done && ids.size === 20 && b.answered === 20 && typeof ping.json?.ping === 'number' ? 'PASS' : 'FAIL'} a query streams to done over IPC (${b.answered}/${b.total}) and a ping measures (${ping.json?.ping})`);

    // ---- 2 the strip follows the install; its control is read, never clicked
    for (let i = 0; i < 60 && !document.querySelector('.vm-game-strip[data-state]'); i++) await sleep(100);
    const strip = document.querySelector('.vm-game-strip');
    const install = st.entries[0].install;
    const wants = install ? 'ready' : 'not-set-up';
    const control = strip?.querySelector('.vm-game-strip-btn button')?.textContent.trim() ?? '';
    out.push(`${strip && strip.dataset.state === wants && control === (install ? 'Play' : 'Settings') && !strip.querySelector('.vm-game-strip-btn svg') ? 'PASS' : 'FAIL'} the strip's state follows the install, its control plain (${strip?.dataset.state} · ${control})`);
    out.push(`${/ViceM · in-process/.test(document.querySelector('.vm-footer')?.textContent ?? '') ? 'PASS' : 'FAIL'} the footer names the service (${document.querySelector('.vm-footer-live')?.textContent.trim()})`);

    // ---- 3 Settings → Game over IPC
    const rail = document.querySelector('.vm-nav-item[title="Settings"]');
    if (rail) {
      rail.click();
    } else {
      document.querySelector('[aria-haspopup="menu"]').click();
      for (let i = 0; i < 40 && !document.querySelector('.vm-am-item'); i++) await sleep(50);
      [...document.querySelectorAll('.vm-am-item')].find((x) => x.textContent.trim() === 'Settings').click();
    }
    for (let i = 0; i < 80 && !document.querySelector('.vm-settings-tab'); i++) await sleep(50);
    const gameTab = [...document.querySelectorAll('.vm-settings-tab')].find((t) => t.textContent.trim() === 'Game');
    if (gameTab && gameTab.getAttribute('aria-selected') !== 'true') gameTab.click();
    for (let i = 0; i < 60 && !document.querySelector('.vm-settings-body .vm-game-facts'); i++) await sleep(100);
    const rows = document.querySelector('.vm-settings-body')?.textContent ?? '';
    out.push(`${/Game folder/.test(rows) && /Runtime/.test(rows) && /Pre-warm/.test(rows) && /Sessions/.test(rows) && /Mods folder/.test(rows) ? 'PASS' : 'FAIL'} Settings → Game renders its rows over IPC`);
    out.push(`${(install?.buildStamp ? /built from source/.test(rows) : true) ? 'PASS' : 'FAIL'} the Runtime row says where the install came from (${install?.buildStamp ? `built from source · stamp ${install.buildStamp.slice(0, 8)}` : 'no install'})`);
    const sessCard = [...document.querySelectorAll('.vm-settings-body .vm-card')].find((c) => /^Sessions/.test((c.querySelector('.vm-card-title')?.textContent ?? '').trim()));
    out.push(`${sessCard ? 'PASS' : 'FAIL'} the Sessions history is in the window (${sessCard?.querySelector('.vm-sess-more')?.textContent.trim() ?? 'no card'})`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  }
  return out;
})();
