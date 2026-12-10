// The runtime manager over the wire:
// the catalog, the REAL preflight on the machine that runs it, the profile pick, the strip and
// Settings → Game, the session handshake's presence merge. NO launch — a check
// never starts the game (/v1/runtime/launch is not called here at all).
// Headless 9224 ONLY (it writes the home's state.json: profile, lastPreflight).
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  // the service is reached the way the UI reaches it: HTTP in the browser loop,
  // IPC in the window — the transport is on the handle (`raw` gives the status too)
  const wire = window.__vicem.wire;
  const call = async (path, body) => {
    try {
      const r = await wire.raw('POST', path, body === undefined ? {} : body);
      return { status: r.status, json: r.json };
    } catch (e) {
      return { status: 0, json: { error: String(e?.message ?? e) } };
    }
  };
  const get = async (path) => (await wire.raw('GET', path)).json;
  const hello = (pid) => ({ proto: 1, plugin: 'fake-0.1.0', pid, exe: 'victory.exe', exeSha256: 'ab'.repeat(32) });
  try {
    // ---- 0 never touch a live session: a check does not launch, stop or poke one
    const st0 = await get('/v1/runtime');
    if (st0.session?.phase !== 'idle') return [`SKIP the runtime check — a session is ${st0.session?.phase}; a check never touches one`];
    // ---- 1 the catalog over the wire
    const st = await get('/v1/runtime');
    const e0 = st.entries?.[0];
    out.push(`${st.entries?.length === 1 && e0?.entry?.id === 'victory-nvidia' ? 'PASS' : 'FAIL'} the entry (${st.entries?.length})`);
    out.push(`${e0?.entry?.pin?.commit === '829188e969ff' && e0?.entry?.pin?.tag === 'v2026.11.28.03' ? 'PASS' : 'FAIL'} the pin (${e0?.entry?.pin?.commit})`);
    out.push(`${e0?.entry?.agility?.dllSha256?.startsWith('8a23d826') && e0?.entry?.agility?.version === '1.614.1' ? 'PASS' : 'FAIL'} the Agility pin`);
    out.push(`${e0?.entry?.profiles?.length === 5 ? 'PASS' : 'FAIL'} five profiles (${e0?.entry?.profiles?.length})`);
    out.push(`${st.session?.phase === 'idle' ? 'PASS' : 'FAIL'} idle before the check`);
    out.push(`${st.posture?.lines?.length === 3 && st.posture.lines[0].text.includes('never gets internet') && st.posture.lines[0].ok === true ? 'PASS' : 'FAIL'} the posture is stated as facts (${st.posture?.lines?.length} lines)`);
    out.push(`${typeof st.home === 'string' && st.home.length > 3 && st.pipe === 'vicem-sixm' ? 'PASS' : 'FAIL'} the home and the pipe are named (${st.home})`);
    // ---- 2 the preflight on the real hardware (no launch): the service's rules, whatever the card
    const pf = await call('/v1/runtime/preflight');
    const p = pf.json;
    // the class table, as the service states it: by the card's memory
    const cls = (v) => (v <= 6143 ? '4gb-menus' : v <= 8191 ? '8gb-safe' : v <= 14335 ? '12gb-standard' : '16gb-full');
    out.push(`${pf.status === 200 && typeof p?.gpu?.name === 'string' && p.gpu.name.length > 0 && p.gpu.vramMb >= 256 ? 'PASS' : 'FAIL'} the card as DXGI reads it (${p?.gpu?.name} · ${p?.gpu?.vramMb} MB)`);
    out.push(`${p?.gpu?.dlss === (p?.gpu?.vendor === 'nvidia' && /RTX/i.test(p?.gpu?.name ?? '')) ? 'PASS' : 'FAIL'} DLSS for an RTX card only (${p?.gpu?.dlss})`);
    out.push(`${Number.isInteger(p?.os?.build) && p.os.build >= 10240 && p?.agilityRequired === (p.os.build < 22000) ? 'PASS' : 'FAIL'} the Windows build, and Agility mandatory below 22000 (build ${p?.os?.build})`);
    out.push(`${p?.ramMb >= 4096 && Number.isFinite(p?.pageFileMb) ? 'PASS' : 'FAIL'} the RAM and the page file (${p?.ramMb} · ${p?.pageFileMb})`);
    out.push(`${p?.class === cls(p?.gpu?.vramMb) ? 'PASS' : 'FAIL'} the class follows the card's memory (${p?.class})`);
    const block = p?.findings?.find((f) => f.level === 'block');
    const blockedRight = e0?.install === null ? !!block : true; // installed: the findings are the machine's to state
    out.push(`${blockedRight ? 'PASS' : 'FAIL'} ${e0?.install === null ? 'blocked until the runtime is installed and the probe answers' : 'installed: the findings are what the machine says'} (${block ? block.text : 'no block'})`);
    out.push(`${p?.findings?.some((f) => f.level === 'info' && f.text.includes('menus run')) === (p?.gpu?.vramMb < 8192) ? 'PASS' : 'FAIL'} the honest expectation is stated under 8 GB of VRAM`);
    const after = await get('/v1/runtime');
    out.push(`${after.preflight?.gpu?.name === p?.gpu?.name ? 'PASS' : 'FAIL'} the read is remembered in the status`);
    // ---- 3 the profile pick persists; an unknown is refused
    const pick = await call('/v1/runtime/profile', { id: '4gb-menus' });
    out.push(`${pick.status === 200 && (await get('/v1/runtime')).profile === '4gb-menus' ? 'PASS' : 'FAIL'} the profile is picked and remembered`);
    const bad = await call('/v1/runtime/profile', { id: 'nope' });
    out.push(`${bad.status === 400 && (await get('/v1/runtime')).profile === '4gb-menus' ? 'PASS' : 'FAIL'} an unknown profile is refused (${bad.json?.error})`);
    // ---- 4 the session handshake over HTTP (phase A): the presence merge
    const h = await call('/v1/session/handshake', { playerId: 'vacay_mike', runtime: 'victory-nvidia', profile: '4gb-menus', hello: hello(4242) });
    out.push(`${h.status === 200 && h.json?.session === 'vacay_mike' && h.json?.beatMs === 1000 ? 'PASS' : 'FAIL'} a hello opens a session (${h.status})`);
    const wrong = await call('/v1/session/handshake', { playerId: 'noor', runtime: 'victory-nvidia', profile: '4gb-menus', hello: { ...hello(1), proto: 2 } });
    out.push(`${wrong.status === 400 ? 'PASS' : 'FAIL'} a foreign proto is refused (${wrong.status})`);
    const pr = await call('/v1/presence', { ids: ['vacay_mike', 'noor'] });
    const mike = pr.json?.find((x) => x.id === 'vacay_mike');
    out.push(`${mike?.inGame === true && mike?.serverId === undefined && mike?.since?.endsWith('Z') ? 'PASS' : 'FAIL'} an in-game player is marked; in the menus the session is the truth (${JSON.stringify(mike).replace(/"/g, '')})`);
    const list = await get('/v1/sessions');
    out.push(`${list?.length === 1 && list[0]?.playerId === 'vacay_mike' && list[0]?.beats === 0 ? 'PASS' : 'FAIL'} one session listed`);
    const beat = await call('/v1/session/beat', { session: 'vacay_mike' });
    const gone = await call('/v1/session/beat', { session: 'noor' });
    out.push(`${beat.json?.beats === 1 && gone.status === 409 ? 'PASS' : 'FAIL'} a beat counts; a stranger has no session (${beat.status}/${gone.status})`);
    const ui = await window.__vicem.players.presence(['vacay_mike']);
    out.push(`${ui?.[0]?.inGame === true ? 'PASS' : 'FAIL'} the UI's own presence read carries inGame`);
    const exp = await call('/v1/dev/expire', { afterMs: 5001 });
    out.push(`${exp.json?.ended?.length === 1 && exp.json.ended[0] === 'vacay_mike' ? 'PASS' : 'FAIL'} a silent session expires after the timeout (${exp.json?.ended})`);
    const pr2 = await call('/v1/presence', { ids: ['vacay_mike'] });
    out.push(`${pr2.json?.[0]?.inGame === undefined && pr2.json?.[0]?.serverId ? 'PASS' : 'FAIL'} the brain's presence is back (${pr2.json?.[0]?.serverId})`);
    // ---- 5 the UI: the strip and Settings → Game. The strip's control is READ,
    // never clicked — it is Play once the box is set up, and a check does not
    // launch the game. Settings opens through the rail's item or the account menu.
    for (let i = 0; i < 40 && !document.querySelector('.vm-game-strip[data-state]'); i++) await sleep(100);
    const strip = document.querySelector('.vm-game-strip');
    out.push(`${!!strip ? 'PASS' : 'FAIL'} the strip mounts`);
    out.push(`${strip && /Grand Theft Auto VI/.test(strip.textContent) ? 'PASS' : 'FAIL'} the strip names the game`);
    const state = strip?.dataset.state ?? '';
    out.push(`${state === (e0?.install ? (block ? 'blocked' : 'ready') : 'not-set-up') ? 'PASS' : 'FAIL'} the strip's state follows the setup (${state})`);
    const control = strip?.querySelector('.vm-game-strip-btn button')?.textContent.trim() ?? '';
    const wants = state === 'running' ? 'Stop' : state === 'ready' ? 'Play' : 'Settings';
    out.push(`${control === wants && !strip.querySelector('.vm-game-strip-btn svg') ? 'PASS' : 'FAIL'} the strip's control reads ${wants}, plain (${control})`);
    const railSettings = document.querySelector('.vm-nav-item[title="Settings"]');
    if (railSettings) {
      railSettings.click();
    } else {
      document.querySelector('[aria-haspopup="menu"]').click();
      for (let i = 0; i < 20 && !document.querySelector('.vm-am-item'); i++) await sleep(50);
      [...document.querySelectorAll('.vm-am-item')].find((x) => x.textContent.trim() === 'Settings').click();
    }
    for (let i = 0; i < 50 && !document.querySelector('.vm-settings-body .vm-game-facts'); i++) await sleep(100);
    const facts = document.querySelector('.vm-settings-body .vm-game-facts');
    out.push(`${facts && facts.textContent.includes(String(p?.gpu?.name)) && facts.textContent.includes(`build ${p?.os?.build}`) ? 'PASS' : 'FAIL'} Settings → Game shows the preflight read (${facts?.textContent?.slice(0, 60)})`);
    const rows = document.querySelector('.vm-settings-body .vm-card')?.textContent ?? '';
    out.push(`${/Game folder/.test(rows) && /Runtime/.test(rows) && /Agility SDK/.test(rows) && /Profile/.test(rows) ? 'PASS' : 'FAIL'} the rows are there`);
    // ---- 5a F2/F6: the two long jobs have their controls (never a check's click —
    //   minutes each); their records are on the wire; their stops are refused when idle
    const gameButton = (re) => [...document.querySelectorAll('.vm-settings-body button')].find((b) => re.test(b.textContent));
    out.push(`${gameButton(/^Build from source$/) && gameButton(/^Build from source$/).disabled === false ? 'PASS' : 'FAIL'} the Runtime row offers Build from source (left alone)`);
    out.push(`${e0?.install && gameButton(/^Pre-warm( again)?$/) ? 'PASS' : 'FAIL'} the Pre-warm row is there for an installed runtime (left alone)`);
    const st2 = await get('/v1/runtime');
    out.push(`${st2.buildProgress === null && st2.prewarmProgress === null ? 'PASS' : 'FAIL'} no build or pre-warm is running (${st2.buildProgress?.phase ?? '-'} · ${st2.prewarmProgress?.pct ?? '-'})`);
    out.push(`${st2.build === null || (st2.build.stamp?.length === 64 && typeof st2.build.log === 'string') ? 'PASS' : 'FAIL'} the build record's shape (${st2.build ? `${st2.build.stamp.slice(0, 8)} · exit ${st2.build.exit}` : 'none yet'})`);
    out.push(`${st2.prewarm === null || (typeof st2.prewarm.atMs === 'number' && typeof st2.prewarm.buildStamp === 'string') ? 'PASS' : 'FAIL'} the pre-warm record's shape (${st2.prewarm ? `for ${st2.prewarm.buildStamp.slice(0, 8)}` : 'none yet'})`);
    out.push(`${st2.entries?.[0]?.install === null || 'buildStamp' in st2.entries[0].install ? 'PASS' : 'FAIL'} the install carries its build stamp field (${st2.entries?.[0]?.install?.buildStamp ?? 'a local build'})`);
    const sb = await call('/v1/runtime/build/stop', {});
    out.push(`${sb.status === 400 && /no build/.test(sb.json?.error ?? '') ? 'PASS' : 'FAIL'} a stop with no build is refused (${sb.json?.error})`);
    const sp = await call('/v1/runtime/prewarm/stop', {});
    out.push(`${sp.status === 400 && /no pre-warm/.test(sp.json?.error ?? '') ? 'PASS' : 'FAIL'} a stop with no pre-warm is refused (${sp.json?.error})`);
    const profiles = document.querySelectorAll('.vm-game-profile');
    out.push(`${profiles.length === 5 && document.querySelectorAll('.vm-game-profile.on').length === 1 && /4 GB — menus/.test(document.querySelector('.vm-game-profile.on')?.textContent ?? '') ? 'PASS' : 'FAIL'} five profiles, the pick marked (${profiles.length})`);
    out.push(`${/the game never gets internet/.test(document.querySelector('.vm-settings-body')?.textContent ?? '') ? 'PASS' : 'FAIL'} the launch checklist states the posture`);
    // ---- 5c the Sessions card: every run on the wire has its row — the real ones
    //   listed, the checks' stand-ins behind one line; a row opens its details
    const sessCard = [...document.querySelectorAll('.vm-settings-body .vm-card')].find((c) => /^Sessions/.test((c.querySelector('.vm-card-title')?.textContent ?? '').trim()));
    const reals = st2.sessions?.filter((s) => !s.fake) ?? [];
    const checkRuns = st2.sessions?.filter((s) => s.fake) ?? [];
    const sessRows = () => [...document.querySelectorAll('.vm-sess-row')];
    const checkLine = () => [...document.querySelectorAll('.vm-sess-more')].find((b) => /check run/.test(b.textContent)) ?? null;
    out.push(`${sessCard && Array.isArray(st2.sessions) ? 'PASS' : 'FAIL'} the Sessions card is there (${st2.sessions?.length ?? 'no'} runs on the wire)`);
    out.push(`${sessRows().length === Math.min(reals.length, 15) && (reals.length ? !/No sessions yet/.test(sessCard?.textContent ?? '') : /No sessions yet/.test(sessCard?.textContent ?? '')) ? 'PASS' : 'FAIL'} one row per real run, or the empty words (${sessRows().length} rows · ${reals.length} real)`);
    const firstReal = reals[0];
    out.push(`${!firstReal || (sessRows()[0] && new RegExp(`${firstReal.how}.*exit ${firstReal.exitCode}`).test(sessRows()[0].textContent)) ? 'PASS' : 'FAIL'} a real row carries the wire's words (${firstReal ? `${firstReal.how} · exit ${firstReal.exitCode}` : 'no real run yet'})`);
    out.push(`${checkLine() && new RegExp(`^(also )?${checkRuns.length} check run`).test(checkLine().textContent.trim()) ? 'PASS' : 'FAIL'} the check runs are counted on one line, not listed (${checkRuns.length} · ${checkLine()?.textContent.trim() ?? 'no line'})`);
    if (checkLine()) {
      checkLine().click();
      await sleep(150);
      out.push(`${sessRows().length === Math.min(reals.length, 15) + checkRuns.length ? 'PASS' : 'FAIL'} the line lists them (${sessRows().length} rows)`);
      checkLine().click();
      await sleep(150);
      out.push(`${sessRows().length === Math.min(reals.length, 15) ? 'PASS' : 'FAIL'} and folds them back (${sessRows().length} rows)`);
    }
    // a row to open: the real ones, else the check runs behind their line
    if (!sessRows().length && checkLine()) {
      checkLine().click();
      await sleep(150);
    }
    const anyRow = sessCard?.querySelector('.vm-sess-row');
    if (!anyRow) {
      out.push('SKIP no run to open');
    } else {
      anyRow.click();
      await sleep(150);
      const detail = sessCard.querySelector('.vm-sess-detail');
      out.push(`${detail && anyRow.getAttribute('aria-expanded') === 'true' && /\.log/.test(detail.textContent) ? 'PASS' : 'FAIL'} a row opens its details, the log's path among them (${detail?.textContent.slice(0, 60)})`);
      anyRow.click();
      await sleep(150);
      out.push(`${!sessCard.querySelector('.vm-sess-detail') && anyRow.getAttribute('aria-expanded') === 'false' ? 'PASS' : 'FAIL'} and closes again`);
    }
    // ---- 5b a refusal's words reach the screen, outlive the re-poll, clear on the next action
    const button = (re) => [...document.querySelectorAll('.vm-settings-body button')].find((b) => re.test(b.textContent));
    const type = (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    button(/Install from a build folder/).click();
    for (let i = 0; i < 20 && !document.querySelector('input[aria-label="Build folder"]'); i++) await sleep(50);
    const installBtn = () => button(/^Install$/);
    out.push(`${installBtn()?.disabled === true ? 'PASS' : 'FAIL'} Install waits for a folder`);
    type(document.querySelector('input[aria-label="Build folder"]'), 'D:\\nope');
    await sleep(100);
    out.push(`${installBtn()?.disabled === false ? 'PASS' : 'FAIL'} Install is live once a folder is typed`);
    installBtn().click();
    for (let i = 0; i < 30 && !document.querySelector('.vm-game-error'); i++) await sleep(100);
    const words = document.querySelector('.vm-game-error')?.textContent ?? '';
    out.push(`${/no target\/release\/victory.exe under D:\\nope/.test(words) && /release folder/.test(words) ? 'PASS' : 'FAIL'} a wrong folder says what it looked for (${words.slice(0, 90)})`);
    await sleep(500);
    out.push(`${(document.querySelector('.vm-game-error')?.textContent ?? '') === words && words !== '' ? 'PASS' : 'FAIL'} the words outlive the re-poll`);
    document.querySelector('.vm-game-profile.on').click();
    for (let i = 0; i < 30 && document.querySelector('.vm-game-error'); i++) await sleep(100);
    out.push(`${!document.querySelector('.vm-game-error') ? 'PASS' : 'FAIL'} the next action clears them`);
    button(/^Cancel$/).click();
    await sleep(100);
    out.push(`${!document.querySelector('input[aria-label="Build folder"]') ? 'PASS' : 'FAIL'} the build row closes`);
    document.querySelector('.vm-game-profile:not(.on)').click();
    await sleep(600);
    const repicked = (await get('/v1/runtime')).profile;
    out.push(`${repicked === '4gb-world-attempt' && document.querySelectorAll('.vm-game-profile.on').length === 1 ? 'PASS' : 'FAIL'} a pick goes through the seam (${repicked})`);
    await call('/v1/runtime/profile', { id: '4gb-menus' });
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Home').click();
    for (let i = 0; i < 40 && !document.querySelector('.vm-game-strip[data-state]'); i++) await sleep(100);
    out.push(`${!!document.querySelector('.vm-game-strip') ? 'PASS' : 'FAIL'} back on Home the strip is still there`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  }
  return out;
})();
