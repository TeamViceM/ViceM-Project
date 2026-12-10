// The creator program's contract with a backend — and its one implementation
// today, the local mock, which keeps everything in the launcher's own storage.
//
// THE HAND-OFF. A real backend implements `CreatorBackend` over its API and takes
// `localCreatorBackend`'s place; no screen changes. What only it can decide:
//   - who is really asking: every call below is "as the signed-in player"
//   - the real hours played, the real account age, and whether the account is banned
//   - who may review (the staff role) — and that staff never review their own
//   - whether a server's name or address is already taken
//   - everything measured about a created server: players, ping, uptime, hours
//     played, its region — the form supplies none of it, so a listing that was
//     just created carries none, and the screens say so until the backend fills it
//   - how often a player may apply, and what a withdrawn or declined application keeps
//   - what happens to saved places and history when a server is deleted
// To come, named here so nobody invents them twice: cover uploads, stats for the
// creator's servers, achievements and events attached to a created server.

import type { Player, PlayerRef } from '../types/player';
import type { ApplicationAnswers, CreatorApplication, CreatorServer, CreatorStanding, FirstServer, ServerDraft, View } from '../types/creator';
import type { CreatorDoc } from './creator';
import { readTarget } from './connect';
import { ME, loadCreator, saveCreator } from './creator';
import { PROGRAM, blankDraft, checkApplication, checkDraft, conditionsOf, serverId, serverOf, standingOf, type StandingFacts } from './creatorProgram';
import { cleanHandle, getProfile, rolesOf } from './profile';
import { ageDays } from './time';

export interface CreatorBackend {
  // ---- the player
  /** Where they stand: a creator, their application, the three conditions. */
  standing(): Promise<CreatorStanding>;
  /** Send an application. Refused, in words, when it is not whole or not allowed. */
  apply(answers: ApplicationAnswers): Promise<CreatorApplication>;
  /** Take an application back while it is in review. */
  withdraw(): Promise<CreatorApplication | null>;
  // ---- staff
  /** Every application, newest first. */
  applications(): Promise<CreatorApplication[]>;
  /** Decide one. A decline carries the reason the applicant will read. */
  review(id: string, decision: 'approved' | 'declined', note: string): Promise<CreatorApplication>;
  /** Players whose handle begins so — the launch tool's "who". */
  searchPlayers(query: string): Promise<PlayerRef[]>;
  /** Make a player a creator, with a first server that is listed at once. */
  grantCreator(handle: string, first: FirstServer): Promise<{ creator: PlayerRef; server: CreatorServer }>;
  // ---- the creator
  /** The servers they run, hidden ones included, newest first. */
  myServers(): Promise<CreatorServer[]>;
  createServer(draft: ServerDraft): Promise<CreatorServer>;
  /** The form again, whole or in part; the record follows it. */
  updateServer(id: string, patch: Partial<ServerDraft>): Promise<CreatorServer>;
  /** Hidden: out of the public list, still the creator's. */
  setServerHidden(id: string, hidden: boolean): Promise<CreatorServer>;
  deleteServer(id: string): Promise<void>;
}

/** Refuse, in words the caller shows. */
const refuse = (words: string): never => {
  throw new Error(words);
};
const now = () => new Date().toISOString();

/** Staff, as the launcher can tell: the record's role — and never under a "view as". */
export function isStaff(view: View | null): boolean {
  return (view === null || view === 'yourself') && rolesOf(getProfile()).includes('staff');
}

/** What the mock needs from outside. */
export interface LocalDeps {
  /** The minutes the runtime really ran for this player. */
  realMinutes: () => Promise<number>;
  /** The roster — empty where there is none to ask (a release build). */
  roster: () => Promise<Player[]>;
}

type Doc = ReturnType<typeof loadCreator>;

const mineLatest = (doc: Doc) => [...doc.applications].reverse().find((a) => a.playerId === ME) ?? null;
const mineServers = (doc: Doc) => doc.servers.filter((s) => s.owner.id === ME);
const taken = (doc: Doc) => new Set(doc.servers.map((s) => s.id));

