// What the app has seen of the masterlist, by id — names and avatars for
// cards that only hold an id. The seam remembers every list it serves
// (dataSource.ts); nothing here ever fetches.

import { useSyncExternalStore } from 'react';
import type { GameServer } from '../types/server';

let byId = new Map<string, GameServer>();
let list: GameServer[] = [];
const listeners = new Set<() => void>();

export function rememberServers(next: GameServer[]): void {
  list = next;
  byId = new Map(next.map((s) => [s.id, s]));
  for (const l of listeners) l();
}

/** A query's batch into the remembered list — upsert by id, new ids appended
 *  in answer order — and the merged list back (the Servers page runs its
 *  state on it: the cache IS its list, so a page that leaves and comes back
 *  shows the rows at once while its next pass refreshes them in place). */
export function mergeServers(batch: GameServer[]): GameServer[] {
  const next = [...list];
  for (const s of batch) {
    const i = next.findIndex((x) => x.id === s.id);
    if (i === -1) next.push(s);
    else next[i] = s;
  }
  rememberServers(next);
  return next;
}

/** What the app has seen of the masterlist — the polled records, events
 *  and all. Non-reactive; the derivation reads it (data/achievements.ts). */
export function seenServers(): GameServer[] {
  return list;
}

export function serverById(id: string): GameServer | undefined {
  return byId.get(id);
}

export function serverName(id: string): string {
  return byId.get(id)?.name ?? id;
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** Reactive server name — the id until the first list lands. */
export function useServerName(id: string): string {
  return useSyncExternalStore(subscribe, () => serverName(id));
}

/** Reactive record for a row (undefined until the first list lands). */
export function useServer(id: string): GameServer | undefined {
  return useSyncExternalStore(subscribe, () => serverById(id));
}

/** The whole remembered list, reactive. */
export function useServers(): GameServer[] {
  return useSyncExternalStore(subscribe, () => list);
}
