// The creator program's rules — pure: the numbers, who qualifies, what an
// application and a server form need before they can be saved, and how a saved
// form becomes a server record. No storage, no UI and no clock: `now` is passed in.

import type { PlayerRef } from '../types/player';
import type { ApplicationAnswers, Condition, CreatorApplication, CreatorStanding, ServerDraft } from '../types/creator';
import type { Gamemode, GameServer } from '../types/server';
import { DEFAULT_PORT, readTarget } from './connect';

/** The program's numbers, in one place. */
export const PROGRAM = {
  minHours: 20,
  minAccountDays: 30,
  maxServers: 3,
  pitchMax: 300,
  nameMin: 3,
  nameMax: 48,
  playersMin: 16,
  playersMax: 500,
  maxTags: 6,
  maxHighlights: 3,
} as const;

export const GAMEMODES: readonly Gamemode[] = ['roleplay', 'freeroam', 'racing', 'deathmatch', 'milsim', 'creative'];
export const LANGUAGES: readonly string[] = ['en', 'es', 'fr', 'de', 'pt-br'];
export const AGE_RATINGS: readonly ServerDraft['facts']['ageRating'][] = ['everyone', 'teen', 'mature'];

/** What the three conditions are judged on. */
export interface StandingFacts {
  hoursPlayed: number;
  accountDays: number;
  banned: boolean;
}

/** The three conditions, each with what is true now. */
export function conditionsOf(f: StandingFacts): Condition[] {
  return [
    { key: 'hours', text: `${PROGRAM.minHours} hours played`, met: f.hoursPlayed >= PROGRAM.minHours, now: `${Math.floor(f.hoursPlayed)} h` },
    { key: 'accountDays', text: `Account at least ${PROGRAM.minAccountDays} days old`, met: f.accountDays >= PROGRAM.minAccountDays, now: `${f.accountDays} day${f.accountDays === 1 ? '' : 's'}` },
    { key: 'clean', text: 'No bans on record', met: !f.banned, now: f.banned ? 'banned' : 'clean' },
  ];
}

/** Where a player stands. The conditions decide who may apply; a creator, or an
 *  application still in review, may not apply again — a declined one may. */
export function standingOf(o: {
  isCreator: boolean;
  creatorSince: string | null;
  application: CreatorApplication | null;
  facts: StandingFacts;
  servers: number;
}): CreatorStanding {
  const conditions = conditionsOf(o.facts);
  return {
    isCreator: o.isCreator,
    creatorSince: o.creatorSince,
    application: o.application,
    conditions,
    canApply: !o.isCreator && o.application?.state !== 'inReview' && conditions.every((c) => c.met),
    servers: o.servers,
    maxServers: PROGRAM.maxServers,
  };
}

const nameProblem = (name: string) => (name.trim().length < PROGRAM.nameMin || name.trim().length > PROGRAM.nameMax ? `Give your server a name (${PROGRAM.nameMin}–${PROGRAM.nameMax} characters).` : null);

/** The first thing an application is missing, in the page's words; null when it is whole. */
export function checkApplication(a: ApplicationAnswers): string | null {
  const problem = nameProblem(a.name);
  if (problem) return problem;
  if (!GAMEMODES.includes(a.category)) return 'Pick the kind of server.';
  if (!a.language) return 'Pick the language.';
  if (a.address.trim() && readTarget(a.address).kind !== 'address') return "That doesn't look like a server address.";
  if (!a.pitch.trim() || a.pitch.trim().length > PROGRAM.pitchMax) return `Tell players what it is (up to ${PROGRAM.pitchMax} characters).`;
  return null;
}

/** The first thing a server form is missing, in the page's words; null when it is whole. */
export function checkDraft(d: ServerDraft): string | null {
  const problem = nameProblem(d.name);
  if (problem) return problem;
  if (!GAMEMODES.includes(d.category)) return 'Pick the kind of server.';
  if (readTarget(d.address).kind !== 'address') return "That doesn't look like a server address.";
  if (!Number.isInteger(d.maxPlayers) || d.maxPlayers < PROGRAM.playersMin || d.maxPlayers > PROGRAM.playersMax) return `The player cap is a whole number from ${PROGRAM.playersMin} to ${PROGRAM.playersMax}.`;
  if (!d.language) return 'Pick the language.';
  if (d.tags.length > PROGRAM.maxTags) return `Up to ${PROGRAM.maxTags} tags.`;
  if (d.highlights.filter((h) => h.trim()).length > PROGRAM.maxHighlights) return `Up to ${PROGRAM.maxHighlights} bullets.`;
  return null;
}

/** A created server's id: `c-` and the name as a slug, so it never shares an id
 *  with a listed one — and never with an earlier one of the same name. */
export function serverId(name: string, taken: Set<string>): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'server';
  let id = `c-${slug}`;
  for (let n = 2; taken.has(id); n++) id = `c-${slug}-${n}`;
  return id;
}

/** A blank form — or one holding what it is given (the launch tool's essentials). */
export function blankDraft(o: Partial<ServerDraft> = {}): ServerDraft {
  const facts = { whitelist: false, micRequired: false, ageRating: 'everyone' as const, modpack: '' };
  return { name: '', category: 'roleplay', description: '', address: '', maxPlayers: 32, language: 'en', tags: [], highlights: [], ...o, facts: { ...facts, ...o.facts } };
}

/** The listing a saved form becomes. What only a backend can measure is left at
 *  zero — and the list says "not measured yet" for a created server, never a
 *  zero that reads like a fact. */
export function serverOf(d: ServerDraft, id: string, owner: PlayerRef, now: string): GameServer {
  const target = readTarget(d.address);
  const server = target.kind === 'address' ? target.server : d.address.trim();
  const cut = server.lastIndexOf(':');
  return {
    id,
    name: d.name.trim(),
    host: cut > 0 ? server.slice(0, cut) : server,
    port: cut > 0 ? Number(server.slice(cut + 1)) : DEFAULT_PORT,
    players: 0,
    maxPlayers: d.maxPlayers,
    ping: 0,
    gamemode: d.category,
    language: d.language,
    tags: [...d.tags],
    description: d.description.trim(),
    playerHistory: [],
    downloadMb: 0,
    hoursPlayed30d: 0,
    uptime30d: 0,
    region: '',
    version: '1.0',
    updatedAt: now,
    createdAt: now,
    facts: { whitelist: d.facts.whitelist, micRequired: d.facts.micRequired, ageRating: d.facts.ageRating, ...(d.facts.modpack.trim() ? { modpack: d.facts.modpack.trim() } : {}) },
    highlights: d.highlights.map((h) => h.trim()).filter(Boolean),
    owner,
  };
}
