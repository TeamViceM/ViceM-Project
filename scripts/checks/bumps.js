// Logic checks for data/bumps.ts — run in the debug Chrome on any page:
//   python scripts/cdp.py --eval "$(cat scripts/checks/bumps.js)"
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)

  const m = await import('/src/data/bumps.ts');
  const ds = (await import('/src/data/dataSource.ts')).dataSource;
  // a session-long brain remembers every forced bump (bumps-sim's +100 on
  // fight-club eases back over ~20 minutes) — start from the seed, as a
  // fresh brain would be
  await fetch(`${(window.__vicem?.serveUrl ?? 'http://127.0.0.1:8901')}/v1/dev/reset`, { method: 'POST' });
  const list = await ds.listServers();
  const by = Object.fromEntries(list.map((s) => [s.id, s]));
  const t = (name, ok) => `${ok ? 'PASS' : 'FAIL'} ${name}`;
  const now = new Date();
  return [
    t('ladder: <5 none, 5 rising, 15 buzzing, 35 on fire',
      m.bumpTierOf(4) === null && m.bumpTierOf(5) === 'rising' && m.bumpTierOf(14) === 'rising' &&
      m.bumpTierOf(15) === 'buzzing' && m.bumpTierOf(35) === 'on fire'),
    t('rail top 5 by seeds',
      JSON.stringify(m.rankByBumps(list).slice(0, 5).map((s) => s.id)) ===
        JSON.stringify(['port-gellhorn-milsim', 'hafen-nights', 'rockridge', 'vice-shores', 'ambrosia-dm'])),
    t('unbumped servers stay off the rail', m.rankByBumps(list).every((s) => (s.bumps?.last24h ?? 0) > 0)),
    t('kelly-cnr (51k h) is established', !m.isBumpable(by['kelly-cnr']) && m.bumpBlockReason(by['kelly-cnr'], true, 3) === 'established'),
    t('mount-kalaga (rough) fails the quality floor', m.bumpBlockReason(by['mount-kalaga'], true, 3) === 'quality'),
    t('crosstown (notorious) fails the quality floor', m.bumpBlockReason(by['crosstown'], true, 3) === 'quality'),
    t('vice-drift (mixed) is bumpable — middling is not bad', m.isBumpable(by['vice-drift']) && m.bumpBlockReason(by['vice-drift'], true, 3) === null),
    t('hafen-nights unrated-but-new is bumpable', m.isBumpable(by['hafen-nights'])),
    t('unplayed wins over everything', m.bumpBlockReason(by['fight-club'], false, 0) === 'unplayed'),
    t('budget wall', m.bumpBlockReason(by['fight-club'], true, 0) === 'budget'),
    t('open', m.bumpBlockReason(by['fight-club'], true, 3) === null),
    t('your bump adds 1 to both windows', JSON.stringify(m.withYourBump(by['fight-club'], { 'fight-club': 'x' }).bumps) ===
        JSON.stringify({ last24h: by['fight-club'].bumps.last24h + 1, last7d: by['fight-club'].bumps.last7d + 1 })),
    t('budget is a rate (yesterday spends nothing today)',
      m.budgetOf({ a: now.toISOString(), b: new Date(now.getTime() - 3 * 86400000).toISOString() }, now).used === 1 &&
      m.budgetOf({ a: now.toISOString() }, now).left === m.BUMP_DAILY_BUDGET - 1),
    t('age text + hours left', m.bumpAgeText(new Date(now.getTime() - 3 * 3600000).toISOString(), now) === '3h ago' &&
      m.bumpHoursLeft(new Date(now.getTime() - 3600000).toISOString(), now) === 71),
    t('cast + withdraw round trip',
      (() => {
        // never assume an empty wallet — live bumps may already be there
        const base = m.budgetOf(JSON.parse(S.getItem('vicem.bumps') ?? '{}'), now).left;
        const a = m.castBump('__check__', now);
        const b = m.withdrawBump('__check__', now);
        return a.left === Math.max(0, base - 1) && b.left === base;
      })()),
  ];
})()
