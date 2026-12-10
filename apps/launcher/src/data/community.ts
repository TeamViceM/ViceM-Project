// Community layer — votes, comments, helpfulness. The model is Steam's (
// reviews adapted): session-gated thumbs (one live vote per server),
// comments that ARE reviews — each carries its verdict (Recommended / Not
// recommended) and displays the author's hours-on-server, helpfulness
// voting. Today everything persists to the service's store file
// (data/storage.ts) and syncs across components via a window event; the v2
// backend replaces the storage, not the shape.

import { useEffect, useMemo, useState } from 'react';
import type { GameServer } from '../types/server';
import type { PlayerRef } from '../types/player';
import { track } from './instrument';
import * as storage from './storage';
import { REVIEWER_POOL, type SeededReview } from './mockPlayers';
import { useProfile } from './profile';

export interface LocalVote {
  up: boolean;
  at: string;
}

export interface LocalComment {
  id: string;
  text: string;
  at: string;
  /** The verdict the review was posted with — fixed at post time (Steam
   *  keeps a review's thumb unless you edit it). Absent on posts from before
   *  verdicts existed; those show your current vote, else Recommended. */
  up?: boolean;
}

export interface DisplayComment {
  id: string;
  /** Who wrote it — a ref; the name is a handle with a card (PlayerHandle). */
  author: PlayerRef;
  hours: number;
  text: string;
  helpful: number;
  when: string;
  mine: boolean;
  /** Steam's review header: Recommended / Not recommended. */
  up: boolean;
}

const EVT = 'vicem:community';
const K_VOTES = 'vicem.votes';
const K_COMMENTS = 'vicem.comments';
const K_HELPFUL = 'vicem.helpful';
const K_PLAYED = 'vicem.played';
const K_COUNTS = 'vicem.sessionCounts';

/** Comment id sequence — the millisecond timestamp alone can collide. */
let commentSeq = 0;

function read<T>(key: string, fallback: T): T {
  return storage.read<T>(key) ?? fallback;
}

function write(key: string, value: unknown): void {
  storage.write(key, value);
  window.dispatchEvent(new Event(EVT));
}

type VoteMap = Record<string, LocalVote>;
type CommentMap = Record<string, LocalComment[]>;
type PlayedMap = Record<string, string>;

/** Servers the user has actually joined, id → when (join rehearsal marks
 *  this). Consumers merge it over the mock's seeded lastPlayed so real
 *  sessions surface in History, Continue and Recent. */
export function loadPlayedMap(): PlayedMap {
  return read<PlayedMap>(K_PLAYED, {});
}

/** Sessions per server, id → count (the server card's "your history"). */
export type SessionCounts = Record<string, number>;

export function loadSessionCounts(): SessionCounts {
  return read<SessionCounts>(K_COUNTS, {});
}

/** Your reviews, per server id — for the derived self (data/players.ts). */
export function loadComments(): CommentMap {
  return read(K_COMMENTS, {});
}

/** One session enters the record: the timestamp map (last joined) and the
 *  per-server count move together, one event. */
export function markPlayed(id: string): void {
  const played = { ...read<PlayedMap>(K_PLAYED, {}), [id]: new Date().toISOString() };
  const counts = read<SessionCounts>(K_COUNTS, {});
  counts[id] = (counts[id] ?? 0) + 1;
  storage.write(K_PLAYED, played);
  storage.write(K_COUNTS, counts);
  window.dispatchEvent(new Event(EVT));
}

// ---- deterministic mock comments (seeded per server id) ----
// Every thread shows both sides. A server's own recent score sets the mix
// (an 88% server reads mostly positive), but nothing is unanimous below 95%
// — at least two of each — so the verdict badges are always visible.
// Authors are refs into the mock roster (REVIEWER_POOL — its first ten), and
// this thread is what the roster inverts into each reviewer's history.

