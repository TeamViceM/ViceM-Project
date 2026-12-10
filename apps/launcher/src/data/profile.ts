// Your local record — handle, avatar palette, first-run date. The ONLY
// identity data that is stored; everything else about you is derived
// (data/players.ts). v2: the account behind the same shape.

import { useSyncExternalStore } from 'react';
import { track } from './instrument';
import * as storage from './storage';
import type { Role } from '../types/player';

export interface Profile {
  handle: string;
  avatar: number;
  /** First run — "member since" until the account has a real date. */
  createdAt: string;
  /** Roles the platform granted (absent = the owner's install: staff — this
   *  launcher is yours; v2's account takes the claim over, and an explicit
   *  empty list means the account said no). Never editable in the UI. */
  roles?: Role[];
}

/** Your roles as the surfaces read them. */
export function rolesOf(profile: Profile): Role[] {
  return profile.roles ?? ['staff'];
}

export const DEFAULT_HANDLE = 'Player';
export const HANDLE_MAX = 24;
const KEY = 'vicem.profile';
const EVT = 'vicem:profile';

/** A handle as stored: control characters gone, trimmed, ≤ HANDLE_MAX. */
export function cleanHandle(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, HANDLE_MAX);
}

function load(): Profile {
  const v = storage.read<Partial<Profile>>(KEY);
  if (v && typeof v.handle === 'string' && v.handle) {
    return { handle: cleanHandle(v.handle), avatar: Number(v.avatar) || 0, createdAt: v.createdAt ?? new Date().toISOString(), ...(Array.isArray(v.roles) ? { roles: v.roles } : {}) };
  }
  // first run: stamp it now so "member since" is the day you started
  const fresh = { handle: DEFAULT_HANDLE, avatar: 0, createdAt: new Date().toISOString() };
  storage.write(KEY, fresh);
  return fresh;
}

// lazy: the first read waits for the store's hydrate at boot — a read at
// import would find an empty cache and stamp a fresh record over the real one
let snapshot: Profile | null = null;
const current = (): Profile => (snapshot ??= load());
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export const getProfile = (): Profile => current();

/** Re-read the record from storage — for a reset that bypasses the writer. */
export function reloadProfile(): void {
  snapshot = load();
  window.dispatchEvent(new Event(EVT));
  for (const l of listeners) l();
}

export function useProfile(): Profile {
  return useSyncExternalStore(subscribe, getProfile);
}

/** The one writer. `source` names the surface for instrumentation. */
export function saveProfile(patch: Partial<Profile>, source?: string): void {
  snapshot = { ...current(), ...patch };
  storage.write(KEY, snapshot);
  window.dispatchEvent(new Event(EVT));
  for (const l of listeners) l();
  if (source) track(source);
}
