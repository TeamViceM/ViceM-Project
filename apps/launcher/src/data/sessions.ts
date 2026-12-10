// The session store — one reactive copy of "when did YOU last join X".
//
// ONE store: recordJoin() is the only writer, every
// reader subscribes, and a join made on any page flows into every surface
// on every other page — including pages not yet mounted (the snapshot is
// module state, so it's already fresh when a page remounts). One copy per
// page would drift, and drifting copies break the personal surfaces
// (Continue, jump-back-in, History) page by page.

import { useSyncExternalStore } from 'react';
import { loadPlayedMap, loadSessionCounts, markPlayed, type SessionCounts } from './community';
import { withSmoothUpdate } from './smooth';
import { serverById } from './serverCache';
import { recordAttendance } from './attended';

type PlayedMap = Record<string, string>;

const listeners = new Set<() => void>();
let snapshot: PlayedMap = loadPlayedMap();
let counts: SessionCounts = loadSessionCounts();

function refresh(): void {
  snapshot = loadPlayedMap();
  counts = loadSessionCounts();
  for (const l of listeners) l();
}

/** Cache-style getter for useSyncExternalStore — stable reference between
 *  writes (a localStorage read allocates a fresh object per call, which
 *  would send React into an infinite re-render). */
export function getPlayedMap(): PlayedMap {
  return snapshot;
}

export function subscribePlayed(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Re-read the stores — for a reset that bypasses recordJoin. */
export function refreshSessions(): void {
  refresh();
}

/** The one way a session enters the record. markPlayed writes storage; the
 *  FLIP pass glides the surfaces that reorder because of it (jump chips,
 *  history rows) instead of snapping them — same animation contract as the
 *  showcase polls. A join while one of the server's events is live is
 *  ATTENDANCE — recorded here, on the same path every join takes, so no
 *  surface's join can miss it (data/attended.ts). */
export function recordJoin(id: string): void {
  markPlayed(id);
  const server = serverById(id);
  if (server) recordAttendance(server);
  withSmoothUpdate(refresh);
}

/** Reactive played map for components — a join recorded anywhere re-renders
 *  every consumer of this hook. */
export function usePlayedMap(): PlayedMap {
  return useSyncExternalStore(subscribePlayed, getPlayedMap);
}

/** Sessions per server, reactive on the same store. */
export function useSessionCounts(): SessionCounts {
  return useSyncExternalStore(subscribePlayed, () => counts);
}
