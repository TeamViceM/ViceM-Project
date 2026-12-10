import type { GameServer } from '../types/server';

/**
 * Home showcase placement — the one-category rule.
 *
 * Every server appears in AT MOST ONE showcase surface on Home, no matter
 * how many it qualifies for. Surfaces are TIERS, ordered highest-first,
 * each with an eligibility rule, a ranking, and a slot capacity:
 *
 *   1. a server's highest eligible tier owns it — "the highest wins";
 *   2. UNLESS that tier's slots are taken by better servers (or full), in
 *      which case it cascades to the next tier down, appearing immediately
 *      there (and automatically lower on the page);
 *   3. displaced natives of that tier cascade further down the same way;
 *   4. rank() must be a total order (tiebreak by id), so placement is
 *      deterministic for a given dataset;
 *   5. whatever earns no slot by the last tier simply doesn't appear.
 *
 * The result: even a server that leads featured AND is a staff pick AND
 * tops every board shows exactly once, in the highest category that kept it.
 *
 * One deliberate exception lives OUTSIDE this module: the top-communities
 * leaderboard is the GLOBAL ranking system, not a showcase category — a
 * server that is truly #1 overall belongs on the podium however else it is
 * placed, so callers feed it the full list and exempt it from the rule.
 */

export interface Tier {
  /** surface key — also the instrumentation row name */
  key: string;
  /** servers allowed to compete for this tier's slots */
  eligible(s: GameServer): boolean;
  /** better first; made total by the id tiebreak in placeShowcase */
  rank(a: GameServer, b: GameServer): number;
  /** slots this tier offers */
  capacity: number;
}

export interface Placement {
  /** tier key → the servers occupying it (each server in ≤ 1 tier) */
  tiers: Record<string, GameServer[]>;
  /** servers that earned no slot anywhere */
  unplaced: GameServer[];
}

export function placeShowcase(list: GameServer[], tiers: Tier[]): Placement {
  const out: Record<string, GameServer[]> = {};
  // pending order is only a tiebreak; eligibility + rank decide every slot.
  // Displaced servers go to the FRONT of pending — they cascade first, and
  // a tier's own displaced natives must not outrank arrivals unjustly (the
  // per-tier rank() re-sorts anyway; this keeps ties readable).
  let pending = [...list];
  for (const tier of tiers) {
    const ranked = pending
      .filter(tier.eligible)
      .sort((a, b) => tier.rank(a, b) || (a.id < b.id ? -1 : 1));
    out[tier.key] = ranked.slice(0, tier.capacity);
    const displaced = ranked.slice(tier.capacity);
    const rest = pending.filter((s) => !ranked.includes(s));
    pending = [...displaced, ...rest];
  }
  return { tiers: out, unplaced: pending };
}

/**
 * Staff-pick rotation — curation as a weekly editorial act.
 *
 * The staff deliberately does NOT pick the server that already tops every
 * board: it gets more than enough traction through Popular and the global
 * Top-communities podium. Picks exist to give deserving servers a moment.
 * The pool holds those candidates; each ISO week steps `count` positions
 * through it, so the same picks hold for the whole week and rotate Monday.
 * With a pool of 8 and 3 slots the full cycle is 8 weeks — every candidate
 * gets its moment, none hogs the shelf.
 */
export function rotateStaffPicks(pool: { id: string }[], count: number, date: Date): string[] {
  const start = (isoWeek(date) * count) % pool.length;
  return Array.from(
    { length: Math.min(count, pool.length) },
    (_, i) => pool[(start + i) % pool.length].id,
  );
}

/** ISO-8601 week number (1–53) — the editorial calendar's tick. */
export function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/**
 * Right-now heat — the "popular RIGHT NOW" signal.
 *
 * Absolute occupancy alone says nothing about momentum: a 500-slot server
 * coasting at 489 has been there all week, while an 80-slot server that
 * just gained 120 players in an hour is where the action IS. So heat =
 * players + what it gained over the history window (playerHistory[0] →
 * now). A quick influx can outrank a bigger-but-static server; that's the
 * point. The gain double-counts people already in `players` — deliberate:
 * velocity IS the signal, and it self-extinguishes when the surge ends.
 */
export function surgeOf(s: GameServer): number {
  const h = s.playerHistory;
  if (h.length < 2) return 0;
  return Math.max(0, s.players - h[0]);
}

/** Surges below this gain aren't shown as chips — the tick drift alone
 *  produces ±10 noise over the window, and a chip must mean something. */
export const SURGE_CHIP_MIN = 15;

export function heatOf(s: GameServer): number {
  // full is full — a server at capacity yields its showcase slot to the
  // next in line (the cascade swaps it out; it climbs back when a spot
  // opens). -1 ranks below every non-full server (players ≥ 0 always)
  if (s.players >= s.maxPlayers) return -1;
  return s.players + Math.min(250, surgeOf(s));
}
