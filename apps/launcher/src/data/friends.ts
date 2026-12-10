// Your friends — the social graph's local store. Ids only: a friend's record
// resolves through the same seam as every other player reference
// (dataSource.getPlayer), never from here. A friend is MUTUAL — ask, and the
// other side accepts; today the mock says yes at once, Tier 2's backend turns
// the ask into a POST and keeps this store as its cache (the wire will carry
// `incoming` too). Components read the store reactively (useFriends).

import { useEffect, useState } from 'react';
import { track } from './instrument';
import * as storage from './storage';

const KEY = 'vicem.friends';
const EVENT = 'vicem:friends';

function read(): string[] {
  const v = storage.read<unknown>(KEY);
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
}

/** A fresh read — the seam's handle and the checks. */
export function loadFriends(): Set<string> {
  return new Set(read());
}

/** Write the whole list and tell every listener. */
export function saveFriends(ids: string[]): void {
  storage.write(KEY, [...new Set(ids)]);
  window.dispatchEvent(new Event(EVENT));
}

/** Ask. The mock's other side says yes at once — the id joins the list; the
 *  caller names it in a toast. false when already a friend. */
export function requestFriend(id: string): boolean {
  const ids = read();
  if (ids.includes(id)) return false;
  saveFriends([...ids, id]);
  track('friends.add');
  return true;
}

/** Remove. false when not a friend; the caller names it. */
export function removeFriend(id: string): boolean {
  const ids = read();
  if (!ids.includes(id)) return false;
  saveFriends(ids.filter((x) => x !== id));
  track('friends.remove');
  return true;
}

/** You, reactive: an add or remove anywhere re-renders every list that sorts
 *  friends first (who's going, the pile, the rail block, the profile). */
export function useFriends(): Set<string> {
  const [ids, setIds] = useState(read);
  useEffect(() => {
    const sync = () => setIds(read());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return new Set(ids);
}

/** Re-read behind the store's back — a check that put keys back ends consistent. */
export function reloadFriends(): void {
  window.dispatchEvent(new Event(EVENT));
}
