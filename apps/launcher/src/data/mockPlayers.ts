// The seed roster — 24 players, deterministic, no Math.random. The first ten
// handles are the reviewers the threads already showed (community.ts draws
// its authors from here); the rest own servers and attend events. Histories
// are DERIVED from what the seeds already produce: a player's regular servers
// are the ones they review on (seededComments is deterministic per server),
// owners are drawn by server-id hash.
//
// Two consumers, and neither is the running app's seam: the generator
// (scripts/gen-mock.py) dumps buildRoster() into crates/vicem-core/src/mock/
// players.json — the brain serves the roster from there — and the app keeps
// the palettes (avatarIndexFor), the owner hash (the check handle's ownerOf)
// and the starter friends. Nothing here ticks.

import type { GameServer } from '../types/server';
import type { Player, PlayerRef, PlayerReview, Role } from '../types/player';
import { LAUNCHER_ACHIEVEMENTS, qualify } from './achievements';
import { SEED_ACHIEVEMENTS } from './mockAchievements';

/** 12 gradient pairs for avatar tiles — the first six are ServerAvatar's. */
export const PLAYER_PALETTES: readonly [string, string][] = [
  ['#FF3D8A', '#FF9E4A'],
  ['#2AD4C4', '#4E7CFF'],
  ['#B26BFF', '#FF3D8A'],
  ['#FFB454', '#FF5C7A'],
  ['#3EE6A0', '#2AD4C4'],
  ['#FF6A3D', '#B26BFF'],
  ['#4E7CFF', '#2AD4C4'],
  ['#FF5C7A', '#B26BFF'],
  ['#F2F4F8', '#7C7C86'],
  ['#FFD166', '#EF476F'],
  ['#06D6A0', '#118AB2'],
  ['#C77DFF', '#4A1D7A'],
];

const HANDLES = [
  'vacay_mike', 'SofiaR', 'dokan_gg', 'TrinaB', 'L3on', 'MarcusV', 'pixel_roxy', 'ju1ces', 'Karim_L', 'novaflux',
  'aria_k', 'slim_taco', 'dexter_fl', 'yumi_z', 'baker', 'noor', 'tavo', 'liquid_steve', 'miss_vice', 'otto_west',
  'carlos_r', 'rubix', 'danni', 'el_fuego',
];

/** The reviewer pool community.ts draws thread authors from. */
export const REVIEWER_POOL: readonly string[] = HANDLES.slice(0, 10);

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** A palette from an id — the same for a bare ref and its record, so a tile
 *  never recolours when the record arrives. */
export function avatarIndexFor(id: string): number {
  return hash(id) % PLAYER_PALETTES.length;
}

interface Base {
  id: string;
  handle: string;
  avatar: number;
  memberSince: string;
  hoursTotal: number;
}

const BASE: Base[] = HANDLES.map((handle) => {
  const id = handle.toLowerCase();
  const h = hash(id);
  // 2023–2025: always in the past, whatever "now" is
  const memberSince = new Date(Date.UTC(2023 + (h % 3), (h >>> 3) % 12, 1 + ((h >>> 7) % 28))).toISOString();
  // 60–2,400 hours, squared so most sit under ~700 — a few veterans, many normals
  const hoursTotal = Math.round(60 + (((h >>> 11) % 1000) / 1000) ** 2 * 2340);
  return { id, handle, avatar: avatarIndexFor(id), memberSince, hoursTotal };
});

/** One owner per server by id hash — a few players own two, some none. The
 *  brain stamps the same owner (the same hash, ported). */
export function ownerIdOf(serverId: string): string {
  return BASE[hash(`owner:${serverId}`) % BASE.length].id;
}

export function ownerRefOf(serverId: string): PlayerRef {
  const p = BASE.find((b) => b.id === ownerIdOf(serverId))!;
  return { id: p.id, handle: p.handle };
}

/** The starter friends (ids in BASE): three who attend events on the strip —
 *  six of the nine seeds have one going — so the who's-going list has a
 *  Friends section to show from the first load. Chosen from the attendee
 *  table, not at random. The seam stamps them on first run; the generator
 *  dumps them beside the roster. */
export const SEED_FRIENDS: readonly string[] = ['vacay_mike', 'noor', 'sofiar'];

/** The platform's people in the demo — two roster players carry Staff (the
 *  owner's own install carries it in the profile record; v2's account grants
 *  it). Creator is never listed: it is derived from owning a server. */
export const STAFF_IDS: readonly string[] = ['marcusv', 'baker'];

/** A few roster posts, so THEIR profiles show a feed too — the brain stamps
 *  each `daysAgo` back from its own start, so a demo never reads stale. */
