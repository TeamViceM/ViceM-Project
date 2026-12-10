// XP, levels and badges — DERIVED from the stores on every read (the
// identity rule): the session counts, the real sessions' minutes, the
// reviews, the bumps, the RSVPs, the attendance. The derivation is the
// contract; the stores are its cache; v2's account computes it server-side
// behind these same functions. Nothing here is stored but attendance
// (data/attended.ts — and that for the reason written there).

import { useMemo } from 'react';
import type { Badge } from '../types/badge';
import type { GameServer } from '../types/server';
import type { PlayerReview } from '../types/player';
import type { BadgeArt } from '../types/badge';
import { avatarIndexFor } from './mockPlayers';
import { useMe } from './players';
import { useSessionCounts } from './sessions';
import type { SessionCounts } from './community';
import { useBumps, type BumpMap } from './bumps';
import { useRsvps } from './events';
import { useAttended, type Attended } from './attended';
import { useServers, serverById } from './serverCache';
import { useRuntime } from './runtime';

/** What playing is worth. A badge level is worth 20 × its level (below). */
export const XP = { join: 10, review: 15, bump: 3, going: 5, attend: 25 } as const;
/** Time in a REAL session — the runtime's timed runs; a rehearsal has no length. */
export const XP_PER_MINUTE = 1 / 5;
/** A badge level is worth this many × its level. */
export const XP_BADGE_LEVEL = 20;

/** The account level's floor: quadratic, so early levels come fast (a first
 *  session is level 2) and later ones take real time — 2 at 100, 3 at 300,
 *  5 at 1,000, 10 at 4,500, 20 at 19,000. */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export function levelFor(xp: number): number {
  let l = 1;
  while (xpForLevel(l + 1) <= xp) l++;
  return l;
}

export interface Floor {
  level: number;
  /** XP at this level's floor and at the next one's. */
  floor: number;
  next: number;
  into: number;
  /** XP still needed for the next level. */
  need: number;
}

export function nextFloor(xp: number): Floor {
  const level = levelFor(xp);
  const floor = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, floor, next, into: xp - floor, need: next - xp };
}

/** A server level caps at 5 — its badge's top. 40 is four joins; 600 is a
 *  regular's year. */
export const SERVER_FLOORS = [0, 40, 120, 300, 600];

export function serverLevel(xp: number): number {
  let l = 1;
  while (l < SERVER_FLOORS.length && SERVER_FLOORS[l] <= xp) l++;
  return l;
}

export interface ServerFloor {
  level: number;
  /** XP to the next level; 0 at 5. */
  need: number;
}

export function serverNext(xp: number): ServerFloor {
  const level = serverLevel(xp);
  return { level, need: level >= SERVER_FLOORS.length ? 0 : SERVER_FLOORS[level] - xp };
}

/** How far into its level a server's XP is — the level bars' fill. */
export function serverFraction(xp: number): number {
  const { level } = serverNext(xp);
  if (level >= SERVER_FLOORS.length) return 1;
  const lo = SERVER_FLOORS[level - 1];
  const hi = SERVER_FLOORS[level];
  return Math.max(0, Math.min(1, (xp - lo) / (hi - lo)));
}

/** Everything the derivations read — built once per render by `factsOf`. */
export interface Facts {
  /** sessions per server (`vicem.sessionCounts`) */
  counts: SessionCounts;
  /** live bumps per server (`vicem.bumps`) */
  bumps: BumpMap;
  /** the event ids you are going to */
  goingIds: string[];
  reviews: PlayerReview[];
  attended: Attended;
  /** minutes in REAL sessions (fake runs excluded) */
  realMinutes: number;
  /** years since the profile was made */
  years: number;
}

export function factsOf(me: { reviews: PlayerReview[]; memberSince: string }, counts: SessionCounts, bumps: BumpMap, goingIds: string[], attended: Attended, realMinutes: number, now: number = Date.now()): Facts {
  const years = Math.max(0, Math.floor((now - Date.parse(me.memberSince)) / (365.25 * 24 * 3600_000)) || 0);
  return { counts, bumps, goingIds, reviews: me.reviews, attended, realMinutes, years };
}

