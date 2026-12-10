// The personal stores' storage (config layering): one file under the ViceM
// home — store.json, beside state.json — owned by the service; the window
// writes it in-process, the browser loop through the dev server, the SAME
// file. This adapter fills a cache ONCE at boot (hydrate, before React
// renders), answers every read from it synchronously (the stores keep their
// sync shape), and writes through at once: the cache immediately, the file
// right after — serial, retried until it lands. localStorage is read once,
// to import what is there, and never again (never cleared either).

import { transport } from './transport';

let cache: Record<string, unknown> = {};
let hydrated = false;
/** key → the value to write, or `undefined` to remove it. */
const pending = new Map<string, unknown>();
let busy = false;

export const isHydrated = (): boolean => hydrated;

/** The boot read, then the migration — before anything renders. */
export async function hydrate(): Promise<void> {
  cache = await transport.get<Record<string, unknown>>('/v1/store');
  await migrate();
  hydrated = true;
  window.dispatchEvent(new Event('vicem:store'));
}

/** Every `vicem.*` key THIS frontend's localStorage holds that the file lacks
 *  is copied in — at every boot, not once: each browser profile (your Chrome,
 *  the headless, the window's WebView) is its own localStorage, and the first
 *  one to boot must not shut the door on the others. A key the file already
 *  has is never overwritten from here. A value that does not parse is kept as
 *  the string it was (`vicem.onboarded` was the bare `'1'`). Nothing is sent
 *  when there is nothing to copy. */
async function migrate(): Promise<void> {
  const entries: Record<string, unknown> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith('vicem.') || key in cache) continue;
    const raw = localStorage.getItem(key) ?? '';
    try {
      entries[key] = JSON.parse(raw);
    } catch {
      entries[key] = raw;
    }
  }
  if (Object.keys(entries).length === 0) return;
  await transport.post('/v1/store', entries);
  Object.assign(cache, entries);
}

/** The cache, synchronously — `null` when the key is absent. A FRESH copy
 *  every call, the way a localStorage read was: the stores mutate what they
 *  read and write it back (`const next = read(); next[id] = …; write(next)`),
 *  and React's snapshot hooks need a new reference to see a write. */
export function read<T>(key: string): T | null {
  if (!(key in cache)) return null;
  const value = cache[key] as T;
  return value === null || value === undefined ? null : (structuredClone(value) as T);
}

/** The cache at once, the file right after — no debounce: a write followed by
 *  a reload or a closed window must still land (a 150 ms timer lost a probe's
 *  settings restore, and would lose a setting changed just before closing). */
export function write(key: string, value: unknown): void {
  cache[key] = value;
  pending.set(key, value);
  void flush();
}

export function remove(key: string): void {
  delete cache[key];
  pending.set(key, undefined);
  void flush();
}

/** The queue, in order, one pass at a time; what fails stays for the next pass. */
async function flush(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    for (const [key, value] of [...pending]) {
      const path = `/v1/store/${encodeURIComponent(key)}`;
      try {
        if (value === undefined) await transport.delete(path);
        else await transport.put(path, value);
        // only what this pass sent goes: an operation that landed on the same
        // key while this one was on its way stays queued for the next pass
        // (by key alone it left with this one — and never reached the file)
        if (pending.get(key) === value) pending.delete(key);
      } catch (e) {
        console.error(`[store] ${key} was not saved — it stays queued`, e);
      }
    }
  } finally {
    busy = false;
    if (pending.size) void flush();
  }
}

/** What is still on its way to the file — the checks wait on it after a write. */
export const settled = (): Promise<void> =>
  new Promise((resolve) => {
    const poll = () => (pending.size === 0 && !busy ? resolve() : window.setTimeout(poll, 20));
    poll();
  });

/** The localStorage shape over the same cache — the checks' snapshots, seeds
 *  and assertions keep their text-in, text-out logic. No `clear`: nothing
 *  should ever wipe the file from the page. */
export const shim = {
  getItem(key: string): string | null {
    return key in cache ? JSON.stringify(cache[key]) : null;
  },
  setItem(key: string, text: string): void {
    let value: unknown = text;
    try {
      value = JSON.parse(text);
    } catch {
      /* kept as the string */
    }
    write(key, value);
  },
  removeItem(key: string): void {
    remove(key);
  },
};
