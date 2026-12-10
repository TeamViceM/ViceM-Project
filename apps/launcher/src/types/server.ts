// The masterlist contract — mirrored field-for-field by vicem-core::GameServer
// (camelCase over the wire). See docs/DESIGN.md before changing anything here.
//
// Two groups of fields, apart from the listing's own. The trust and engagement
// surfaces: rating with two windows + label floors, hours played as the
// ranking signal, uptime, region, version, facts split from taste tags.
// And identity: players travel as refs (`PlayerRef`, types/player.ts) — a
// server's `owner`, an event's `goingPlayers` — resolved to records behind
// dataSource.getPlayer, the same shape servers already have.

import type { PlayerRef } from './player';
import type { Achievement } from './achievement';

export type Gamemode =
  | 'roleplay'
  | 'freeroam'
  | 'racing'
  | 'deathmatch'
  | 'milsim'
  | 'creative';

export type RatingLabel =
  | 'legendary'
  | 'excellent'
  | 'good'
  | 'mixed'
  | 'rough'
  | 'toxic'
  | 'notorious';

/** Steam verbiage for the *user-rating* displays (hover card, rating block)
 *  — the ViceM short labels stay on ribbons/rows; this is the familiar
 *  long-form text next to the actual vote numbers. */
export const RATING_TEXT: Record<RatingLabel, string> = {
  legendary: 'Overwhelmingly Positive',
  excellent: 'Very Positive',
  good: 'Mostly Positive',
  mixed: 'Mixed',
  rough: 'Mostly Negative',
  toxic: 'Very Negative',
  notorious: 'Overwhelmingly Negative',
};

export interface RatingWindow {
  pctPositive: number;
  count: number;
}

/** Session-vote rating, Steam reviews model: recent 30d + all-time windows. */
export interface ServerRating {
  recent: RatingWindow;
  all: RatingWindow;
  label: RatingLabel;
}

/** Community bumps — "I play here, this deserves eyes now" (data/bumps.ts).
 *  Two windows: the rating system's shape on a faster clock. Absent = no
 *  live bumps. Your OWN bump is local state, never on the wire — like votes. */
export interface BumpStats {
  last24h: number;
  last7d: number;
}

/** Structured facts (filters) — deliberately separate from free `tags`
 *  (taste/similarity). Tags answer "what is it like", facts answer "is it
 *  true that…". */
export interface ServerFacts {
  whitelist: boolean;
  modpack?: string;
  micRequired: boolean;
  ageRating?: string;
}

/** Owner-uploaded showcase media — Steam capsule behavior: static first
 *  frame, hover plays (video if present, else an animated crossfade). */
export interface Showcase {
  images: string[];
  videos?: string[];
}

/** What kind of event — drives the microlabel colour. */
export type EventTag = 'race' | 'rp' | 'meetup' | 'tournament' | 'update';

/** A community event published by the server's owner — race night, story arc,
 *  meetup. ISO times; `endsAt` absent = 2h. `going` is the backend's count
 *  (absent = unknown, the count hides); your own RSVP is local state layered
 *  on top, never on the wire — like votes and bumps. */
export interface ServerEvent {
  id: string;
  title: string;
  blurb?: string;
  startsAt: string;
  endsAt?: string;
  tag: EventTag;
  going?: number;
  /** The first few attendees by id — the "who's going" list. Your own RSVP
   *  is local state layered on top (you lead the list), never on the wire. */
  goingPlayers?: PlayerRef[];
}

/** What kind of post a server's owner wrote. */
export type PostTag = 'patch' | 'event' | 'news';

/** A post by a server's owner — patch notes, an event call, news.
 *  Owner-published like the server's events; the brain stamps `at` relative
 *  to its own start. */
export interface ServerPost {
  id: string;
  tag: PostTag;
  title: string;
  deck: string;
  /** The post, paragraph by paragraph. */
  body: string[];
  at: string;
}

