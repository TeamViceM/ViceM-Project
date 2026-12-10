// Module instrumentation — Steam's "traffic breakdown per placement"
// discipline: every surface (tab, facet, row, join) counts impressions and
// clicks separately, from day one, so v2 ranking decisions have data.
//
// Dev-only. In the browser console: __vicem.dump() prints the table.

const counters = new Map<string, number>();

export function track(name: string): void {
  if (!import.meta.env.DEV) return;
  counters.set(name, (counters.get(name) ?? 0) + 1);
}

export function dumpTrack(): void {
  if (counters.size === 0) {
    console.info('[vicem] no instrumentation events yet');
    return;
  }
  const rows: (readonly [string, number])[] = [...counters.entries()];
  console.table(rows);
}

if (import.meta.env.DEV) {
  // merge, don't assign — dataSource.ts puts its surge demo hook on this
  // namespace too, and module order decides who runs last
  const w = window as unknown as { __vicem?: Record<string, unknown> };
  w.__vicem = { ...(w.__vicem ?? {}), dump: dumpTrack };
}