const POS_GENERIC = [
  'Friendly crowd and stable servers, uptime is no joke.',
  'Joined last month, stayed. That says it all.',
  'Admins actually answer reports. Rare thing.',
  'Events every weekend and they start on time.',
  'New players get helped, not farmed.',
];
const POS_BY_MODE: Record<string, string[]> = {
  roleplay: [
    "Best RP I've found. The economy isn't pay-to-win.",
    'Whitelist took a week but worth it — serious characters only.',
    'Character stories here actually go somewhere.',
    'Cops and civilians both play it straight. Best scenes I have had.',
  ],
  freeroam: [
    'Chill vibes, zero toxicity, perfect for cruising.',
    'Spawn system is instant, pop stays healthy at night.',
    'Great for hanging out with friends after work.',
    'Car meets fill up every evening — bring a clean build.',
  ],
  racing: [
    'Clean racing, stewards review properly.',
    'Weekly series is well organized, grids are fair.',
    'Tuning depth is unreal once you get into it.',
    'Track variety keeps time trials from going stale.',
  ],
  deathmatch: [
    'Fast respawns, balanced maps, healthy pop.',
    'Ladder ranking feels honest. No smurf stomps.',
    'Chaotic in the best way. Great pick-up game.',
    'Lobbies roll over fast — never waiting on a match.',
  ],
  milsim: [
    'Ops run on schedule. Comms discipline is real.',
    'Attendance expected, but the missions deliver.',
    'Best structured community played with yet.',
    'Training pipeline takes a recruit to a slot in two weeks.',
  ],
  creative: [
    'Plot system is generous, community helps beginners.',
    'Building tools are deep and it just works.',
    'Neighbor builders actually collaborate here.',
    'Showcases every month give small builds real eyes.',
  ],
};
const NEG_GENERIC = [
  'Pop dipped hard this month — dead at off hours.',
  'Owner changes rules mid-week; nobody knows what applies.',
  'Fine ping, but the server hitched every few minutes for me.',
  'Clicked join, sat on a queue for 20 minutes, gave up.',
];
const NEG_BY_MODE: Record<string, string[]> = {
  roleplay: [
    'Admins play favorites — reports from regulars go nowhere.',
    'Economy wipes every month, so your grind never lasts.',
    'Great setting, but half the city is AFK money grinding.',
  ],
  freeroam: [
    'Spawn killing at the airport non-stop, nobody moderates.',
    'Nice map, empty streets — nobody organizes anything.',
    'Chat is a wall of memes; not the chill cruise it advertises.',
  ],
  racing: [
    'Stewards only penalize outsiders; the locals get a pass.',
    'Grid is chaos on race nights — no qualifying, just shoving.',
    'Half the track list has been broken since the last patch.',
  ],
  deathmatch: [
    'Spawn system feeds you to campers over and over.',
    'Ladder is full of smurfs — new players get stomped.',
    'Hit registration felt off all week; nobody replied on Discord.',
  ],
  milsim: [
    'Ops get cancelled half the time and nobody posts why.',
    'Leadership yells at new joiners instead of training them.',
    'Attendance policy is strict for grunts, loose for officers.',
  ],
  creative: [
    'Plot claims expire without warning; my build got wiped.',
    'Build tools lag with big builds — nobody helps debug.',
    'Neighbors build walls right against your plot line.',
  ],
};
const WHEN = ['2d ago', '5d ago', '1w ago', '2w ago', '3w ago'];

/** The seeded thread with refs (the roster's input); the display shape adds
 *  helpfulness and never-yours on top. */
