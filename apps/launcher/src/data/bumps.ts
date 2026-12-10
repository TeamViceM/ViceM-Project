// Bumps — the community's nudge.
//
// A rating is a verdict; a bump is a VOUCH: "I play here — this deserves
// eyes now." Only players can cast one (a recorded session unlocks it, the
// same gate as votes), each costs one of a small daily budget, and it fades
// after three days. Bumps never touch ratings, heat, the default sort or the
// podium — they surface in the Community-bumps rail, the detail block, the
// row mark and the user-chosen "Sort: bumps".

import { useSyncExternalStore } from 'react';
import type { GameServer } from '../types/server';
import { withSmoothUpdate } from './smooth';
import * as storage from './storage';
import { ageDays } from './time';

// ---- the rules (one place; the DESIGN.md "Bumps" section mirrors these) ----

export const BUMP_DAILY_BUDGET = 3;
export const BUMP_LIFETIME_H = 72;
export const BUMP_RAIL_ROWS = 5;
/** Engagement ceiling — roughly the mock's top quartile of hours. Above it
 *  a server doesn't need a nudge and the button says so. A masterlist-side
 *  knob once there is a real masterlist. */
export const BUMP_HOURS_CEILING = 50_000;
/** An unrated server is bumpable only while too new to have a verdict. */
const UNRATED_NEW_DAYS = 90;
/** mixed is a middling verdict, not a bad one — its regulars still get to
 *  vouch. Only the negative grades (rough / toxic / notorious) are locked. */
const BUMPABLE_GRADES: ReadonlySet<string> = new Set(['mixed', 'good', 'excellent', 'legendary']);

export type BumpTier = 'rising' | 'buzzing' | 'on fire';
/** Highest rung first — the first `min` the 24h count clears wins. */
export const BUMP_TIERS: readonly { min: number; tier: BumpTier }[] = [
  { min: 35, tier: 'on fire' },
  { min: 15, tier: 'buzzing' },
  { min: 5, tier: 'rising' },
];

export function bumpTierOf(last24h: number): BumpTier | null {
  for (const t of BUMP_TIERS) if (last24h >= t.min) return t.tier;
  return null;
}

/** Can this server be bumped at all — a discovery signal for the
 *  under-served: below the engagement ceiling, and not rated negatively (or
 *  too new to have a verdict). */
export function isBumpable(s: GameServer): boolean {
  if (s.hoursPlayed30d >= BUMP_HOURS_CEILING) return false;
  if (s.rating) return BUMPABLE_GRADES.has(s.rating.label);
  return !!s.createdAt && ageDays(s.createdAt) <= UNRATED_NEW_DAYS;
}

