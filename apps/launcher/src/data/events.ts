// Events — the time axis on Home. Pure helpers (state, text, ordering) and
// the RSVP store; the components in components/EventStrip.tsx render from
// these. Same discipline as data/community.ts: your RSVP is local state, never
// on the wire; the v2 backend replaces the storage, not the shape.

import { useCallback, useEffect, useState } from 'react';
import type { GameServer, ServerEvent } from '../types/server';
import { track } from './instrument';
import * as storage from './storage';

/** One event on its server — what every surface renders from. */
export interface EventEntry {
  server: GameServer;
  event: ServerEvent;
}

const EVT = 'vicem:community'; // one event for every community store
const K_RSVPS = 'vicem.rsvps';
const M = 60_000;
const H = 60 * M;

/** An event without `endsAt` runs two hours. */
export const DEFAULT_RUN = 2 * H;
/** How long before the start the reminder fires. */
export const REMIND_BEFORE = 15 * M;

export type Rsvps = Record<string, { at: string; remindedAt?: string }>;
export type EventState = 'live' | 'soon' | 'later';

export function eventEnd(e: ServerEvent): number {
  return Date.parse(e.endsAt ?? new Date(Date.parse(e.startsAt) + DEFAULT_RUN).toISOString());
}

export function eventState(e: ServerEvent, now: number): EventState {
  const starts = Date.parse(e.startsAt);
  if (starts <= now && eventEnd(e) > now) return 'live';
  return starts - now <= 24 * H ? 'soon' : 'later';
}

function hm(iso: string): string {
  // hourCycle, not hour12: false — the latter is h24 in en-US and prints
  // midnight as "24:06"
  return new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

function sameDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

/** The chip text: LIVE NOW · in 25m · in 2h · today 20:00 · tomorrow 20:00
 *  · Fri 20:00 · Nov 30. `endsIn` is minutes (for the live hover). */
export function fmtWhen(e: ServerEvent, now: number): { text: string; state: EventState; endsIn: number } {
  const state = eventState(e, now);
  const endsIn = Math.round((eventEnd(e) - now) / M);
  if (state === 'live') return { text: 'LIVE NOW', state, endsIn };
  const dt = Date.parse(e.startsAt) - now;
  if (dt <= 60 * M) return { text: `in ${Math.max(1, Math.round(dt / M))}m`, state, endsIn };
  if (dt <= 6 * H) return { text: `in ${Math.max(1, Math.round(dt / H))}h`, state, endsIn };
  const starts = Date.parse(e.startsAt);
  if (sameDay(starts, now)) return { text: `today ${hm(e.startsAt)}`, state, endsIn };
  if (sameDay(starts, now + 24 * H)) return { text: `tomorrow ${hm(e.startsAt)}`, state, endsIn };
  if (dt <= 6 * 24 * H) {
    return { text: `${new Date(starts).toLocaleDateString('en-US', { weekday: 'short' })} ${hm(e.startsAt)}`, state, endsIn };
  }
  return { text: new Date(starts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), state, endsIn };
}

/** Every event that has not ended yet, across the given servers. */
export function upcoming(servers: GameServer[], now: number): EventEntry[] {
  return servers.flatMap((server) =>
    (server.events ?? []).filter((event) => eventEnd(event) > now).map((event) => ({ server, event })),
  );
}

/** The strip's rule: LIVE first (the one ending soonest leads), then upcoming
 *  on servers that are yours (played or starred), then the rest — both of
 *  those soonest-first. */
export function orderEntries(list: EventEntry[], mine: Set<string>, now: number): EventEntry[] {
  const rank = (x: EventEntry): number => (eventState(x.event, now) === 'live' ? 0 : mine.has(x.server.id) ? 1 : 2);
  return [...list].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (rank(a) === 0 ? eventEnd(a.event) - eventEnd(b.event) : Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt)),
  );
}

/** Shown going count: the backend's number plus you; null hides it. */
export function goingCount(e: ServerEvent, mine: boolean): number | null {
  return e.going === undefined ? null : e.going + (mine ? 1 : 0);
}

/** A clock that ticks every `ms` — the one `now` every surface reads. */
export function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function read(): Rsvps {
  return storage.read<Rsvps>(K_RSVPS) ?? {};
}

export function loadRsvps(): Rsvps {
  return read();
}

function write(v: Rsvps): void {
  storage.write(K_RSVPS, v);
  window.dispatchEvent(new Event(EVT));
}

/** The RSVP store: one tap going, tap again withdrawn — the vote grammar.
 *  `source` names the surface for instrumentation ('home' | 'servers'). */
export function useRsvps() {
  const [rsvps, setRsvps] = useState<Rsvps>(read);
  useEffect(() => {
    const sync = () => setRsvps(read());
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, []);
  const isGoing = useCallback((id: string) => !!rsvps[id], [rsvps]);
  const setGoing = useCallback((id: string, on: boolean, source: string) => {
    const next = read();
    if (on) next[id] = { at: new Date().toISOString() };
    else delete next[id];
    track(`${source}.events.${on ? 'rsvp' : 'withdraw'}`);
    write(next);
  }, []);
  const markReminded = useCallback((id: string) => {
    const next = read();
    if (!next[id]) return;
    next[id] = { ...next[id], remindedAt: new Date().toISOString() };
    write(next);
  }, []);
  /** RSVPs for events that have ended are dropped (lazily, on the tick). */
  const pruneEnded = useCallback((endedIds: string[]) => {
    const next = read();
    let changed = false;
    for (const id of endedIds) {
      if (next[id]) {
        delete next[id];
        changed = true;
      }
    }
    if (changed) write(next);
  }, []);
  return { rsvps, isGoing, setGoing, markReminded, pruneEnded };
}
