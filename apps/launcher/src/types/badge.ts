// A badge — something you KEEP and GROW, apart from an achievement (a thing
// you did once). Levels 1–5 feed the account level, the way Steam's badges
// feed XP; a server badge's level IS your level on that server.
// The math lives in data/progression.ts and the pictures in
// components/badgeArt.tsx: change all three together.

import type { EventTag } from './server';

export type BadgeFamily = 'server' | 'event' | 'launcher';

/** A badge's pictogram — the emblem's own drawings (components/badgeArt.tsx),
 *  not the UI's 24-grid line icons. */
export type BadgeArt = 'compass' | 'bolt' | 'hourglass' | 'speech' | 'candle' | 'flag' | 'mask' | 'pin' | 'trophy' | 'rocket';

export type BadgeEmblem =
  /** A coin carrying the server's letters — a server badge. */
  | { kind: 'server'; serverId: string }
  /** A medal carrying the event tag's picture — an event badge. */
  | { kind: 'event'; tag: EventTag }
  /** A free-standing picture — the long road. */
  | { kind: 'icon'; art: BadgeArt };

export interface Badge {
  id: string;
  family: BadgeFamily;
  name: string;
  emblem: BadgeEmblem;
  /** Index into the player palettes (a server badge reads the server's). */
  palette: number;
  /** 0 = none yet (drawn hollow, with its first tier in words). */
  level: number;
  maxLevel: number;
  /** When it was earned — an event badge's attendance. */
  at?: string;
  /** The next tier in plain words, when one is left. */
  next?: string;
}
