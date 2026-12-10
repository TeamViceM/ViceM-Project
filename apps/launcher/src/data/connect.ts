// What the connect box accepts, read by shape — the ONE place the rule lives, for
// the box and for its check:
//   play.example.com · host:30120        an address (the port defaults to 30120)
//   vicem://join/host[:port]             a join link
//   anything else that is a bare word    a session code  (a bare one-word host is a
//                                         code too — add the port to force an address)
import * as storage from './storage';

export const DEFAULT_PORT = 30120;
export const CODE_SERVER_KEY = 'vicem.codeServer';
export const RECENT_CODES_KEY = 'vicem.recentCodes';
export const RECENT_ADDRS_KEY = 'vicem.recentAddrs';

export type Target = { kind: 'address'; server: string } | { kind: 'code'; code: string } | { kind: 'invalid' };

const ADDR = /^(?:vicem:\/\/join\/)?([a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*)(?::(\d{1,5}))?$/i;

export function readTarget(text: string): Target {
  const t = text.trim();
  // a bare word is a code, whatever it would otherwise match as a host
  if (/^[A-Za-z0-9_-]+$/.test(t)) return t.length <= 64 ? { kind: 'code', code: t } : { kind: 'invalid' };
  const m = t.match(ADDR);
  if (m && Number(m[2] ?? DEFAULT_PORT) <= 65535) return { kind: 'address', server: `${m[1]}:${m[2] ?? DEFAULT_PORT}` };
  return { kind: 'invalid' };
}

export interface RecentCode {
  code: string;
  server: string;
}

export const loadCodeServer = (): string => storage.read<string>(CODE_SERVER_KEY) ?? '';
export const saveCodeServer = (server: string) => storage.write(CODE_SERVER_KEY, server);

function listOf<T>(key: string, ok: (v: unknown) => boolean): T[] {
  const v = storage.read<unknown>(key);
  return Array.isArray(v) ? (v.filter(ok) as T[]) : [];
}
export const loadRecentCodes = (): RecentCode[] =>
  listOf<RecentCode>(RECENT_CODES_KEY, (r): r is RecentCode => !!r && typeof r === 'object' && typeof (r as RecentCode).code === 'string' && typeof (r as RecentCode).server === 'string');
export const loadRecentAddrs = (): string[] => listOf<string>(RECENT_ADDRS_KEY, (r): r is string => typeof r === 'string');

/** Newest first, once, at most six — and saved. */
function remember<T>(key: string, list: T[], item: T, same: (a: T, b: T) => boolean): T[] {
  const next = [item, ...list.filter((x) => !same(x, item))].slice(0, 6);
  storage.write(key, next);
  return next;
}
export const rememberCode = (all: RecentCode[], code: string, server: string): RecentCode[] =>
  remember(RECENT_CODES_KEY, all, { code, server }, (a, b) => a.code === b.code && a.server === b.server);
export const rememberAddr = (all: string[], server: string): string[] => remember(RECENT_ADDRS_KEY, all, server, (a, b) => a === b);
