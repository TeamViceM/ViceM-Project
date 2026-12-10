import { useCallback, useEffect, useState } from 'react';
import * as storage from '../data/storage';

const KEY = 'vicem.favorites';
/** Broadcast so every useFavorites instance (pages, the context menu) sees
 *  changes made by any other instance — they each hold their own state. */
const EVT = 'vicem:favorites';

function load(): Set<string> {
  const v = storage.read<unknown>(KEY);
  // a corrupt/legacy shape must not leak non-strings into the Set
  return new Set(Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : []);
}

/** Favorite server ids, persisted locally. */
export function useFavorites() {
  const [favorites, setFavorites] = useState<Set<string>>(load);

  useEffect(() => {
    const reload = () => setFavorites(load());
    window.addEventListener(EVT, reload);
    return () => window.removeEventListener(EVT, reload);
  }, []);

  const toggle = useCallback(
    (id: string) => {
      // compute + persist synchronously BEFORE broadcasting — React state
      // updaters run later, so other instances would reload pre-save otherwise
      const next = new Set(favorites);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      storage.write(KEY, [...next]);
      setFavorites(next);
      window.dispatchEvent(new Event(EVT));
    },
    [favorites],
  );

  const isFavorite = useCallback((id: string) => favorites.has(id), [favorites]);

  return { favorites, toggle, isFavorite };
}
