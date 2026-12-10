// The creator program's records — the launcher's own vocabulary. A real backend
// sends the same shapes over the wire: data/creatorBackend.ts is the contract.

import type { PlayerRef } from './player';
import type { Gamemode, GameServer } from './server';

export type ApplicationState = 'inReview' | 'approved' | 'declined' | 'withdrawn';

/** What an applicant intends to run — four of the five answers, as written. */
export interface Intent {
  name: string;
  category: Gamemode;
  language: string;
  /** `host:port` when they already have a server; null otherwise. */
  address: string | null;
}

/** The application's five answers, as typed. */
export interface ApplicationAnswers {
  name: string;
  category: Gamemode;
  language: string;
  address: string;
  pitch: string;
}

export interface CreatorApplication {
  id: string;
  playerId: string;
  state: ApplicationState;
  intent: Intent;
  pitch: string;
  createdAt: string;
  /** How the three conditions stood when it was sent. */
  stood: { hours: number; accountDays: number; clean: boolean };
  decidedAt: string | null;
  decidedBy: string | null;
  /** The staff's words — a decline's reason, or a welcome. */
  note: string | null;
}

/** The server form, whole. The record has ONE text about a server. */
export interface ServerDraft {
  name: string;
  category: Gamemode;
  /** What the card and the page say about it — "No description yet" while empty. */
  description: string;
  address: string;
  maxPlayers: number;
  language: string;
  tags: string[];
  /** Up to three bullets — the card's "What's inside". */
  highlights: string[];
  facts: {
    whitelist: boolean;
    micRequired: boolean;
    ageRating: 'everyone' | 'teen' | 'mature';
    modpack: string;
  };
}

/** The launch tool's four essentials — the rest of the form starts blank. */
export interface FirstServer {
  name: string;
  category: Gamemode;
  address: string;
  maxPlayers: number;
}

/** A server created on this device: its listing, the form it came from, and what
 *  the creator controls. */
export interface CreatorServer {
  id: string;
  owner: PlayerRef;
  draft: ServerDraft;
  record: GameServer;
  /** Hidden: out of the public list, still the creator's. */
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Condition {
  key: 'hours' | 'accountDays' | 'clean';
  /** The condition, in the page's words. */
  text: string;
  met: boolean;
  /** What is true now: "14 h", "41 days", "clean". */
  now: string;
}

/** The dev-only "view as": yourself, a plain player (not staff, nothing of
 *  theirs), an eligible player (the three conditions met). Null is yourself. */
export type View = 'yourself' | 'plain' | 'eligible';

export interface CreatorStanding {
  isCreator: boolean;
  creatorSince: string | null;
  application: CreatorApplication | null;
  conditions: Condition[];
  canApply: boolean;
  servers: number;
  maxServers: number;
}
