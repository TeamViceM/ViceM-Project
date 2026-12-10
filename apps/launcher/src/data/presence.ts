// Presence for the surfaces — one batched fetch per distinct id-set, re-read
// when the brain says something changed (a friend moved: vicem:presence) and
// on every servers poll (the seam's listServers fires vicem:servers) — the
// brain drifts presence on its own tick and pushes nothing. Absent = offline.

import { useEffect, useState } from 'react';
import type { Presence } from '../types/presence';
import { dataSource } from './dataSource';

/** The same slice, entry for entry — an unchanged re-read keeps the Map's
 *  identity, so the surfaces that hold it do not re-render on every poll
 *  (the sticky-fit sweep in rail-fit.js measures exactly that stillness). */
function sameSlice(a: Map<string, Presence>, b: Map<string, Presence>): boolean {
  if (a.size !== b.size) return false;
  for (const [id, p] of a) {
    const q = b.get(id);
    if (!q || q.serverId !== p.serverId || q.since !== p.since || q.inGame !== p.inGame) return false;
  }
  return true;
}

export function usePresence(ids: readonly string[]): Map<string, Presence> {
  const key = [...new Set(ids)].sort().join(',');
  const [map, setMap] = useState<Map<string, Presence>>(() => new Map());
  useEffect(() => {
    let live = true;
    const load = () => {
      dataSource.getPresence(key ? key.split(',') : []).then((list) => {
        if (!live) return;
        const next = new Map<string, Presence>(list.map((p) => [p.id, p]));
        setMap((prev) => (sameSlice(prev, next) ? prev : next));
      });
    };
    load();
    window.addEventListener('vicem:presence', load);
    window.addEventListener('vicem:servers', load);
    return () => {
      live = false;
      window.removeEventListener('vicem:presence', load);
      window.removeEventListener('vicem:servers', load);
    };
  }, [key]);
  return map;
}