/** Better first: 24h, then 7d, then id — a total order, like the tiers. */
export function compareBumps(a: GameServer, b: GameServer): number {
  const ah = a.bumps?.last24h ?? 0;
  const bh = b.bumps?.last24h ?? 0;
  if (ah !== bh) return bh - ah;
  const a7 = a.bumps?.last7d ?? 0;
  const b7 = b.bumps?.last7d ?? 0;
  if (a7 !== b7) return b7 - a7;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The rail's feed: servers with live bumps, ranked. NOT filtered by Home
 *  placement — a loved server gets its eyes whatever the shelves did. */
export function rankByBumps(list: GameServer[]): GameServer[] {
  return list.filter((s) => (s.bumps?.last24h ?? 0) > 0).sort(compareBumps);
}

/** Your bump counts into both windows immediately, exactly like the real
 *  backend will tally it — an adjusted figure, base data untouched (the
 *  bump twin of community.ts's ratingAdjusted). */
export function withYourBump(s: GameServer, mine: BumpMap): GameServer {
  if (mine[s.id] === undefined) return s;
  return {
    ...s,
    bumps: { last24h: (s.bumps?.last24h ?? 0) + 1, last7d: (s.bumps?.last7d ?? 0) + 1 },
  };
}

// ---- why the button is locked ----

export type BumpBlock = 'unplayed' | 'established' | 'quality' | 'budget';

/** Null when the button may be pressed. The order is the order a player
 *  hits the walls: identity → server → wallet. */
export function bumpBlockReason(s: GameServer, played: boolean, left: number): BumpBlock | null {
  if (!played) return 'unplayed';
  if (s.hoursPlayed30d >= BUMP_HOURS_CEILING) return 'established';
  if (!isBumpable(s)) return 'quality';
  if (left <= 0) return 'budget';
  return null;
}

export const BUMP_BLOCK_TEXT: Record<BumpBlock, string> = {
  unplayed: 'Join once to bump — bumps come from players.',
  established: 'Already established — bumps are for the under-served.',
  quality: 'Only servers rated below mixed are locked from bumps.',
  budget: 'No bumps left today.',
};

// ---- your bumps (the local store) ----

/** server id → when you bumped (ISO). Only LIVE bumps live here. */
export type BumpMap = Record<string, string>;
const KEY = 'vicem.bumps';

function read(): BumpMap {
  const v: unknown = storage.read<unknown>(KEY);
  if (!v || typeof v !== 'object') return {};
  const out: BumpMap = {};
  for (const [id, at] of Object.entries(v as Record<string, unknown>)) {
    if (typeof at === 'string') out[id] = at; // a corrupt shape drops non-strings
  }
  return out;
}

/** Your live bumps on one fresh read — the derived self (data/players.ts).
 *  Through `alive`: a bump that faded is not yours anymore. */
export function loadBumps(): BumpMap {
  return alive(Date.now());
}

/** Expired bumps are not yours anymore — pruned on every read, so a profile
 *  opened after a week never shows a bump that faded days ago. */
function alive(now: number): BumpMap {
  const out: BumpMap = {};
  for (const [id, at] of Object.entries(read())) {
    const t = Date.parse(at);
    if (!Number.isNaN(t) && now - t < BUMP_LIFETIME_H * 3600_000) out[id] = at;
  }
  return out;
}

const listeners = new Set<() => void>();
let snapshot: BumpMap = alive(Date.now());

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Reactive map for components — a bump cast on any surface re-renders
 *  every consumer (rail, detail block, row marks). */
export function useBumps(): BumpMap {
  return useSyncExternalStore(subscribe, () => snapshot);
}

export interface BumpBudget {
  used: number;
  left: number;
  /** "5h" / "40m" until the local-midnight reset */
  resetsIn: string;
}

const localDay = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Today's spend. A bump made yesterday is still live but spends nothing
 *  today — the budget is a rate, not a cap on live bumps. */
export function budgetOf(mine: BumpMap, now: Date): BumpBudget {
  const today = localDay(now);
  let used = 0;
  for (const at of Object.values(mine)) {
    const d = new Date(at);
    if (!Number.isNaN(d.getTime()) && localDay(d) === today) used += 1;
  }
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const mins = Math.round((midnight.getTime() - now.getTime()) / 60000);
  return {
    used,
    left: Math.max(0, BUMP_DAILY_BUDGET - used),
    resetsIn: mins >= 60 ? `${Math.floor(mins / 60)}h` : `${Math.max(1, mins)}m`,
  };
}

/** Recomputed every render on purpose — ≤9 entries, and the countdown
 *  stays honest on each poll. */
export function useBumpBudget(): BumpBudget {
  return budgetOf(useBumps(), new Date());
}

function commit(next: BumpMap, now: number): BumpBudget {
  storage.write(KEY, next);
  // the FLIP pass glides the rail rows that reorder because of this —
  // same animation contract as the showcase polls and the session store
  withSmoothUpdate(() => {
    snapshot = next;
    listeners.forEach((l) => l());
  });
  return budgetOf(next, new Date(now));
}

export function castBump(id: string, now = new Date()): BumpBudget {
  return commit({ ...alive(now.getTime()), [id]: now.toISOString() }, now.getTime());
}

export function withdrawBump(id: string, now = new Date()): BumpBudget {
  const next = alive(now.getTime());
  delete next[id];
  return commit(next, now.getTime());
}

/** Re-read the store from storage — for a reset that bypasses the writers. */
export function refreshBumps(): void {
  const next = alive(Date.now());
  withSmoothUpdate(() => {
    snapshot = next;
    listeners.forEach((l) => l());
  });
}

/** "just now" / "12m ago" / "3h ago" / "2d ago" for your bump's stamp. */
export function bumpAgeText(at: string, now = new Date()): string {
  const mins = Math.max(0, Math.round((now.getTime() - Date.parse(at)) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

/** Whole hours your bump still has left (0 once it has faded). */
export function bumpHoursLeft(at: string, now = new Date()): number {
  return Math.max(0, Math.round(BUMP_LIFETIME_H - (now.getTime() - Date.parse(at)) / 3600_000));
}
