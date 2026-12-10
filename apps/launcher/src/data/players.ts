// Identity records — your derived self and the lookup behind every name.
// Nothing about you is stored twice: the stats are read from the stores that
// already own them (sessions, comments, bumps, RSVPs), so a join anywhere
// updates the menu, the card and the page together.
//
// (dataSource.ts imports deriveMe from here, and this file imports dataSource
// from there — both uses sit inside functions, never at module evaluation, so
// the cycle is inert.)

import { useEffect, useMemo, useState } from 'react';
import type { MeStats, Player, PlayerRef, PlayerReview, Role } from '../types/player';
import type { ServerEvent } from '../types/server';
import { dataSource } from './dataSource';
import { getProfile, rolesOf, useProfile, type Profile } from './profile';
import { creatorFactsOf, readCreator, useCreator } from './creator';
import { loadComments, loadSessionCounts } from './community';
import { useSessionCounts } from './sessions';
import { loadRsvps, useRsvps } from './events';
import { loadBumps, useBumps } from './bumps';
import { loadFriends, useFriends } from './friends';
import { avatarIndexFor } from './mockPlayers';

export const ME = 'me';
/** What the surfaces key a player by: a ref (the wire's shape), or a bare
 *  id — 'me' for you, a roster id for the profile page. */
export type PlayerKey = PlayerRef | string;

export type Me = Player & { stats: MeStats; /** The event ids you are going to — a per-server RSVP rule scopes by them. */ goingIds: string[] };

export function meRef(profile: Profile = getProfile()): PlayerRef {
  return { id: ME, handle: profile.handle };
}

/** Who's going, in display order: you first once you're going (the same +1
 *  the count shows), then your friends among the wire's attendees, then
 *  everyone else — each group in the wire's order. The list's sections and
 *  the pile beside the count both read it, so they can never disagree. */
export function goingOrder(event: ServerEvent, mine: boolean, friends: Set<string> = new Set()): PlayerRef[] {
  const rest = event.goingPlayers ?? [];
  return [
    ...(mine ? [meRef()] : []),
    ...rest.filter((p) => friends.has(p.id)),
    ...rest.filter((p) => !friends.has(p.id)),
  ];
}

/** You, from the stores — pure, so a check can call it with fresh reads. */
export function deriveMe(
  profile: Profile,
  counts: Record<string, number>,
  bumps: Record<string, string>,
  going: string[],
  comments: Record<string, { id: string; text: string; at: string; up?: boolean }[]>,
  friends: number,
  creator: { isCreator: boolean; owns: string[] },
): Me {
  const reviews: PlayerReview[] = Object.entries(comments)
    .flatMap(([serverId, list]) => list.map((c) => ({ serverId, commentId: c.id, up: c.up ?? true, text: c.text, when: c.at, hours: 0 })))
    .sort((a, b) => b.when.localeCompare(a.when));
  return {
    id: ME,
    handle: profile.handle,
    avatar: profile.avatar,
    memberSince: profile.createdAt,
    goingIds: going,
    // no hoursTotal: the mock has no session length, and v1 times the real one
    regulars: Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, 6),
    // the creator program: approved or granted is a creator; created servers are owned
    owns: creator.owns,
    roles: [...new Set<Role>([...(creator.isCreator ? (['creator'] as Role[]) : []), ...rolesOf(profile)])],
    reviews,
    stats: {
      sessions: Object.values(counts).reduce((a, b) => a + b, 0),
      servers: Object.keys(counts).length,
      reviews: reviews.length,
      bumps: Object.keys(bumps).length,
      going: going.length,
      friends,
    },
  };
}

/** The same derivation on one fresh read — the seam and the check handle. */
export function readMe(): Me {
  return deriveMe(getProfile(), loadSessionCounts(), loadBumps(), Object.keys(loadRsvps()), loadComments(), loadFriends().size, creatorFactsOf(readCreator()));
}

function useComments() {
  const [comments, setComments] = useState(loadComments);
  useEffect(() => {
    const sync = () => setComments(loadComments());
    window.addEventListener('vicem:community', sync);
    return () => window.removeEventListener('vicem:community', sync);
  }, []);
  return comments;
}

/** You, reactive: a join, a review, a bump, an RSVP, a rename or a friend re-renders. */
export function useMe(): Me {
  const profile = useProfile();
  const counts = useSessionCounts();
  const { rsvps } = useRsvps();
  const bumps = useBumps();
  const comments = useComments();
  const friends = useFriends().size;
  const creator = useCreator();
  return useMemo(() => deriveMe(profile, counts, bumps, Object.keys(rsvps), comments, friends, creatorFactsOf(creator)), [profile, counts, bumps, rsvps, comments, friends, creator]);
}

/** "Nov 2026" — empty when unknown. */
export function monthYear(iso: string): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return '';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

const cache = new Map<string, Player>();

/** What a ref alone can tell: the handle and a palette from the id — enough
 *  for a tile and a name before (or without) a record. */
export function stubFor(ref: PlayerRef): Player {
  return { id: ref.id, handle: ref.handle, avatar: avatarIndexFor(ref.id), memberSince: '', regulars: [], owns: [], reviews: [] };
}

/** The record behind a key: you (derived) or a roster/backend record. Renders
 *  a stub immediately, so a tile never flashes empty. Given a ref, the
 *  record's name follows the ref (a ref is all the wire carries); given a
 *  bare id, the record is the authority once it lands. */
export function usePlayer(key: PlayerKey): Player {
  const me = useMe(); // hooks run unconditionally; 'me' is just another key
  const id = typeof key === 'string' ? key : key.id;
  const isMe = id === ME;
  const ref: PlayerRef = typeof key === 'string' ? { id, handle: cache.get(id)?.handle ?? id } : key;
  const [record, setRecord] = useState<Player>(() => cache.get(id) ?? stubFor(isMe ? meRef() : ref));
  useEffect(() => {
    if (isMe) return;
    let live = true;
    dataSource.getPlayer(id).then((p) => {
      if (live && p) {
        cache.set(id, p);
        setRecord(p);
      }
    });
    return () => {
      live = false;
    };
  }, [id, isMe]);
  if (isMe) return me;
  return typeof key === 'string' || (record.id === id && record.handle === ref.handle) ? record : { ...record, id, handle: ref.handle };
}