/** The mock's queue, once: three roster players waiting, each with a server in
 *  another category — so the staff side has something to review the first time.
 *  Given a document, it is the base: the checks' reset seeds a fresh one, in one
 *  write over whatever was there. */
export function seedCreatorApplications(base?: CreatorDoc): void {
  const doc = base ?? loadCreator();
  if (doc.seeded) return;
  const at = now();
  const seeds: [string, string, CreatorApplication['intent']['category'], string, number, number, string][] = [
    ['vacay_mike', 'Lowside Cruise', 'freeroam', 'en', 64, 210, 'Cars, meets and no rule-book drama. We start downtown and end wherever the night goes.'],
    ['noor', 'Crosstown Studio', 'creative', 'en', 38, 95, 'A build server with plot rooms and a shared tool locker. Bring a plan and we hand you the keys.'],
    ['sofiar', 'Drift Hermandad', 'racing', 'es', 81, 300, 'Pista de drift y torneos los jueves. Coches de calle, respeto y nada de pay-to-win.'],
  ];
  const applications = seeds.map(([playerId, name, category, language, hours, accountDays, pitch], i): CreatorApplication => ({
    id: `a${doc.seq + i + 1}`,
    playerId,
    state: 'inReview',
    intent: { name, category, language, address: null },
    pitch,
    createdAt: at,
    stood: { hours, accountDays, clean: true },
    decidedAt: null,
    decidedBy: null,
    note: null,
  }));
  saveCreator({ ...doc, seq: doc.seq + seeds.length, applications, seeded: true });
}

