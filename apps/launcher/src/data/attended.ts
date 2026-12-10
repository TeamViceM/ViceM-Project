// Event attendance — the ONE fact XP needs that is recorded rather than
// derived. The brain stamps event windows around "now" and moves them on
// every restart, so "was that join inside the event?" cannot be read back
// later; the join path writes it here, the way RSVPs are a store of their
// own. Each record carries what its badge needs (title, tag, server), so a
// badge survives the event leaving the window.

import { useSyncExternalStore } from 'react';
import type { EventTag, GameServer } from '../types/server';
import * as storage from './storage';
import { eventState } from './events';

export interface Attendance {
  at: string;
  title: string;
  tag: EventTag;
  serverId: string;
}

export type Attended = Record<string, Attendance>;

const K = 'vicem.attended';
const listeners = new Set<() => void>();
let snapshot: Attended = loadAttended();

export function loadAttended(): Attended {
  return storage.read<Attended>(K) ?? {};
}

function notify(): void {
  for (const l of listeners) l();
}

/** Record a join on `server` against every event of its that is live now.
 *  Returns the event ids newly recorded (a second visit to the same event
 *  is one badge — the first attendance is the one kept). */
export function recordAttendance(server: GameServer, now: number = Date.now()): string[] {
  const live = (server.events ?? []).filter((e) => eventState(e, now) === 'live');
  if (live.length === 0) return [];
  const next = { ...snapshot };
  const added: string[] = [];
  for (const e of live) {
    if (next[e.id]) continue;
    next[e.id] = { at: new Date(now).toISOString(), title: e.title, tag: e.tag, serverId: server.id };
    added.push(e.id);
  }
  if (added.length === 0) return [];
  snapshot = next;
  storage.write(K, next);
  notify();
  return added;
}

/** Re-read what the file holds. The snapshot is taken when this module loads
 *  — BEFORE the store's cache fills (main.tsx) — so without this a reload
 *  showed no earlier attendance, and the next join wrote `{ ...snapshot }`
 *  over the records it had never seen — five in the file, none on the
 *  page. The boot's `sync` and the checks'
 *  call it, like the session and bump snapshots. */
export function reloadAttended(): void {
  snapshot = loadAttended();
  notify();
}

/** Dev/check: wipe it (the reset's way). */
export function clearAttended(): void {
  snapshot = {};
  storage.remove(K);
  notify();
}

export function useAttended(): Attended {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => snapshot,
  );
}
