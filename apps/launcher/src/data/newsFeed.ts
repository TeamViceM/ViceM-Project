// News — the two feeds the News page reads. The staff posts come from the wire;
// the creators' posts sit on the records of the servers you FOLLOW (the ★ —
// favorites are the subscription) or have JOINED — never every server. Three
// small stores: the muted servers, the joined switch, the posts you have
// opened. The feeds themselves derive on every read; nothing else is stored.

import { useEffect, useMemo, useState } from 'react';
import type { GameServer, NewsItem, PostTag } from '../types/server';
import { dataSource } from './dataSource';
import * as storage from './storage';
import { useFavorites } from '../hooks/useFavorites';
import { usePlayedMap } from './sessions';
import { useServers } from './serverCache';

export type FeedTag = NewsItem['tag'] | PostTag;

/** A tag in plain words — the list's microlabels and the filter chips. */
export const TAG_WORDS: Record<FeedTag, string> = { announce: 'Announcement', devpost: 'Dev post', patch: 'Patch', event: 'Event', news: 'News' };

/** One post, from either source — what the list, the article, the read set
 *  and the community layer share. */
export interface FeedPost {
  /** the staff post's id; `s:<serverId>:<postId>` for a creator post */
  key: string;
  tag: FeedTag;
  title: string;
  deck?: string;
  body: string[];
  /** a date for a staff post, an instant for a creator post — both sort and print */
  at: string;
  author?: string;
  /** a creator post's server */
  server?: GameServer;
}

export const creatorKey = (serverId: string, id: string) => `s:${serverId}:${id}`;

const newest = <T extends { at: string }>(list: T[]): T[] => [...list].sort((a, b) => (a.at < b.at ? 1 : -1));

export function staffPosts(news: NewsItem[]): FeedPost[] {
  return newest(
    news.map((n) => ({ key: n.id, tag: n.tag as FeedTag, title: n.title, deck: n.deck, body: n.long ?? [n.body], at: n.date, author: n.author })),
  );
}

export function creatorPosts(servers: GameServer[], sources: Set<string>): FeedPost[] {
  return newest(
    servers
      .filter((s) => sources.has(s.id))
      .flatMap((s) => (s.posts ?? []).map((p) => ({ key: creatorKey(s.id, p.id), tag: p.tag as FeedTag, title: p.title, deck: p.deck, body: p.body, at: p.at, server: s }))),
  );
}

const K_MUTED = 'vicem.newsMuted';
const K_JOINED = 'vicem.newsJoined';
const K_READ = 'vicem.newsRead';
/** the event the community stores already use — a check's raw write re-reads after it */
const EVT = 'vicem:community';

const ids = (key: string): string[] => {
  const v = storage.read<unknown>(key);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
};

/** Where the creators' posts may come from: the servers you follow (★), the
 *  servers you have joined (while the switch is on), the ones you muted. */
export function useNewsSources() {
  const { favorites, isFavorite } = useFavorites();
  const played = usePlayedMap();
  const servers = useServers();
  const [includeJoined, setJoinedOn] = useState(() => storage.read<boolean>(K_JOINED) ?? true);
  const [muted, setMuted] = useState<Set<string>>(() => new Set(ids(K_MUTED)));
  useEffect(() => {
    const sync = () => {
      setJoinedOn(storage.read<boolean>(K_JOINED) ?? true);
      setMuted(new Set(ids(K_MUTED)));
    };
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, []);
  const byId = useMemo(() => new Map(servers.map((s) => [s.id, s] as const)), [servers]);
  const following = useMemo(() => [...favorites].filter((id) => byId.has(id)).map((id) => byId.get(id)!), [favorites, byId]);
  const joined = useMemo(() => Object.keys(played).filter((id) => byId.has(id) && !isFavorite(id)).map((id) => byId.get(id)!), [played, byId, isFavorite]);
  const sources = useMemo(() => new Set([...following, ...(includeJoined ? joined : [])].map((s) => s.id)), [following, joined, includeJoined]);
  return {
    following,
    joined,
    includeJoined,
    muted,
    sources,
    setIncludeJoined(on: boolean) {
      storage.write(K_JOINED, on);
      setJoinedOn(on);
    },
    toggleMute(id: string) {
      setMuted((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        storage.write(K_MUTED, [...next]);
        return next;
      });
    },
  };
}

/** The posts you have opened. THE BASELINE: the first time the feeds are
 *  both READY, everything present is read — only what lands after is new.
 *  Until the baseline exists nothing is new (the feeds fill a render apart:
 *  a baseline taken at the first keys would miss whichever came second). */
export function useNewsRead(keys: string[], ready: boolean) {
  const joined = keys.join('\n');
  const [read, setRead] = useState<Set<string>>(() => new Set(ids(K_READ)));
  const [based, setBased] = useState(() => storage.read(K_READ) !== null);
  useEffect(() => {
    const sync = () => setRead(new Set(ids(K_READ)));
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, []);
  useEffect(() => {
    if (!ready || keys.length === 0 || storage.read(K_READ) !== null) return;
    storage.write(K_READ, keys);
    setRead(new Set(keys));
    setBased(true);
  }, [ready, joined]);
  // always from what the store holds — never a render-time copy of the set
  const markRead = (key: string) => {
    const next = new Set(ids(K_READ));
    if (next.has(key)) return;
    next.add(key);
    // keys whose post is gone go as they pass
    storage.write(K_READ, [...next].filter((k) => k === key || keys.includes(k)));
    setRead(next);
    setBased(true);
  };
  return { read, based, markRead };
}

/** Both feeds, the sources, what's new — one hook for the page. */
export function useNewsFeed() {
  const [news, setNews] = useState<NewsItem[] | null>(null);
  useEffect(() => {
    let alive = true;
    dataSource.getNews().then((n) => alive && setNews(n)).catch(() => alive && setNews([]));
    return () => {
      alive = false;
    };
  }, []);
  const servers = useServers();
  const src = useNewsSources();
  const staff = useMemo(() => staffPosts(news ?? []), [news]);
  const live = useMemo(() => new Set([...src.sources].filter((id) => !src.muted.has(id))), [src.sources, src.muted]);
  const creators = useMemo(() => creatorPosts(servers, live), [servers, live]);
  const ready = news !== null && servers.length > 0;
  const { read, based, markRead } = useNewsRead(
    [...staff, ...creators].map((p) => p.key),
    ready,
  );
  const unread = (posts: FeedPost[]) => (based ? posts.filter((p) => !read.has(p.key)).length : 0);
  return { ...src, staff, creators, ready, unreadStaff: unread(staff), unreadCreators: unread(creators), isRead: (key: string) => !based || read.has(key), markRead };
}
