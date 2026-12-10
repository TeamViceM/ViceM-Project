// The masterlist service over HTTP.
// Runs in the browser against the dev server the Vite plugin spawned
// (127.0.0.1:8901, --dev): the wire contract, the tick end to end, the dev
// routes. Headless 9224 ONLY — it forces surges, bumps, the clock, presence.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const base = window.__vicem?.serveUrl ?? 'http://127.0.0.1:8901';
  const out = [];
  const j = async (path, init) => {
    const r = await fetch(base + path, init);
    if (!r.ok) throw new Error(`${path} → ${r.status}`);
    return r.json();
  };
  const post = (path, body) => j(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const health = await j('/health');
    out.push(`${health.ok === true ? 'PASS' : 'FAIL'} the server answers /health (${base})`);
    // the brain may have run for hours and remembers every forced bump, slid
    // clock and drift — start from its seed, the fresh page load the TS
    // mock's checks got for free (the seed itself is a cargo test too)
    await post('/v1/dev/reset', {});
    const servers = await j('/v1/servers');
    out.push(`${servers.length === 20 && servers.every((s) => s.owner?.id && s.owner?.handle && Array.isArray(s.events)) ? 'PASS' : 'FAIL'} twenty servers, each stamped with its owner and its events (${servers.length})`);
    out.push(`${servers.filter((s) => s.achievements?.length).length === 7 && servers.every((s) => s.highlights?.length) ? 'PASS' : 'FAIL'} seven servers publish achievements; every server has highlights`);
    const keys = servers.find((s) => s.id === 'keys-racing');
    out.push(`${keys.events.length === 2 && keys.events.every((e) => e.goingPlayers?.length >= 2 && e.goingPlayers?.length <= 4 && e.startsAt.endsWith('Z') && e.endsAt) ? 'PASS' : 'FAIL'} Keys Racing carries two events with 2–4 attendees each and ISO stamps (${keys.events.map((e) => e.goingPlayers.length).join(' / ')})`);
    out.push(`${keys.playerHistory?.length === 12 && keys.playerHistory[keys.playerHistory.length - 1] === keys.players ? 'PASS' : 'FAIL'} playerHistory is twelve points ending at the live count`);
    const owner = await j(`/v1/players/${keys.owner.id}`);
    out.push(`${owner?.handle === keys.owner.handle ? 'PASS' : 'FAIL'} the stamped owner resolves to a roster record (${keys.owner.handle})`);
    // ---- the query lifecycle:
    // open → read by cursor as servers answer → close; a deadline, a filter,
    // a limit, an ids re-probe, one ping
    // one pass to done, a read at a time: the rows accumulate, and how many
    // reads landed rows IS the streaming
    const read = async (ticket) => {
      let b = ticket.batch;
      const rows = [...b.servers];
      let landed = b.servers.length ? 1 : 0;
      for (let i = 0; !b.done && i < 60; i++) {
        await sleep(100);
        b = await j(`/v1/servers/query/${ticket.queryId}?cursor=${b.cursor}`);
        if (b.servers.length) landed++;
        rows.push(...b.servers);
      }
      return { b, rows, landed };
    };
    const t0 = Date.now();
    const ticket = await post('/v1/servers/query', {});
    const qid = ticket.queryId;
    const first = ticket.batch;
    out.push(`${typeof qid === 'number' && first.total === 20 && first.done === false && first.servers.length === 0 ? 'PASS' : 'FAIL'} a query opens with nothing answered yet (id ${qid}, total ${first.total})`);
    const { b: last, rows, landed } = await read(ticket);
    const got = new Set(rows.map((s) => s.id));
    out.push(`${landed >= 3 && got.size === 20 && last.answered === 20 && servers.every((s) => got.has(s.id)) ? 'PASS' : 'FAIL'} the list streams in: ${landed} reads landed rows over ${Date.now() - t0} ms, ${last.answered}/${last.total} at done, the same twenty as /v1/servers`);
    out.push(`${rows.every((s) => s.owner?.id && Array.isArray(s.events)) ? 'PASS' : 'FAIL'} a streamed record carries the one-shot list's stamps`);
    const closed = await j(`/v1/servers/query/${qid}`, { method: 'DELETE' });
    const vanished = await fetch(`${base}/v1/servers/query/${qid}?cursor=0`);
    out.push(`${closed.ok === true && vanished.status === 404 ? 'PASS' : 'FAIL'} a closed query is gone (${vanished.status})`);
    const cutT = await post('/v1/servers/query', { deadlineMs: 1 });
    const cut = (await read(cutT)).b;
    out.push(`${cut.done === true && cut.answered < 20 && cut.servers.length === cut.answered ? 'PASS' : 'FAIL'} a deadline ends the pass with its stragglers uncounted (${cut.answered}/${cut.total} answered)`);
    const fT = await post('/v1/servers/query', { filter: 'vice' });
    const { b: f, rows: frows } = await read(fT);
    const vicer = (s) => `${s.name} ${s.host} ${s.tags.join(' ')}`.toLowerCase().includes('vice');
    out.push(`${f.total < 20 && f.total > 0 && f.done && frows.length === f.total && frows.every(vicer) ? 'PASS' : 'FAIL'} a filter narrows the scope (${f.total} servers match "vice")`);
    const capped = await post('/v1/servers/query', { limit: 3 });
    out.push(`${capped.batch.total === 3 ? 'PASS' : 'FAIL'} a limit caps the scope (${capped.batch.total})`);
    const rpT = await post('/v1/servers/query', { ids: [keys.id, 'nobody-xyz'] });
    const { b: rp, rows: rrows } = await read(rpT);
    out.push(`${rp.total === 1 && rp.done && rrows.map((s) => s.id).join() === keys.id ? 'PASS' : 'FAIL'} an ids query re-probes exactly the known ids (${rrows.map((s) => s.id).join() || 'none'})`);
    for (const q of [cutT, fT, capped, rpT]) await j(`/v1/servers/query/${q.queryId}`, { method: 'DELETE' }).catch(() => undefined);
    const ping = await post('/v1/servers/ping', { id: keys.id });
    const stranger = await post('/v1/servers/ping', { id: 'nobody-xyz' });
    out.push(`${Math.abs(ping.ping - keys.ping) <= 12 && stranger.ping === null ? 'PASS' : 'FAIL'} a ping is measured for a known id and null for a stranger (${keys.ping} → ${ping.ping})`);
    const l3on = await j('/v1/players/l3on');
    const nobody = await j('/v1/players/nobody-xyz');
    out.push(`${l3on?.handle === 'L3on' && l3on.earned?.length > 0 && l3on.reviews?.length > 0 && nobody === null ? 'PASS' : 'FAIL'} a roster player resolves with earned and reviews; an unknown id is null`);
    const pr = await post('/v1/presence', { ids: ['vacay_mike', 'sofiar', 'nobody-xyz'] });
    out.push(`${pr.length === 1 && pr[0].id === 'vacay_mike' && pr[0].serverId === 'kelly-cnr' && typeof pr[0].since === 'string' ? 'PASS' : 'FAIL'} presence: the seeded friend online, SofiaR and strangers absent (${pr.map((p) => p.id).join(' ')})`);
    // ---- the tick, end to end
    const events = await j('/v1/dev/events');
    out.push(`${events.length === 9 && events[0].serverId && events[0].goingPlayers ? 'PASS' : 'FAIL'} nine events flattened for the checks (${events.length})`);
    const offset = await post('/v1/dev/clock', { offsetMs: -8 * 24 * 3600_000 });
    const aged = await j('/v1/dev/events');
    out.push(`${offset.offsetMs === -8 * 24 * 3600_000 && aged.every((e) => Date.parse(e.endsAt) < Date.now()) ? 'PASS' : 'FAIL'} the clock offset ages every event past its end`);
    await post('/v1/dev/clock', { offsetMs: 0 });
    // a BUMPABLE server with headroom: forced bumps on a server without a
    // bumps record would create a thirteenth one, and the brain remembers
    const target = servers.filter((s) => s.bumps).reduce((a, b) => (b.maxPlayers - b.players > a.maxPlayers - a.players ? b : a));
    await post('/v1/dev/surge', { id: target.id, rate: 12, ticks: 3 });
    await sleep(4500); // one tick
    const after = (await j('/v1/servers')).find((s) => s.id === target.id);
    out.push(`${after.players > target.players ? 'PASS' : 'FAIL'} a forced surge moves the server on the next tick (${target.id}: ${target.players} → ${after.players})`);
    await post('/v1/dev/bumps', { id: target.id, n: 5 });
    const bumped = (await j('/v1/servers')).find((s) => s.id === target.id);
    out.push(`${bumped.bumps.last24h >= (target.bumps?.last24h ?? 0) + 5 ? 'PASS' : 'FAIL'} forced bumps land on the record (${target.bumps?.last24h ?? 0} → ${bumped.bumps.last24h})`);
    await post('/v1/dev/presence', { id: 'sofiar', serverId: 'vice-nights' });
    const forced = await post('/v1/presence', { ids: ['sofiar'] });
    out.push(`${forced[0]?.serverId === 'vice-nights' ? 'PASS' : 'FAIL'} a forced presence is served at once`);
    const drift = await post('/v1/dev/presence/drift', { times: 400 });
    out.push(`${drift.changed > 0 ? 'PASS' : 'FAIL'} the drift changes someone over 400 passes (${drift.changed})`);
    await post('/v1/dev/presence', { id: 'sofiar', serverId: null });
    const gone = await post('/v1/presence', { ids: ['sofiar'] });
    out.push(`${gone.length === 0 ? 'PASS' : 'FAIL'} a forced offline is served at once (SofiaR restored to the seed)`);
    const roster = await j('/v1/dev/roster');
    out.push(`${roster.length === 24 ? 'PASS' : 'FAIL'} the roster over the wire (${roster.length})`);
    // the record is read again right here: the surge's later ticks are still
    // landing and `after` is seconds old by now — a tick between that read and
    // this one failed the line once, in a run that shared the machine
    const pop = await j(`/v1/dev/events/players/${target.id}`);
    const record = (await j('/v1/servers')).find((s) => s.id === target.id);
    out.push(`${pop?.players === record?.players && pop?.history?.length === 12 ? 'PASS' : 'FAIL'} a population read matches the record (${pop?.players} / ${record?.players})`);
    const reset = await post('/v1/dev/reset', {});
    const back = await post('/v1/presence', { ids: ['sofiar'] });
    const twelve = (await j('/v1/servers')).filter((s) => s.bumps).length;
    out.push(`${reset.ok === true && back.length === 0 && twelve === 12 ? 'PASS' : 'FAIL'} a reset is a fresh page load: SofiaR offline, the forced bumps gone (${back.length} online, ${twelve} bumpable)`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  }
  return out;
})()