export function localCreatorBackend(deps: LocalDeps): CreatorBackend {
  const facts = async (doc: Doc): Promise<StandingFacts> => {
    if (doc.view === 'eligible') return { hoursPlayed: PROGRAM.minHours, accountDays: PROGRAM.minAccountDays, banned: false };
    return { hoursPlayed: (await deps.realMinutes()) / 60, accountDays: ageDays(getProfile().createdAt), banned: doc.banned };
  };
  const asCreator = (doc: Doc) => (doc.creatorSince[ME] ? undefined : refuse('You are not a creator yet.'));
  const owned = (doc: Doc, id: string) => doc.servers.find((s) => s.id === id && s.owner.id === ME) ?? refuse('That server is not yours.');
  const meRef = (): PlayerRef => ({ id: ME, handle: getProfile().handle });

  return {
    async standing() {
      const doc = loadCreator();
      // a plain player (the view-as) has nothing of this player's; an eligible one keeps it
      const plain = doc.view === 'plain';
      const since = plain ? undefined : doc.creatorSince[ME];
      return standingOf({
        isCreator: !!since,
        creatorSince: since ?? null,
        application: plain ? null : mineLatest(doc),
        facts: await facts(doc),
        servers: plain ? 0 : mineServers(doc).length,
      });
    },
    async apply(answers) {
      const problem = checkApplication(answers);
      if (problem) refuse(problem);
      const doc = loadCreator();
      if (doc.creatorSince[ME]) refuse('You are already a creator.');
      if (mineLatest(doc)?.state === 'inReview') refuse('Your application is still in review.');
      const stood = await facts(doc);
      if (!conditionsOf(stood).every((c) => c.met)) refuse('The three conditions are not met yet.');
      const address = answers.address.trim();
      const application: CreatorApplication = {
        id: `a${doc.seq + 1}`,
        playerId: ME,
        state: 'inReview',
        intent: {
          name: answers.name.trim(),
          category: answers.category,
          language: answers.language,
          address: address ? (readTarget(address) as { server: string }).server : null,
        },
        pitch: answers.pitch.trim(),
        createdAt: now(),
        stood: { hours: stood.hoursPlayed, accountDays: stood.accountDays, clean: !stood.banned },
        decidedAt: null,
        decidedBy: null,
        note: null,
      };
      saveCreator({ ...doc, seq: doc.seq + 1, applications: [...doc.applications, application] });
      return application;
    },
    async withdraw() {
      const doc = loadCreator();
      const a = mineLatest(doc);
      if (!a || a.state !== 'inReview') return null;
      const next = { ...a, state: 'withdrawn' as const };
      saveCreator({ ...doc, applications: doc.applications.map((x) => (x.id === a.id ? next : x)) });
      return next;
    },
    async applications() {
      return [...loadCreator().applications].reverse();
    },
    async review(id, decision, note) {
      const doc = loadCreator();
      if (!isStaff(doc.view)) refuse('Only staff can review an application.');
      const a = doc.applications.find((x) => x.id === id);
      if (!a || a.state !== 'inReview') return refuse('That application is not waiting.');
      const words = note.trim();
      if (decision === 'declined' && !words) refuse('Say why, in a sentence — the applicant reads these words.');
      const at = now();
      const next: CreatorApplication = { ...a, state: decision, decidedAt: at, decidedBy: getProfile().handle, note: words || null };
      saveCreator({
        ...doc,
        applications: doc.applications.map((x) => (x.id === id ? next : x)),
        creatorSince: decision === 'approved' ? { ...doc.creatorSince, [a.playerId]: at } : doc.creatorSince,
      });
      return next;
    },
    async searchPlayers(query) {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      try {
        return (await deps.roster()).filter((p) => p.handle.toLowerCase().startsWith(q)).slice(0, 6).map((p) => ({ id: p.id, handle: p.handle }));
      } catch {
        return [];
      }
    },
    async grantCreator(handle, first) {
      if (!isStaff(loadCreator().view)) refuse('Only staff can create a creator.');
      const name = cleanHandle(handle);
      if (!name) refuse('Who is this creator? Type a handle.');
      const draft = blankDraft(first);
      const problem = checkDraft(draft);
      if (problem) refuse(problem);
      let roster: Player[] = [];
      try {
        roster = await deps.roster();
      } catch {
        roster = [];
      }
      const doc = loadCreator();
      const known = roster.find((p) => p.handle.toLowerCase() === name.toLowerCase());
      const creator: PlayerRef = known ? { id: known.id, handle: known.handle } : { id: `u-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, handle: name };
      const at = now();
      const id = serverId(draft.name, taken(doc));
      const server: CreatorServer = { id, owner: creator, draft, record: serverOf(draft, id, creator, at), hidden: false, createdAt: at, updatedAt: at };
      saveCreator({ ...doc, servers: [...doc.servers, server], creatorSince: { ...doc.creatorSince, [creator.id]: at } });
      return { creator, server };
    },
    async myServers() {
      return [...mineServers(loadCreator())].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    },
    async createServer(draft) {
      const doc = loadCreator();
      asCreator(doc);
      if (mineServers(doc).length >= PROGRAM.maxServers) refuse(`You run ${PROGRAM.maxServers} servers already — the most a creator runs.`);
      const problem = checkDraft(draft);
      if (problem) refuse(problem);
      const at = now();
      const id = serverId(draft.name, taken(doc));
      const server: CreatorServer = { id, owner: meRef(), draft, record: serverOf(draft, id, meRef(), at), hidden: false, createdAt: at, updatedAt: at };
      saveCreator({ ...doc, servers: [...doc.servers, server] });
      return server;
    },
    async updateServer(id, patch) {
      const doc = loadCreator();
      asCreator(doc);
      const server = owned(doc, id);
      const draft: ServerDraft = { ...server.draft, ...patch, facts: { ...server.draft.facts, ...patch.facts } };
      const problem = checkDraft(draft);
      if (problem) refuse(problem);
      const at = now();
      const next: CreatorServer = { ...server, draft, record: serverOf(draft, server.id, server.owner, at), updatedAt: at };
      saveCreator({ ...doc, servers: doc.servers.map((x) => (x.id === id ? next : x)) });
      return next;
    },
    async setServerHidden(id, hidden) {
      const doc = loadCreator();
      asCreator(doc);
      const server = owned(doc, id);
      const next = { ...server, hidden, updatedAt: now() };
      saveCreator({ ...doc, servers: doc.servers.map((x) => (x.id === id ? next : x)) });
      return next;
    },
    async deleteServer(id) {
      const doc = loadCreator();
      asCreator(doc);
      owned(doc, id);
      saveCreator({ ...doc, servers: doc.servers.filter((x) => x.id !== id) });
    },
  };
}
