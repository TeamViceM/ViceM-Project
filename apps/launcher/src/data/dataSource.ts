// The seam. The UI talks ONLY to a DataSource — never to the OS, the network,
// or Tauri directly. The seam's four calls reach the Rust service (the brain,
// crates/vicem-host) over whichever transport this app runs on (transport.ts):
// HTTP to the dev server in the browser loop, Tauri's IPC in the window — the
// same routes, the same words. The personal stores — profile, friends,
// sessions, comments, bumps, RSVPs — are the service's own (one file under
// its home). The swap must be invisible to every component.

import type { GameServer, NewsItem, ServerEvent } from '../types/server';
import type { Player } from '../types/player';
import type { Presence } from '../types/presence';
import type { Achievement, AchievementRule } from '../types/achievement';
import type { RuntimeHandle } from './httpDataSource';
import { castBump, loadBumps, refreshBumps } from './bumps';
import { eventState, fmtWhen, orderEntries, loadRsvps } from './events';
import { ownerRefOf, PLAYER_PALETTES, SEED_FRIENDS } from './mockPlayers';
import { loadSessionCounts } from './community';
import { mergeServers, rememberServers, seenServers } from './serverCache';
import { loadFriends, reloadFriends, removeFriend, requestFriend, saveFriends } from './friends';
import { ME, readMe, type Me } from './players';
import { cleanHandle, getProfile, reloadProfile, saveProfile } from './profile';
import { recordJoin, refreshSessions } from './sessions';
import { clearAttended, loadAttended, reloadAttended } from './attended';
import { clearPosts, deletePost, loadPosts, writePost } from './posts';
import * as progression from './progression';
import { allAchievements, deriveEarned, isEarned, LAUNCHER_ACHIEVEMENTS, type AchievementHit, type RuleScope } from './achievements';
import { serve, SERVE_URL } from './httpDataSource';
import { transport } from './transport';
import * as storage from './storage';
import * as connectBox from './connect';
import * as partner from './partner';
import * as creatorProgram from './creatorProgram';
import { creatorWaiting, emptyDoc, EVENT as CREATOR_EVENT, loadCreator, readCreator, reloadCreator, saveCreator, setCreatorView } from './creator';
import { isStaff, localCreatorBackend, seedCreatorApplications, type CreatorBackend } from './creatorBackend';
import type { CreatorServer } from '../types/creator';

/** A masterlist query — the request-object lifecycle. `{}` is the whole list;
 *  `ids` re-probes exactly those (a page's refresh of its rows). */
export interface ServerQuery {
  filter?: string;
  limit?: number;
  deadlineMs?: number;
  ids?: string[];
}

/** One read of an open query: the servers that answered since the cursor,
 *  in answer order — `done` once everyone answered, or the deadline passed
 *  (whoever didn't is not counted). */
export interface QueryBatch {
  servers: GameServer[];
  cursor: number;
  answered: number;
  total: number;
  done: boolean;
}

export interface QueryTicket {
  queryId: number;
  batch: QueryBatch;
}

export interface DataSource {
  readonly kind: 'http' | 'tauri';
  /** The whole list in one shot — the storefront pages' convenience. */
  listServers(): Promise<GameServer[]>;
  /** Open a query; the ticket carries the first read. Read it with
   *  `pollQuery` until `done`, then `closeQuery` (or earlier: the cancel). */
  openQuery(q?: ServerQuery): Promise<QueryTicket>;
  pollQuery(queryId: number, cursor: number): Promise<QueryBatch>;
  closeQuery(queryId: number): Promise<void>;
  /** One server's ping, measured now (null = unknown id). */
  pingServer(id: string): Promise<number | null>;
  getNews(): Promise<NewsItem[]>;
  /** The record behind a player reference. null = unknown (the UI shows a
   *  stub built from the ref, so a card never breaks). */
  getPlayer(id: string): Promise<Player | null>;
  /** The live slice: who is where right now. Batched (a card asks for one,
   *  the rail for every friend); ids it doesn't know are simply absent. */
  getPresence(ids: string[]): Promise<Presence[]>;
  /** The runtime manager: the compat layer's catalog, setup and launch. */
  readonly runtime: RuntimeHandle;
}

