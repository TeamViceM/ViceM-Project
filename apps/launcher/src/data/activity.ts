// The profile's feed — ONE dated list of what you did, newest first (the
// profile deck's "Recent activity"):
// your posts, your joins, your reviews, your bumps, your RSVPs, your
// attendance. Only what the stores date — the join record keeps the LAST join
// per server (so a server appears once, with its count), and achievement
// unlocks are not dated anywhere yet (v2's event log will date them). Pure:
// the merge is a function, the page renders the list.

import type { PlayerReview } from '../types/player';
import type { Attended } from './attended';
import type { BumpMap } from './bumps';
import type { Rsvps } from './events';
import type { Post } from './posts';

export type ActivityKind = 'post' | 'join' | 'review' | 'bump' | 'going' | 'attend';
/** The things you did — everything but a post (the feed renders posts their own way). */
export type Thing = Exclude<ActivityKind, 'post'>;

interface ActivityBase {
  /** ISO — when it happened. */
  at: string;
  /** the same as a sort key; 0 when the source had no date (dropped) */
  t: number;
  /** the post, the server, the event — or `server:comment` for a review */
  id: string;
}
/** A discriminated union — `kind === 'post'` narrows to the post shape. */
export type ActivityEntry = ActivityBase & ({ kind: 'post' } | { kind: Thing });

export interface ActivitySources {
  posts?: Post[];
  /** `vicem.played` — server id → the last join */
  played?: Record<string, string>;
  reviews?: PlayerReview[];
  bumps?: BumpMap;
  rsvps?: Rsvps;
  attended?: Attended;
}

const dated = (at: string | undefined): number => {
  const t = at ? Date.parse(at) : Number.NaN;
  return Number.isNaN(t) ? 0 : t;
};

/** The merge, newest first. An entry with no date is left out — never a
 *  guess at when (their record's "2d ago" phrases are display, not dates). */
export function activityOf(src: ActivitySources): ActivityEntry[] {
  const out: ActivityEntry[] = [];
  for (const p of src.posts ?? []) out.push({ kind: 'post', at: p.at, t: dated(p.at), id: p.id });
  for (const [serverId, at] of Object.entries(src.played ?? {})) out.push({ kind: 'join', at, t: dated(at), id: serverId });
  for (const r of src.reviews ?? []) {
    const t = dated(r.when);
    if (t > 0) out.push({ kind: 'review', at: r.when, t, id: `${r.serverId}:${r.commentId}` });
  }
  for (const [serverId, at] of Object.entries(src.bumps ?? {})) out.push({ kind: 'bump', at, t: dated(at), id: serverId });
  for (const [eventId, r] of Object.entries(src.rsvps ?? {})) out.push({ kind: 'going', at: r.at, t: dated(r.at), id: eventId });
  for (const [eventId, a] of Object.entries(src.attended ?? {})) out.push({ kind: 'attend', at: a.at, t: dated(a.at), id: eventId });
  return out.filter((e) => e.t > 0).sort((a, b) => b.t - a.t);
}