export interface GameServer {
  id: string;
  name: string;
  host: string;
  port: number;
  players: number;
  maxPlayers: number;
  ping: number;
  gamemode: Gamemode;
  language: string;
  tags: string[];
  description: string;
  /** Recent player counts, oldest first (mock: 12 deterministic points). */
  playerHistory: number[];
  /** Asset-pack download estimate in MB. */
  downloadMb: number;
  /** ISO timestamp of the local player's last session; absent = never. */
  lastPlayed?: string;

  // --- Steam-pattern pass additions ---
  /** Two-window session-vote rating. Absent = not yet rated (floor hit). */
  rating?: ServerRating;
  /** Community bumps, two windows. Absent = none. */
  bumps?: BumpStats;
  /** Engagement — hours played across all players, last 30d. The honest
   *  ranking signal; player count rewards full servers, this rewards love. */
  hoursPlayed30d: number;
  /** Uptime percentage over 30d — trust surface shown before joining. */
  uptime30d: number;
  /** PoP-style region code from the baked region manifest (data/regions.ts).
   *  Empty until the masterlist has placed the server: one listed straight
   *  from its creation form has none, so nothing prints it beside a separator. */
  region: string;
  /** Owner-set version/epoch — drives "recently changed" surfacing. */
  version: string;
  updatedAt: string;
  /** ISO date the server first appeared on the masterlist; absent =
   *  established (pre-tracking). Powers "new & trending" + the fairness
   *  queue's baseline-exposure guarantee. */
  createdAt?: string;
  /** Banner/showcase media. Absent → generated gradient fallback. */
  showcase?: Showcase;
  /** Owner-written feature bullets ("Player-driven economy") — the server
   *  card's "What's inside" list. Absent = none provided. */
  highlights?: string[];
  /** Owner-published achievements, like highlights — each with the rule that
   *  earns it (the mock evaluates the rule; the backend will award by its own
   *  events). Absent = none. */
  achievements?: Achievement[];
  /** Owner-published upcoming events, soonest first. Absent = none. */
  events?: ServerEvent[];
  /** The owner's posts, newest first. Absent = none. */
  posts?: ServerPost[];
  /** Who runs it. Absent = the masterlist has no owner on record. */
  owner?: PlayerRef;
  facts: ServerFacts;
}

/** Label with min-count floors (reviews.md): never show "100%" from 2 votes.
 *  Floors: legendary ≥95% @ ≥500 · excellent ≥80% @ ≥50 · good ≥70% ·
 *  notorious <20% @ ≥500 (the legendary mirror) · below 50 votes a server
 *  is simply "not yet rated". */
export function ratingLabelFrom(recent: RatingWindow): RatingLabel | null {
  if (recent.count < 50) return null;
  if (recent.pctPositive >= 95 && recent.count >= 500) return 'legendary';
  if (recent.pctPositive >= 80) return 'excellent';
  if (recent.pctPositive >= 70) return 'good';
  if (recent.pctPositive >= 40) return 'mixed';
  if (recent.pctPositive >= 20) return 'rough';
  // the legendary mirror: enough votes to be statistically sure the server
  // is bad. Big-but-bad is a different verdict from small-and-bad.
  if (recent.count >= 500) return 'notorious';
  return 'toxic';
}

/** Steam-style color tone for the long-form verbiage ("Mostly Negative"…):
 *  Steam paints every positive tier blue, Mixed yellow, and everything
 *  below 40% red. Mapped to ViceM tokens: teal (data) for positive,
 *  amber (attention) for mixed, danger for negative — the short
 *  microlabels already carry these grades; this tones the sentences. */
export function ratingTone(label: RatingLabel): 'pos' | 'mid' | 'neg' {
  if (label === 'rough' || label === 'toxic' || label === 'notorious') return 'neg';
  if (label === 'mixed') return 'mid';
  return 'pos';
}

export interface NewsItem {
  id: string;
  tag: 'announce' | 'devpost' | 'patch';
  title: string;
  date: string;
  /** Short standfirst for cards; the full text lives in `long`. */
  body: string;
  /** One-line standfirst shown in the Home rail. */
  deck?: string;
  /** Byline shown on the reading page. */
  author?: string;
  /** Full long-form paragraphs for the Announcements page; absent → [body]. */
  long?: string[];
}