/** One event flattened with its server — the events checks' read of the brain. */
export type FlatEvent = Omit<ServerEvent, 'blurb'> & { serverId: string };

/** A server's live population read (the heat check). */
export interface Population {
  players: number;
  history: number[];
}

/** The dev/check surface for events (DEV builds only, merged into __vicem). */
export interface EventsHandle {
  all: () => Promise<FlatEvent[]>;
  /** Slide the brain's generation clock (ms); returns the new offset. */
  offset: (ms?: number) => Promise<number>;
  players: (id: string) => Promise<Population>;
  fmtWhen: typeof fmtWhen;
  order: typeof orderEntries;
  state: typeof eventState;
}

/** The dev/check surface for identity (DEV builds only, merged into __vicem). */
export interface PlayersHandle {
  list: () => Promise<GameServer[]>;
  get: (id: string) => Promise<Player | null>;
  /** The derived self WITH stats (the seam's getPlayer strips them). */
  me: () => Promise<Me>;
  roster: () => Promise<Player[]>;
  ownerOf: (serverId: string) => { id: string; handle: string };
  setHandle: (h: string) => void;
  setAvatar: (i: number) => void;
  /** Record a join the way a real one does (the sessions store + FLIP pass). */
  join: (serverId: string) => void;
  /** Cast a bump straight into the store (the UI's button has eligibility
   *  guards a check must not have to satisfy). */
  bump: (serverId: string) => void;
  /** Dev/check: wipe every personal store (not the profile, not friends) and re-read. */
  reset: () => void;
  /** Dev/check: the platform's roles on your record (an explicit empty list = none). */
  setRoles: (roles: ('staff')[]) => void;
  /** Dev/check: re-read every personal store from storage — a check that
   *  put keys back behind the stores' backs ends consistent. */
  sync: () => void;
  /** Your friends, as ids (the starter list is the seed's). */
  friends: () => string[];
  setFriends: (ids: string[]) => void;
  /** The live slice, batched; ids it doesn't know are absent. */
  presence: (ids: string[]) => Promise<Presence[]>;
  /** Force a state (null = offline) and fire the event. */
  setPresence: (id: string, serverId: string | null) => Promise<void>;
  /** Run the drift n times now; returns how many passes changed anyone. */
  presenceTick: (times?: number) => Promise<number>;
  /** The mock accepts at once; true when the id joined the list. */
  requestFriend: (id: string) => boolean;
  removeFriend: (id: string) => boolean;
  /** The achievements surface: the launcher's list, the rule evaluation by
   *  kind, a qualified-id lookup against the current list, your derived set. */
  achievements: {
    launcher: readonly Achievement[];
    rules: Record<AchievementRule['kind'], (rule: AchievementRule, me: Me, counts: Record<string, number>, scope?: RuleScope) => boolean>;
    lookup: (id: string) => AchievementHit | undefined;
    earned: () => Set<string>;
  };
}

/** The seam's own record for you (the stats are the profile page's alone). */
function meRecord(): Player {
  const { stats: _stats, ...record } = readMe();
  return record;
}

// Servers created on this device (the creator program's mock). The list and the
// cache carry them as if the service had answered them — a real backend's list
// already holds them, and this block goes with it.
let listedCreated = new Set<string>();
let everyCreated = new Set<string>();
const openQueries = new Map<number, ServerQuery | undefined>();

/** A server created on this device: nothing has measured it yet. */
export function isUnmeasured(id: string): boolean {
  return everyCreated.has(id);
}

