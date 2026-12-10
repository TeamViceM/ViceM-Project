// The seam's transport — how the UI's calls reach the service. Two carriers for
// the SAME routes: HTTP to the dev server (the browser loop; the Vite plugin
// starts it, VICEM_NO_SERVE=1 skips it) and Tauri's IPC (the window: the whole
// service is in-process behind one command that drives the same router —
// crates/vicem-host). A refusal is the route's own words on both, so a block or
// a refusal reaches the UI verbatim instead of as a status code.

import { invoke, isTauri } from '@tauri-apps/api/core';

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface Transport {
  readonly kind: 'http' | 'tauri';
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  /** The personal stores' two verbs (config layering): one key written, one removed. */
  put<T>(path: string, body: unknown): Promise<T>;
  delete<T>(path: string): Promise<T>;
  /** The pair as it came — what the check handle reads (a status AND the body). */
  raw(method: Method, path: string, body?: unknown): Promise<{ status: number; json: unknown }>;
}

export const SERVE_URL: string = (import.meta.env.VITE_VICEM_SERVE as string | undefined) ?? 'http://127.0.0.1:8901';

/** The service's own words for a refused call (`{ "error": … }`). */
function refusal(status: number, body: unknown, path: string): Error {
  const why = body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string' ? (body as { error: string }).error : '';
  return new Error(why || `${path} → ${status} — is the masterlist service running with --dev?`);
}

type Answer = { status: number; json: unknown };

/** A 2xx answer is the JSON; anything else is the route's own words. */
function ok<T>(r: Answer, path: string): T {
  if (r.status >= 400) throw refusal(r.status, r.json, path);
  return r.json as T;
}

// ---- the browser loop: HTTP to the dev server

async function httpRaw(method: Method, path: string, body?: unknown): Promise<Answer> {
  const init = method === 'GET' ? undefined : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) };
  const r = await fetch(`${SERVE_URL}${path}`, init);
  return { status: r.status, json: await r.json().catch(() => null) };
}

export const httpTransport: Transport = {
  kind: 'http',
  raw: httpRaw,
  get: async <T>(path: string) => ok<T>(await httpRaw('GET', path), path),
  post: async <T>(path: string, body: unknown) => ok<T>(await httpRaw('POST', path, body), path),
  put: async <T>(path: string, body: unknown) => ok<T>(await httpRaw('PUT', path, body), path),
  delete: async <T>(path: string) => ok<T>(await httpRaw('DELETE', path), path),
};

// ---- the window: Tauri's IPC, one command through the router in-process

async function tauriRaw(method: Method, path: string, body?: unknown): Promise<Answer> {
  const r = await invoke<{ status: number; body: unknown }>('vicem', { method, path, body: body ?? null });
  return { status: r.status, json: r.body };
}

export const tauriTransport: Transport = {
  kind: 'tauri',
  raw: tauriRaw,
  get: async <T>(path: string) => ok<T>(await tauriRaw('GET', path), path),
  post: async <T>(path: string, body: unknown) => ok<T>(await tauriRaw('POST', path, body), path),
  put: async <T>(path: string, body: unknown) => ok<T>(await tauriRaw('PUT', path, body), path),
  delete: async <T>(path: string) => ok<T>(await tauriRaw('DELETE', path), path),
};

/** The transport this app runs on: the window when Tauri is there, the dev server's HTTP otherwise. */
export const transport: Transport = isTauri() ? tauriTransport : httpTransport;

/** What the status bar names: the service and where it is. */
export const transportName: string = transport.kind === 'tauri' ? 'in-process' : SERVE_URL.replace('http://', '');
