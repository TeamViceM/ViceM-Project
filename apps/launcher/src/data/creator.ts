// The creator program's state — ONE document under one key: every application,
// the servers created here, who became a creator when, and the standing fact no
// other store owns. Written whole after every change; every reader re-renders on
// the event. The rules are creatorProgram's; the calls are creatorBackend's.

import { useEffect, useState } from 'react';
import type { CreatorApplication, CreatorServer, View } from '../types/creator';
import * as storage from './storage';

export const KEY = 'vicem.creator';
export const EVENT = 'vicem:creator';
export const ME = 'me';

export interface CreatorDoc {
  /** Application ids are `a` + this number. */
  seq: number;
  /** Everyone's, oldest first. */
  applications: CreatorApplication[];
  /** Created on this device, oldest first. */
  servers: CreatorServer[];
  /** Player id → when they became a creator (an approval or a grant). */
  creatorSince: Record<string, string>;
  /** Whether this account is banned — a backend's fact; the mock keeps it. */
  banned: boolean;
  /** The dev-only "view as". Null is yourself. Never set in a release build. */
  view: View | null;
  /** When the page last looked — the waiting dot's baseline. */
  seenAt: string;
  seeded: boolean;
}

export function emptyDoc(): CreatorDoc {
  return { seq: 0, applications: [], servers: [], creatorSince: {}, banned: false, view: null, seenAt: '', seeded: false };
}

/** A tolerant read: anything missing, or of the wrong shape, is its empty self. */
export function readCreator(): CreatorDoc {
  const v = storage.read<Partial<CreatorDoc>>(KEY);
  if (!v || typeof v !== 'object') return emptyDoc();
  return {
    ...emptyDoc(),
    ...v,
    seq: Number(v.seq) || 0,
    applications: Array.isArray(v.applications) ? v.applications : [],
    servers: Array.isArray(v.servers) ? v.servers : [],
    creatorSince: v.creatorSince && typeof v.creatorSince === 'object' ? v.creatorSince : {},
    view: v.view === 'plain' || v.view === 'eligible' ? v.view : null,
    seeded: v.seeded === true,
  };
}

/** A fresh read — the handle, the checks, the seam. */
export const loadCreator = (): CreatorDoc => readCreator();

/** Write the whole document and tell every listener. */
export function saveCreator(doc: CreatorDoc): CreatorDoc {
  storage.write(KEY, doc);
  window.dispatchEvent(new Event(EVENT));
  return doc;
}

/** The document, reactive: any change anywhere re-renders every reader. */
export function useCreator(): CreatorDoc {
  const [doc, setDoc] = useState(readCreator);
  useEffect(() => {
    const sync = () => setDoc(readCreator());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return doc;
}

/** Re-read behind the store's back — the seam's `sync`. */
export function reloadCreator(): void {
  window.dispatchEvent(new Event(EVENT));
}

/** The checks: an empty document again. */
export function clearCreator(): void {
  storage.remove(KEY);
  window.dispatchEvent(new Event(EVENT));
}

/** The dev-only "view as". A release build never calls it. */
export function setCreatorView(view: View | null): void {
  saveCreator({ ...readCreator(), view });
}

/** What the identity derivation needs, synchronously: whether this player is a
 *  creator, and which servers are theirs. */
export function creatorFactsOf(doc: CreatorDoc): { isCreator: boolean; owns: string[] } {
  return {
    isCreator: !!doc.creatorSince[ME],
    owns: doc.servers.filter((s) => s.owner.id === ME).map((s) => s.id),
  };
}

/** Whether something waits on the Create page: for this player, a decision on
 *  their application; for staff, a waiting application. `staff` is the caller's. */
export function creatorWaiting(doc: CreatorDoc, staff: boolean): boolean {
  const seen = doc.seenAt;
  const mine = [...doc.applications].reverse().find((a) => a.playerId === ME);
  if (mine && (mine.state === 'approved' || mine.state === 'declined') && (mine.decidedAt ?? '') > seen) return true;
  return staff && doc.applications.some((a) => a.state === 'inReview' && a.createdAt > seen);
}
