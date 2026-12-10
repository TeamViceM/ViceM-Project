// The game's status, polled: 1 s while a session runs (the telemetry is live) or
// one of the two long jobs does (a build's log tail, a pre-warm's progress), 10 s
// idle (the setup rarely changes). `vicem:runtime` fires on every poll; the Home
// strip and Settings → Game read the same copy. Actions go through the seam
// (`act`) and re-poll at once — every button in the UI is one of those.

import { useCallback, useSyncExternalStore } from 'react';
import type { RuntimeStatus, SessionView } from '../types/runtime';
import { dataSource } from './dataSource';

const RUNNING_POLL_MS = 1000;
const IDLE_POLL_MS = 10_000;

const live = (s: RuntimeStatus | null) => !!s && (s.session.phase === 'running' || !!s.buildProgress || !!s.prewarmProgress);

let current: RuntimeStatus | null = null;
let refusal: string | null = null; // the last action's refusal — the server's words, kept until the next action
let down: string | null = null; // the status read itself failed — the service is not answering
const errorOf = () => refusal ?? down;
let inflight: Promise<void> | null = null;
let timer: number | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
  window.dispatchEvent(new Event('vicem:runtime'));
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The story marker: the log says the load STARTED, never that the world came. */
export const storyWords = (view: SessionView) => (view.telemetry.storyLoad ? 'loading the story' : 'menus');

/** One read; concurrent callers share it. A failed read becomes the store's
 *  `error` (the service down shows as words, not as a blank strip); a good one
 *  clears that — and never touches an action's refusal. */
export function refreshRuntime(): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      current = await dataSource.runtime.status();
      down = null;
    } catch (e) {
      down = messageOf(e);
    } finally {
      inflight = null;
    }
    emit();
  })();
  return inflight;
}

/** The poll loop — only while something listens, at the phase's rhythm. */
function schedule() {
  if (timer !== null || listeners.size === 0) return;
  const ms = live(current) ? RUNNING_POLL_MS : IDLE_POLL_MS;
  timer = window.setTimeout(async () => {
    timer = null;
    await refreshRuntime();
    schedule();
  }, ms);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) void refreshRuntime().then(schedule);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  };
}

/** Run a handle call; a refusal lands in the store's `error` (shown verbatim)
 *  and STAYS — through the re-poll, until the next action — then the status
 *  re-reads at once. */
export async function runtimeAct<T>(f: () => Promise<T>): Promise<T | undefined> {
  refusal = null;
  let out: T | undefined;
  try {
    out = await f();
  } catch (e) {
    refusal = messageOf(e);
  }
  emit();
  await refreshRuntime();
  return out;
}

export function useRuntime(): { status: RuntimeStatus | null; error: string | null; refresh: () => Promise<void>; act: typeof runtimeAct } {
  const status = useSyncExternalStore(subscribe, () => current, () => current);
  const err = useSyncExternalStore(subscribe, errorOf, errorOf);
  const refresh = useCallback(() => refreshRuntime(), []);
  return { status, error: err, refresh, act: runtimeAct };
}
