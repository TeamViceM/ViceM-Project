// The mock must breathe: __vicem.bumps() adds community bumps and the rail
// re-ranks. The brain eases the +100 back over its next ticks.
(async () => {
  const m = await import('/src/data/bumps.ts');
  const ds = (await import('/src/data/dataSource.ts')).dataSource;
  const before = (await ds.listServers()).find((s) => s.id === 'fight-club').bumps.last24h;
  if (typeof window.__vicem.bumps !== 'function') return ['FAIL __vicem.bumps is not exposed'];
  await window.__vicem.bumps('fight-club', 100); // over the wire: landed before the read
  const list = await ds.listServers();
  const after = list.find((s) => s.id === 'fight-club').bumps;
  return [
    `${after.last24h === before + 100 && after.last7d >= 100 ? 'PASS' : 'FAIL'} demo hook adds to both windows (${before} → ${after.last24h})`,
    `${m.rankByBumps(list)[0].id === 'fight-club' ? 'PASS' : 'FAIL'} fight-club now leads the rail`,
    `${list.filter((s) => s.bumps).length === 12 ? 'PASS' : 'FAIL'} 12 servers carry bumps, no more`,
  ];
})()
