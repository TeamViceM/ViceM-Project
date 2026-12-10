// The identity contract — mirrored by vicem-core::PlayerRef / Player
// (camelCase over the wire). A PlayerRef travels wherever a player is
// mentioned; the record behind it comes from dataSource.getPlayer(id).

/** A light reference carried on the wire — a review's author, a server's
 *  owner, an event's attendees. */
export interface PlayerRef {
  id: string;
  handle: string;
}

/** A platform role. Staff run ViceM; Creator is DERIVED from owning a
 *  server (the server-creation pipeline fills `owns`), never stored. */
export type Role = 'staff' | 'creator';

/** A profile post — a line someone put on their own page, newest first. */
export interface Post {
  id: string;
  text: string;
  /** ISO — when it was posted. */
  at: string;
}

/** One of their reviews you can see — the card quotes the first. */
export interface PlayerReview {
  serverId: string;
  commentId: string;
  up: boolean;
  text: string;
  when: string;
  /** Their hours on that server (the review's own figure). */
  hours: number;
}

/** The record behind a ref. */
export interface Player {
  id: string;
  handle: string;
  /** Index into the preset avatar palette set (data/mockPlayers.ts); the
   *  tile prints the handle's initials over it. */
  avatar: number;
  /** ISO date — the account's creation (yours: first run). */
  memberSince: string;
  /** Absent = unknown (you, until v1 times real sessions). */
  hoursTotal?: number;
  /** Server ids, most-hours first (≤ 6). */
  regulars: string[];
  /** Server ids this player runs. */
  owns: string[];
  /** Newest first, what you can see. */
  reviews: PlayerReview[];
  /** Qualified ids of achievements earned (`launcher:x`, `<serverId>:x`).
   *  Yours is DERIVED, never stored; the mock seeds the roster's, the backend
   *  will send them. Absent = none on record. */
  earned?: string[];
  /** Roles the PLATFORM granted (`staff`); absent = none. Yours comes from
   *  the profile record (the owner's install is staff), theirs from the
   *  record. Creator is not here — see Role. */
  roles?: Role[];
  /** Their posts, newest first; absent = none on record (yours live in the
   *  `vicem.posts` store — data/posts.ts). */
  posts?: Post[];
}

/** Your counts as the surfaces print them — derived, never stored. */
export interface MeStats {
  sessions: number;
  servers: number;
  reviews: number;
  bumps: number;
  going: number;
  friends: number;
}
