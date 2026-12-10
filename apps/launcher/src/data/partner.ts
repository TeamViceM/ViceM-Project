// The partner session, polled like the runtime's: once a second while a hand-off
// is live (waiting, connecting, in session), every ten after. `vicem:partner`
// fires on every poll; the connect box, its dialog and Home's strip read the same
// copy. A refusal's words stay until the next action — the runtime store's rule.
//
// The cadence is decided again after EVERY read, not only when a timer is set: a
// read that comes from outside the timer (the box's own connect refreshes before
// it returns) can turn an idle store live, and that session must not sit out the
// idle interval — ten seconds — before its next beat.

import { useSyncExternalStore } from 'react';
import type { PartnerSession } from '../types/partner';
import { partnerLive } from '../types/partner';
import { getProfile } from './profile';
import { transport } from './transport';

const LIVE_POLL_MS = 1000;
const IDLE_POLL_MS = 10_000;

let current: PartnerSession | null = null;
let refusal: string | null = null;
let inflight: Promise<void> | null = null;
let timer: number | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
  window.dispatchEvent(new Event('vicem:partner'));
}
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The record as it stands — for the check handle. */
export const partnerNow = (): PartnerSession | null => current;

export function refreshPartner(): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      current = await transport.get<PartnerSession | null>('/v1/partner/session');
    } catch {
      /* the read itself failed: the last copy stands (the runtime's own words cover a service that is down) */
    } finally {
      inflight = null;
    }
    emit();
    // the beat still pending was set for the record as it WAS: drop it, set one for the record as it stands
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    schedule();
  })();
  return inflight;
}

function schedule() {
  if (timer !== null || listeners.size === 0) return;
  const ms = partnerLive(current) ? LIVE_POLL_MS : IDLE_POLL_MS;
  timer = window.setTimeout(async () => {
    timer = null;
    await refreshPartner(); // sets the next beat itself, for the record it then holds
  }, ms);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) void refreshPartner();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  };
}

/** Run a handle call; a refusal lands in the store's `error` and STAYS until the next action. */
export async function partnerAct<T>(f: () => Promise<T>): Promise<T | undefined> {
  refusal = null;
  let out: T | undefined;
  try {
    out = await f();
  } catch (e) {
    refusal = messageOf(e);
  }
  emit();
  await refreshPartner();
  return out;
}

/** The player connects: the hand-off is written; the record comes back. */
export const connectPartner = (target: { code: string; server: string }): Promise<PartnerSession | undefined> =>
  partnerAct(() => transport.post<PartnerSession>('/v1/partner/join', { ...target, name: getProfile().handle }));

/** Leave, or dismiss what ended. */
export const leavePartner = (): Promise<PartnerSession | null | undefined> =>
  partnerAct(() => transport.post<PartnerSession | null>('/v1/partner/leave', {}));

export function usePartner(): { session: PartnerSession | null; error: string | null; act: typeof partnerAct } {
  const session = useSyncExternalStore(subscribe, () => current, () => current);
  const error = useSyncExternalStore(subscribe, () => refusal, () => refusal);
  return { session, error, act: partnerAct };
}