function createDataSource(): DataSource & {
  surge: (id: string, rate?: number, ticks?: number) => Promise<unknown>;
  bumps: (id: string, n?: number) => Promise<unknown>;
  events: EventsHandle;
  players: PlayersHandle;
  creatorBackend: CreatorBackend;
} {
  // the bumps, sessions, profile and attendance stores keep their own
  // snapshots; the comments and RSVP hooks re-read on the community event
  const sync = () => {
    refreshBumps();
    refreshSessions();
    reloadAttended();
    reloadProfile();
    reloadFriends();
    reloadCreator();
    window.dispatchEvent(new Event('vicem:community'));
  };
  // the creator program's mock: what it needs from the service, and nothing else
  const creatorBackend = localCreatorBackend({
    realMinutes: async () => {
      try {
        const status = await serve.runtime.status();
        return status.sessions.filter((x) => !x.fake).reduce((a, x) => a + (x.elapsedMs ?? 0), 0) / 60_000;
      } catch {
        return 0;
      }
    },
    roster: () => transport.get<Player[]>('/v1/dev/roster'),
  });
  // what was created here answers with the service's own: servers to the list,
  // ownership to their owners' records — never a hidden server
  const listed = (): CreatorServer[] => loadCreator().servers.filter((s) => !s.hidden);
  const withCreated = (list: GameServer[]): GameServer[] => {
    const have = new Set(list.map((s) => s.id));
    return [...list, ...listed().filter((s) => !have.has(s.id)).map((s) => s.record)];
  };
  const answers = (s: GameServer, q: ServerQuery | undefined): boolean => {
    if (q?.ids && !q.ids.includes(s.id)) return false;
    const f = q?.filter?.trim().toLowerCase();
    return !f || [s.name, s.description, s.id, s.gamemode, ...s.tags].some((x) => x.toLowerCase().includes(f));
  };
  const withCreatedBatch = (b: QueryBatch, q: ServerQuery | undefined, first: boolean): QueryBatch => {
    const extra = listed().map((s) => s.record).filter((s) => answers(s, q));
    if (!extra.length) return b;
    const have = new Set(b.servers.map((s) => s.id));
    const room = q?.limit ? Math.max(0, q.limit - b.servers.length) : extra.length;
    const fresh = b.done ? extra.filter((s) => !have.has(s.id)).slice(0, room) : [];
    return { ...b, total: b.total + (first ? extra.length : 0), servers: [...b.servers, ...fresh], answered: b.answered + fresh.length };
  };
  const withOwnership = (p: Player): Player => {
    const owns = loadCreator().servers.filter((s) => s.owner.id === p.id).map((s) => s.id);
    return owns.length ? { ...p, owns: [...new Set([...p.owns, ...owns])] } : p;
  };
  // the cache is the Servers page's list: it carries the created servers too, and
  // forgets one the moment it is hidden or deleted
  const syncCreated = () => {
    const doc = readCreator();
    const was = listedCreated;
    listedCreated = new Set(doc.servers.filter((s) => !s.hidden).map((s) => s.id));
    everyCreated = new Set(doc.servers.map((s) => s.id));
    if (listedCreated.size) mergeServers(doc.servers.filter((s) => !s.hidden).map((s) => s.record));
    const gone = [...was].filter((id) => !listedCreated.has(id));
    if (gone.length) rememberServers(seenServers().filter((s) => !gone.includes(s.id)));
  };
  window.addEventListener(CREATOR_EVENT, syncCreated);
  const surge = (id: string, rate = 12, ticks = 12) => transport.post<{ ok: boolean }>('/v1/dev/surge', { id, rate, ticks });
  const bumps = (id: string, n = 1) => transport.post<{ ok: boolean }>('/v1/dev/bumps', { id, n });
  // the check handle's brain-backed reads go over the wire
  const events: EventsHandle = {
    all: () => transport.get<FlatEvent[]>('/v1/dev/events'),
    offset: (ms = 0) => transport.post<{ offsetMs: number }>('/v1/dev/clock', { offsetMs: ms }).then((r) => r.offsetMs),
    players: (id: string) => transport.get<Population>(`/v1/dev/events/players/${encodeURIComponent(id)}`),
    fmtWhen,
    order: orderEntries,
    state: eventState,
  };
  const players: PlayersHandle = {
    list: () => serve.listServers(),
    get: (id: string) => (id === ME ? Promise.resolve(meRecord()) : serve.getPlayer(id)),
    me: async () => readMe(),
    roster: () => transport.get<Player[]>('/v1/dev/roster'),
    ownerOf: ownerRefOf, // the seed's hash — the brain stamps the same owner
    friends: () => [...loadFriends()],
    setFriends: (ids: string[]) => saveFriends(ids),
    presence: (ids: string[]) => serve.getPresence(ids),
    setPresence: async (id: string, serverId: string | null) => {
      await transport.post('/v1/dev/presence', { id, serverId });
      window.dispatchEvent(new Event('vicem:presence'));
    },
    presenceTick: async (times = 1) => {
      const r = await transport.post<{ changed: number }>('/v1/dev/presence/drift', { times });
      if (r.changed > 0) window.dispatchEvent(new Event('vicem:presence'));
      return r.changed;
    },
    requestFriend,
    removeFriend,
    achievements: {
      launcher: LAUNCHER_ACHIEVEMENTS,
      rules: Object.fromEntries((['sessions', 'review', 'bumps', 'events', 'servers', 'friends'] as const).map((k) => [k, isEarned])) as Record<AchievementRule['kind'], (rule: AchievementRule, me: Me, counts: Record<string, number>, scope?: RuleScope) => boolean>,
      lookup: (id: string) => allAchievements(seenServers()).get(id),
      earned: () => deriveEarned(readMe(), loadSessionCounts(), seenServers()), // the polled records, like the UI
    },
    setHandle: (h: string) => saveProfile({ handle: cleanHandle(h) || getProfile().handle }),
    setAvatar: (i: number) => saveProfile({ avatar: ((Math.round(i) % PLAYER_PALETTES.length) + PLAYER_PALETTES.length) % PLAYER_PALETTES.length }),
    setRoles: (roles: ('staff')[]) => saveProfile({ roles }),
    join: (serverId: string) => recordJoin(serverId),
    bump: (serverId: string) => castBump(serverId),
    reset: () => {
      for (const k of ['vicem.played', 'vicem.sessionCounts', 'vicem.comments', 'vicem.votes', 'vicem.helpful', 'vicem.bumps', 'vicem.rsvps']) storage.remove(k);
      clearAttended(); // its own snapshot, so its own clear
      clearPosts();
      sync();
    },
    sync,
  };
  if (import.meta.env.DEV) {
    // merge — instrument.ts already put dump() here. `wire`/`raw`/`kind`: the
    // transport itself, so a check's own calls reach the service the way the UI's
    // do — HTTP in the browser loop, IPC in the window
    const w = window as unknown as { __vicem?: Record<string, unknown> };
    w.__vicem = {
      ...(w.__vicem ?? {}),
      surge,
      bumps,
      events,
      players,
      achievements: players.achievements,
      runtime: serve.runtime,
      // the partner hand-off (data/partner.ts, data/connect.ts): the live record, a
      // connect, a leave and the box's reading — for the checks
      partner: { now: partner.partnerNow, connect: partner.connectPartner, leave: partner.leavePartner, refresh: partner.refreshPartner, read: connectBox.readTarget },
      // the creator program (data/creatorProgram.ts, data/creatorBackend.ts): the
      // rules, the backend, the view-as and the seam's own reads — for the checks
      creator: {
        rules: creatorProgram,
        backend: creatorBackend,
        isStaff: () => isStaff(loadCreator().view),
        waiting: () => creatorWaiting(loadCreator(), isStaff(loadCreator().view)),
        setView: setCreatorView,
        setBanned: (banned: boolean) => saveCreator({ ...loadCreator(), banned }),
        // a fresh document with the queue's seed, in one write
        reset: () => seedCreatorApplications(emptyDoc()),
        sync: () => {
          reloadCreator();
          syncCreated();
        },
        list: () => dataSource.listServers(),
        player: (id: string) => dataSource.getPlayer(id),
        unmeasured: isUnmeasured,
      },
      serveUrl: SERVE_URL,
      wire: transport,
      raw: transport.raw,
      kind: serve.kind,
      // the personal stores' cache — `get / put / remove` typed, and the
      // localStorage shape (`getItem / setItem / removeItem`, text in and out)
      // for the checks' snapshots and assertions
      store: { get: storage.read, put: storage.write, remove: storage.remove, ...storage.shim, hydrated: storage.isHydrated, settled: storage.settled },
      // XP + badges (data/progression.ts): the pure math for a check's own
      // inputs, and a fresh derivation over the stores right now — the real
      // sessions' minutes read from the runtime's status
      // the profile feed: your posts (data/posts.ts)
      posts: { write: writePost, remove: deletePost, list: loadPosts, clear: clearPosts },
      progression: {
        XP: progression.XP,
        XP_PER_MINUTE: progression.XP_PER_MINUTE,
        SERVER_FLOORS: progression.SERVER_FLOORS,
        xpForLevel: progression.xpForLevel,
        levelFor: progression.levelFor,
        nextFloor: progression.nextFloor,
        serverLevel: progression.serverLevel,
        serverNext: progression.serverNext,
        serverFraction: progression.serverFraction,
        factsOf: progression.factsOf,
        serverXp: progression.serverXp,
        accountXp: progression.accountXp,
        deriveBadges: progression.deriveBadges,
        deriveProgression: progression.deriveProgression,
        levelOfRecord: progression.levelOfRecord,
        read: async (): Promise<progression.Progression> => {
          const status = await serve.runtime.status();
          const realMinutes = status.sessions.filter((x) => !x.fake).reduce((a, x) => a + (x.elapsedMs ?? 0), 0) / 60_000;
          return progression.deriveProgression(progression.factsOf(readMe(), loadSessionCounts(), loadBumps(), Object.keys(loadRsvps()), loadAttended(), realMinutes), seenServers());
        },
      },
    };
  }
  return {
    ...serve,
    listServers: async () => {
      const own = await serve.listServers(); // it hands the cache the service's own list
      const all = withCreated(own);
      // the cache is every reader's list — the footer's count, the badge case:
      // the fetch just replaced it, so the created servers go back in
      if (all.length > own.length) mergeServers(all.slice(own.length));
      return all;
    },
    openQuery: async (q) => {
      const t = await serve.openQuery(q);
      openQueries.set(t.queryId, q);
      return { queryId: t.queryId, batch: withCreatedBatch(t.batch, q, true) };
    },
    pollQuery: async (queryId, cursor) => withCreatedBatch(await serve.pollQuery(queryId, cursor), openQueries.get(queryId), false),
    closeQuery: async (queryId) => {
      openQueries.delete(queryId);
      await serve.closeQuery(queryId);
    },
    getPlayer: async (id) => {
      const p = await serve.getPlayer(id);
      return p ? withOwnership(p) : p;
    },
    surge,
    bumps,
    events,
    players,
    creatorBackend,
  };
}

/** After the stores hydrated (main.tsx): the mock's starter friends, stamped
 *  once like the profile's first run — three roster players who attend events
 *  on the strip, so the who's-going list has a Friends section from the first
 *  load — then every snapshot re-reads what the file now holds. */
export function seedStores(): void {
  if (storage.read('vicem.friends') === null) saveFriends([...SEED_FRIENDS]);
  seedCreatorApplications();
  dataSource.players.sync();
}

export const dataSource = createDataSource();
