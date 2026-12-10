// Profile posts — a line you put on your own page, newest first, like a
// small personal feed. YOUR posts are a store (`vicem.posts`); everyone
// else's come on their record from the brain (the roster's are seeded —
// data/mockPlayers.ts — and stamped relative to the brain's start). Plain
// text, 280 characters at most, no replies, no reactions — the little thing
// it is; v2's account stores it.

import { useSyncExternalStore } from 'react';
import type { Post } from '../types/player';
import { ME, usePlayer } from './players';
import * as storage from './storage';

export { type Post };

export const POST_MAX = 280;
const K = 'vicem.posts';

const listeners = new Set<() => void>();
let mine: Post[] = loadMine();

function loadMine(): Post[] {
  return storage.read<Post[]>(K) ?? [];
}

function save(next: Post[]): void {
  mine = next;
  storage.write(K, next);
  for (const l of listeners) l();
}

/** A post as stored: control characters gone, trimmed, ≤ POST_MAX. */
export function cleanPost(raw: string): string {
  // control characters gone (a newline stays — the feed keeps line breaks), trimmed, <= POST_MAX
  const text = [...raw].filter((ch) => ch === '\n' || ch.charCodeAt(0) >= 32).join('').replace(/\n{3,}/g, '\n\n').trim();
  return text.slice(0, POST_MAX);
}

/** Post now; the empty and the over-long (after cleaning) are refused with
 *  null. Newest first. */
export function writePost(raw: string, now: number = Date.now()): Post | null {
  const text = cleanPost(raw);
  if (!text) return null;
  const post: Post = { id: `p-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`, text, at: new Date(now).toISOString() };
  save([post, ...mine]);
  return post;
}

export function deletePost(id: string): boolean {
  if (!mine.some((p) => p.id === id)) return false;
  save(mine.filter((p) => p.id !== id));
  return true;
}

/** Dev/check: wipe your posts (the reset's way). */
export function clearPosts(): void {
  save([]);
}

export function loadPosts(): Post[] {
  return mine;
}

function useMine(): Post[] {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => mine,
  );
}

/** The feed a profile shows: yours from the store, theirs from the record —
 *  newest first either way. */
export function usePosts(playerId: string): Post[] {
  const own = useMine();
  const other = usePlayer(playerId);
  if (playerId === ME) return own;
  return other.posts ?? [];
}

/** "2h ago" / "3d ago" — the feed's clock. */
export function relTime(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86_400);
  if (d < 30) return `${d}d ago`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