export const SEED_POSTS: Readonly<Record<string, ReadonlyArray<{ text: string; daysAgo: number }>>> = {
  vacay_mike: [
    { text: 'Cruise night on Kelly was packed again — the convoy left at 21:00 sharp, we ran the whole strip.', daysAgo: 0.2 },
    { text: 'Whitelisted on Rockridge after two weeks of waiting. Worth it.', daysAgo: 4 },
  ],
  sofiar: [
    { text: 'Opened the art shop on Vice City Nights — commissions open, DM me.', daysAgo: 1 },
    { text: 'New banner for the shop, all in-game screenshots. No edits.', daysAgo: 9 },
    { text: 'Who else is at the marina meetup Saturday?', daysAgo: 16 },
  ],
  dokan_gg: [
    { text: 'Server update tonight: the economy wipe we talked about. Read the patch notes before you log in.', daysAgo: 0.5 },
    { text: 'Looking for two more staff for the EU shift. Apply in Discord.', daysAgo: 7 },
  ],
  l3on: [
    { text: 'Raced the Keys league final — P3, lost it on the last chicane. Next week.', daysAgo: 2 },
  ],
  pixel_roxy: [
    { text: 'Photo walk through Underground Drift tonight, meet at the garage at 22:00. Bring a slow car.', daysAgo: 1.5 },
    { text: "Posted the gallery from last week's walk — 40 shots, all in-engine.", daysAgo: 12 },
  ],
  trinab: [
    { text: 'Officially a regular on Rockridge. The court cases are the best RP on the platform right now.', daysAgo: 3 },
    { text: 'One year on ViceM today.', daysAgo: 40 },
  ],
};

/** Presence at load: two of the three seeded friends online (SofiaR offline,
 *  so the dimmed variant exists from minute one). The brain seeds these and
 *  puts every third roster player on a regular of theirs, so a stranger's
 *  card can honestly say Online. */
export const SEED_PRESENCE: ReadonlyArray<readonly [string, string]> = [
  ['vacay_mike', 'kelly-cnr'],
  ['noor', 'vice-nights'],
];

/** What buildRoster needs from a seeded thread — community.ts's shape. */
export interface SeededReview {
  author: PlayerRef;
  id: string;
  hours: number;
  up: boolean;
  text: string;
  when: string;
}

/** The full roster with histories — the generator's (scripts/gen-mock.py
 *  writes the result to the brain's players.json). `commentsOf` is passed in
 *  (community.ts's seeded thread for one server) — mockPlayers must not import
 *  it, or the two modules would circle. */
/** The roster as the generator dumps it: the record plus the posts as SEEDS
 *  (`daysAgo`, not a date — the brain stamps them relative to its start). */
export type RosterSeed = Omit<Player, 'posts'> & { posts?: { id: string; text: string; daysAgo: number }[] };

export function buildRoster(servers: GameServer[], commentsOf: (s: GameServer) => SeededReview[]): RosterSeed[] {
  const reviews = new Map<string, PlayerReview[]>();
  const hours = new Map<string, Map<string, number>>();
  for (const s of servers) {
    for (const c of commentsOf(s)) {
      const list = reviews.get(c.author.id) ?? [];
      list.push({ serverId: s.id, commentId: c.id, up: c.up, text: c.text, when: c.when, hours: c.hours });
      reviews.set(c.author.id, list);
      const perServer = hours.get(c.author.id) ?? new Map<string, number>();
      perServer.set(s.id, (perServer.get(s.id) ?? 0) + c.hours);
      hours.set(c.author.id, perServer);
    }
  }
  return BASE.map((b) => ({
    ...b,
    regulars: [...(hours.get(b.id) ?? new Map<string, number>())].sort((x, y) => y[1] - x[1]).map(([id]) => id).slice(0, 6),
    owns: servers.filter((s) => ownerIdOf(s.id) === b.id).map((s) => s.id),
    reviews: reviews.get(b.id) ?? [],
    // earned, seeded from the record: the launcher's Regular where the hours
    // back it and Critic where they review, the first two of each of their
    // two most-played servers' — deterministic, the backend's list in waiting
    earned: [
      ...LAUNCHER_ACHIEVEMENTS.filter((a) => (a.id === 'regular' && b.hoursTotal >= 300) || (a.id === 'critic' && (reviews.get(b.id) ?? []).length > 0)).map((a) => qualify('launcher', a.id)),
      ...[...(hours.get(b.id) ?? new Map<string, number>())].sort((x, y) => y[1] - x[1]).map(([id]) => id).slice(0, 2).flatMap((sid) => (SEED_ACHIEVEMENTS[sid] ?? []).slice(0, 2).map((a) => qualify(sid, a.id))),
    ],
    ...(STAFF_IDS.includes(b.id) ? { roles: ['staff'] as Role[] } : {}),
    posts: (SEED_POSTS[b.id] ?? []).map((p, i) => ({ id: `${b.id}-p${i + 1}`, text: p.text, daysAgo: p.daysAgo })),
  }));
}