export function seededComments(s: GameServer): (SeededReview & { helpful: number; mine: boolean })[] {
  let h = 0;
  for (const c of s.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const rng = () => {
    h = (h * 1103515245 + 12345) >>> 0;
    return ((h >>> 16) & 0x7fff) / 0x8000;
  };
  const pct = s.rating ? s.rating.recent.pctPositive : 50;
  const pos = [...(POS_BY_MODE[s.gamemode] ?? []), ...POS_GENERIC];
  const neg = [...(NEG_BY_MODE[s.gamemode] ?? []), ...NEG_GENERIC];
  const n = 6 + Math.floor(rng() * 4); // 6–9 per server
  // the share of negatives follows the server's recent score, clamped so a
  // thread always shows both verdicts (one negative on a near-unanimous one)
  const nNeg = Math.min(n - 2, Math.max(pct < 95 ? 2 : 1, Math.round((n * (100 - pct)) / 100)));
  // draw without replacement: no author or line repeats inside a thread
  const draw = <T,>(pool: T[], k: number) => {
    const left = [...pool];
    return Array.from({ length: k }, () => left.splice(Math.floor(rng() * left.length), 1)[0]);
  };
  const ups = [...Array(n - nNeg).fill(true), ...Array(nNeg).fill(false)];
  // shuffle the verdicts so negatives aren't a block at the end
  for (let i = ups.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ups[i], ups[j]] = [ups[j], ups[i]];
  }
  const posTexts = draw(pos, n - nNeg);
  const negTexts = draw(neg, nNeg);
  const authors = draw([...REVIEWER_POOL], Math.min(REVIEWER_POOL.length, n));
  const out = ups.map((up, i) => ({
    id: `${s.id}-m${i}`,
    author: { id: authors[i % authors.length].toLowerCase(), handle: authors[i % authors.length] },
    hours: 8 + Math.floor(rng() * (up ? 700 : 240)),
    text: (up ? posTexts : negTexts).pop()!,
    helpful: Math.floor(rng() * (up ? 48 : 14)),
    when: WHEN[Math.floor(rng() * WHEN.length)],
    mine: false,
    up,
  }));
  return out.sort((a, b) => b.helpful - a.helpful);
}

export function useCommunity(server: GameServer) {
  const [votes, setVotes] = useState<VoteMap>(() => read(K_VOTES, {} as VoteMap));
  const [local, setLocal] = useState<CommentMap>(() => read(K_COMMENTS, {} as CommentMap));
  const [helpfulSet, setHelpfulSet] = useState<Record<string, boolean>>(() => read(K_HELPFUL, {}));

  useEffect(() => {
    const sync = () => {
      setVotes(read(K_VOTES, {} as VoteMap));
      setLocal(read(K_COMMENTS, {} as CommentMap));
      setHelpfulSet(read(K_HELPFUL, {}));
    };
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, []);

  const vote = votes[server.id];

  const setVote = (up: boolean) => {
    const next = { ...read<VoteMap>(K_VOTES, {}) };
    if (next[server.id]?.up === up) {
      delete next[server.id]; // tap again to withdraw
    } else {
      next[server.id] = { up, at: new Date().toISOString() }; // or change your mind
    }
    track(`community.vote.${up ? 'up' : 'down'}`);
    write(K_VOTES, next);
  };

  /** A review is posted WITH its verdict — the thumb you picked above is
   *  its header; the text alone is not a review. */
  const addComment = (text: string, up: boolean) => {
    const all = read<CommentMap>(K_COMMENTS, {});
    const list = all[server.id] ?? [];
    // counter suffix — two posts in the same millisecond must not share an id
    all[server.id] = [
      ...list,
      { id: `u${Date.now().toString(36)}${(commentSeq++).toString(36)}`, text, at: new Date().toISOString(), up },
    ];
    track('community.comment');
    write(K_COMMENTS, all);
  };

  const toggleHelpful = (cid: string) => {
    const prev = read<Record<string, boolean>>(K_HELPFUL, {});
    write(K_HELPFUL, { ...prev, [cid]: !prev[cid] });
    track('community.helpful');
  };

  const handle = useProfile().handle;

  const comments = useMemo<DisplayComment[]>(() => {
    // your posts carry your ref — the handle the profile wears right now
    const mine = (local[server.id] ?? []).map((c): DisplayComment => ({
      id: c.id,
      author: { id: 'me', handle },
      hours: 0,
      text: c.text,
      helpful: 0,
      when: 'just now',
      mine: true,
      up: c.up ?? vote?.up ?? true, // pre-verdict posts show your vote, else the benefit of the doubt
    }));
    return [...mine, ...seededComments(server)];
  }, [local, server, vote, handle]);

  /** Your vote folds into the recent window, exactly like the real backend
   *  will count it — shown as an adjusted figure, base data untouched. */
  const ratingAdjusted = useMemo(() => {
    if (!server.rating || !vote) return null;
    const r = server.rating.recent;
    const pct = Math.round((r.pctPositive * r.count + (vote.up ? 100 : 0)) / (r.count + 1));
    return { pct, count: r.count + 1 };
  }, [server.rating, vote]);

  return { vote, setVote, comments, addComment, helpfulSet, toggleHelpful, ratingAdjusted };
}
