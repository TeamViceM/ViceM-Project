// The seam's calls, named once for whichever transport the app runs on
// (data/transport.ts): HTTP to the dev server in the browser loop, Tauri's IPC
// in the window. The Rust service (crates/vicem-host) is the brain; this file
// only names the routes — the same strings reach both transports.

import type { GameServer, NewsItem } from '../types/server';
import type { Player } from '../types/player';
import type { Presence } from '../types/presence';
import type { AgilityRecord, Install, Preflight, RuntimeStatus, SessionSummary, SessionView } from '../types/runtime';
import type { DataSource, QueryBatch, QueryTicket, ServerQuery } from './dataSource';
import { SERVE_URL, transport, type Transport } from './transport';
import { rememberServers } from './serverCache';

export { SERVE_URL };

let primed = false;

/** The runtime manager's calls — the compat layer as a first-class object
 *  (catalog, build from source, Agility SDK, preflight, profiles, the launch,
 *  the stop, the pre-warm). `launch` starts the real game and the two long jobs
 *  run for minutes: no check ever calls them (launch-fake is the checks'). */
export function runtimeHandle(t: Transport) {
  return {
    status: () => t.get<RuntimeStatus>('/v1/runtime'),
    setGameDir: (path: string) => t.post<{ ok: boolean }>('/v1/runtime/game-dir', { path }),
    install: (from: string) => t.post<Install>('/v1/runtime/install', { from }),
    /** A local nupkg, or the catalog's URL when `from` is null. */
    installAgility: (from: string | null) => t.post<AgilityRecord>('/v1/runtime/agility', { from }),
    preflight: () => t.post<Preflight>('/v1/runtime/preflight', {}),
    setProfile: (id: string) => t.post<{ ok: boolean }>('/v1/runtime/profile', { id }),
    launch: () => t.post<SessionView>('/v1/runtime/launch', {}),
    stop: () => t.post<SessionSummary>('/v1/runtime/stop', {}),
    /** The build from source: the pinned source, unpacked, built, installed — on its own thread; the status tells how it goes. */
    buildFromSource: () => t.post<{ ok: boolean }>('/v1/runtime/build', {}),
    stopBuild: () => t.post<{ ok: boolean }>('/v1/runtime/build/stop', {}),
    /** The pre-warm: the layer's `preload` over the game folder — minutes; the status carries its progress. */
    prewarm: () => t.post<{ ok: boolean }>('/v1/runtime/prewarm', {}),
    stopPrewarm: () => t.post<{ ok: boolean }>('/v1/runtime/prewarm/stop', {}),
  };
}
export type RuntimeHandle = ReturnType<typeof runtimeHandle>;

/** The seam's calls over a transport. `kind` is what the status bar names. */
export function serveDataSource(t: Transport): DataSource {
  return {
    kind: t.kind,
    runtime: runtimeHandle(t),
    async listServers(): Promise<GameServer[]> {
      // the first fetch keeps the mock's 450 ms feel: skeletons are part of the UX
      if (!primed) {
        await new Promise((r) => setTimeout(r, 450));
        primed = true;
      }
      const list = await t.get<GameServer[]>('/v1/servers');
      rememberServers(list); // what the app has seen — names for the cards
      window.dispatchEvent(new Event('vicem:servers')); // presence re-reads on the poll
      return list;
    },
    // the request-object lifecycle: open, read by cursor, close; one ping
    openQuery: (q: ServerQuery = {}) => t.post<QueryTicket>('/v1/servers/query', q),
    pollQuery: (queryId: number, cursor: number) => t.get<QueryBatch>(`/v1/servers/query/${queryId}?cursor=${cursor}`),
    closeQuery: async (queryId: number) => {
      await t.delete<{ ok: boolean }>(`/v1/servers/query/${queryId}`);
    },
    pingServer: async (id: string) => (await t.post<{ ping: number | null }>('/v1/servers/ping', { id })).ping,
    getNews: () => t.get<NewsItem[]>('/v1/news'),
    getPlayer: (id: string) => t.get<Player | null>(`/v1/players/${encodeURIComponent(id)}`),
    getPresence: (ids: string[]) => (ids.length ? t.post<Presence[]>('/v1/presence', { ids }) : Promise.resolve([])),
  };
}

/** The app's data source and runtime handle: the transport this app runs on. */
export const serve = serveDataSource(transport);
export const runtime = serve.runtime;