/** Which server an event belongs to, by event id — from the lists seen. */
function eventsByServer(servers: GameServer[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const s of servers) for (const e of s.events ?? []) m.set(e.id, s.id);
  return m;
}

/** Your XP on one server: the actions scoped to it. Time is account-only —
 *  the game does not say which server it ran on. */
export function serverXp(serverId: string, f: Facts, eventServer: Map<string, string> = new Map()): number {
  let xp = (f.counts[serverId] ?? 0) * XP.join;
  xp += f.reviews.filter((r) => r.serverId === serverId).length * XP.review;
  xp += f.bumps[serverId] ? XP.bump : 0;
  xp += f.goingIds.filter((id) => eventServer.get(id) === serverId).length * XP.going;
  xp += Object.values(f.attended).filter((a) => a.serverId === serverId).length * XP.attend;
  return xp;
}

/** What the badge levels are worth to the account: 20 × 1 for the first,
 *  20 × 2 for the second… — a level-5 badge has paid 300. */
function badgeBonus(badges: Badge[]): number {
  return badges.reduce((sum, b) => sum + (XP_BADGE_LEVEL / 2) * b.level * (b.level + 1), 0);
}

/** Your account XP: actions, time, and the badge levels. */
export function accountXp(f: Facts, badges: Badge[]): number {
  const sessions = Object.values(f.counts).reduce((a, b) => a + b, 0);
  let xp = sessions * XP.join;
  xp += Math.floor(f.realMinutes * XP_PER_MINUTE);
  xp += f.reviews.length * XP.review;
  xp += Object.keys(f.bumps).length * XP.bump;
  xp += f.goingIds.length * XP.going;
  xp += Object.keys(f.attended).length * XP.attend;
  return xp + badgeBonus(badges);
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

interface LauncherBadgeDef {
  id: string;
  name: string;
  art: BadgeArt;
  palette: number;
  tiers: number[];
  of: (f: Facts) => number;
  unit: string;
}

/** The long road — five levels each, grown with time. Each names its picture
 *  (components/badgeArt.tsx) and the palette it wears — a compass on sky and
 *  sea, a hot bolt, a steel hourglass, a purple bubble, a warm candle. */
const LAUNCHER_BADGES: LauncherBadgeDef[] = [
  { id: 'explorer', name: 'Explorer', art: 'compass', palette: 6, tiers: [3, 10, 25, 50, 100], of: (f) => Object.keys(f.counts).length, unit: 'server' },
  { id: 'devoted', name: 'Devoted', art: 'bolt', palette: 9, tiers: [10, 50, 150, 400, 1000], of: (f) => Object.values(f.counts).reduce((a, b) => a + b, 0), unit: 'session' },
  { id: 'marathon', name: 'Marathon', art: 'hourglass', palette: 8, tiers: [5, 25, 100, 250, 500], of: (f) => Math.floor(f.realMinutes / 60), unit: 'hour' },
  { id: 'voice', name: 'Voice', art: 'speech', palette: 2, tiers: [1, 5, 15, 40, 100], of: (f) => f.reviews.length, unit: 'review' },
  { id: 'anniversary', name: 'Anniversary', art: 'candle', palette: 3, tiers: [1, 2, 3, 4, 5], of: (f) => f.years, unit: 'year' },
];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The badge case, derived: server badges (highest level first, then most
 *  played), event badges (newest first), the launcher badges in the order
 *  above. A server you have joined but that is not in the lists seen still
 *  has its badge — by id. */
export function deriveBadges(f: Facts, servers: GameServer[]): Badge[] {
  const eventServer = eventsByServer(servers);
  const played = Object.entries(f.counts)
    .filter(([, n]) => n > 0)
    .map(([id]) => ({ id, xp: serverXp(id, f, eventServer) }))
    .sort((a, b) => serverLevel(b.xp) - serverLevel(a.xp) || (f.counts[b.id] ?? 0) - (f.counts[a.id] ?? 0));
  const serverBadges: Badge[] = played.map(({ id, xp }) => {
    const s = serverById(id) ?? servers.find((x) => x.id === id);
    const { level, need } = serverNext(xp);
    return {
      id: `server:${id}`,
      family: 'server',
      name: s?.name ?? id,
      emblem: { kind: 'server', serverId: id },
      palette: avatarIndexFor(id),
      level,
      maxLevel: SERVER_FLOORS.length,
      next: need > 0 ? `${need} XP to level ${level + 1}` : undefined,
    };
  });
  const eventBadges: Badge[] = Object.entries(f.attended)
    .map(
      ([id, a]): Badge => ({
        id: `event:${id}`,
        family: 'event',
        name: a.title,
        emblem: { kind: 'event', tag: a.tag },
        palette: avatarIndexFor(id),
        level: 1,
        maxLevel: 1,
        at: a.at,
      }),
    )
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  const launcherBadges: Badge[] = LAUNCHER_BADGES.map((b): Badge => {
    const have = b.of(f);
    const level = b.tiers.filter((t) => t <= have).length;
    const tier = b.tiers[level];
    return {
      id: `launcher:${b.id}`,
      family: 'launcher',
      name: b.name,
      emblem: { kind: 'icon', art: b.art },
      palette: b.palette,
      level,
      maxLevel: b.tiers.length,
      next: tier === undefined ? undefined : `${plural(Math.max(0, tier - have), b.unit)} to level ${ROMAN[level + 1]}`,
    };
  });
  return [...serverBadges, ...eventBadges, ...launcherBadges];
}

export interface ServerProgress extends ServerFloor {
  xp: number;
}

export interface Progression {
  xp: number;
  floor: Floor;
  badges: Badge[];
  /** per server id — the level you hold there */
  byServer: Map<string, ServerProgress>;
}

/** The whole derivation over facts. */
export function deriveProgression(f: Facts, servers: GameServer[]): Progression {
  const badges = deriveBadges(f, servers);
  const eventServer = eventsByServer(servers);
  const byServer = new Map<string, ServerProgress>();
  for (const id of Object.keys(f.counts)) {
    const xp = serverXp(id, f, eventServer);
    byServer.set(id, { xp, ...serverNext(xp) });
  }
  const xp = accountXp(f, badges);
  return { xp, floor: nextFloor(xp), badges, byServer };
}

/** Reactive: a join, a bump, a review, an RSVP, a real session ending, a
 *  rename — anything the facts read — re-derives. */
export function useProgression(): Progression {
  const me = useMe();
  const counts = useSessionCounts();
  const bumps = useBumps();
  const { rsvps } = useRsvps();
  const attended = useAttended();
  const servers = useServers();
  const { status } = useRuntime();
  const realMinutes = useMemo(() => (status?.sessions ?? []).filter((s) => !s.fake).reduce((a, s) => a + (s.elapsedMs ?? 0), 0) / 60_000, [status?.sessions]);
  return useMemo(() => deriveProgression(factsOf(me, counts, bumps, Object.keys(rsvps), attended, realMinutes), servers), [me, counts, bumps, rsvps, attended, realMinutes, servers]);
}

/** Another player's XP from their record — the same table over what the
 *  record carries (hours, reviews). An estimate by nature: it is exactly what
 *  the record says, nothing invented. */
export function recordXp(p: { hoursTotal?: number; reviews: PlayerReview[] }): number {
  return Math.floor((p.hoursTotal ?? 0) * 60 * XP_PER_MINUTE) + p.reviews.length * XP.review;
}

/** Their level — the floor that estimate falls in. */
export function levelOfRecord(p: { hoursTotal?: number; reviews: PlayerReview[] }): number {
  return levelFor(recordXp(p));
}
