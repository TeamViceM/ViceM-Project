import { useEffect, useMemo, useRef, useState } from 'react';
import { dataSource, isUnmeasured, type QueryBatch, type ServerQuery } from '../data/dataSource';
import { withSmoothUpdate } from '../data/smooth';
import { mergeServers, seenServers, serverById } from '../data/serverCache';
import type { GameServer, Gamemode } from '../types/server';
import { RATING_TEXT, ratingTone } from '../types/server';
import type { JoinState } from '../types/join';
import { JOIN_STATE_LABEL } from '../types/join';
import type { ServerSort, ServerTab } from '../types/nav';
import { Icon } from '../components/Icon';
import { JoinGlyph } from '../components/JoinGlyph';
import { ServerAvatar, paletteFor } from '../components/ServerAvatar';
import { ShowcaseGallery } from '../components/ShowcaseGallery';
import { ServerEvents } from '../components/ServerEvents';
import { useNow, useRsvps } from '../data/events';
import { Lightbox } from '../components/Lightbox';
import { ActivityBand } from '../components/ActivityBand';
import { Highlights, RulesRows, HistoryBlock } from '../components/ServerAbout';
import { useFavorites } from '../hooks/useFavorites';
import { useToast } from '../components/Toast';
import { CommunityBlock, RatePrompt } from '../components/Community';
import { openServerMenu } from '../components/ServerMenu';
import { HoverCard, addPeekDismisser, peeksSuppressed } from '../components/HoverCard';
import { PlayerHandle } from '../components/PlayerCard';
import { regionInfo } from '../data/regions';
import { usePlayedMap, useSessionCounts } from '../data/sessions';
import { useStickyFit } from '../hooks/useStickyFit';
import { useSlideIn } from '../hooks/useSlideIn';
import { ServerAchievements } from '../components/ServerAchievements';
import { compareBumps } from '../data/bumps';
import { loadSettings } from '../data/settings';
import { useJoin } from '../hooks/useJoin';
import { BumpBlock, BumpMark } from '../components/Bumps';
import { useBumpActions } from '../hooks/useBumpActions';
import { track } from '../data/instrument';

const GAMEMODES: Gamemode[] = ['roleplay', 'freeroam', 'racing', 'deathmatch', 'milsim', 'creative'];
const LANGS = ['any', 'en', 'es', 'pt-br', 'fr', 'de', 'it', 'pl', 'ru'];
const TABS: ServerTab[] = ['discover', 'favorites', 'history'];

const RATING_RANK: Record<string, number> = {
  'legendary': 6,
  'excellent': 5,
  'good': 4,
  mixed: 3,
  'rough': 2,
  'toxic': 1,
  'notorious': 0,
};

type SortKey = ServerSort;

interface ServersProps {
  tab: ServerTab;
  onTabChange: (tab: ServerTab) => void;
  /** Sort lives in App: the Community-bumps rail's "see all" lands here
   *  sorted, and the choice survives navigation like the tab does. */
  sort: ServerSort;
  onSortChange: (s: ServerSort) => void;
  /** Server id to select on arrival (home storefront cards set this). */
  focusId?: string | null;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface JoinFlow {
  serverId: string;
  state: JoinState;
  pct: number;
}

export default function Servers({ tab, onTabChange, sort, onSortChange, focusId }: ServersProps) {
  const detailRef = useRef<HTMLDivElement>(null);
  useStickyFit(detailRef); // the pane's box ends where the visible area does
  const cardRef = useRef<HTMLElement>(null);
  // the list the app last saw seeds the page (serverCache.ts) — a page that
  // comes back shows its rows at once; null = nothing seen yet, the skeleton
  const [servers, setServers] = useState<GameServer[] | null>(() => (seenServers().length ? seenServers() : null));
  // the first pass is filling the list from nothing: rows land where the
  // sort puts them, every batch; the order freezes when the pass is done
  const [filling, setFilling] = useState(() => seenServers().length === 0);
  // the pass's scope — "7 of 20 servers" while it fills
  const [total, setTotal] = useState(0);
  const [updatedAt, setUpdatedAt] = useState(Date.now());
  const [query, setQuery] = useState('');
  const [facet, setFacet] = useState<Gamemode | null>(null);
  const [lang, setLang] = useState('any');
  const [hideFull, setHideFull] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  // the showcase viewer: which image is open (null = closed). Closes with the
  // selection — the set belongs to the selected server
  const [lightbox, setLightbox] = useState<number | null>(null);
  // id → when you last joined it; real sessions outrank mock seeded dates.
  // The SHARED session store — a join made on Home updates this list too
  const played = usePlayedMap();
  const sessionCounts = useSessionCounts();
  const [join, setJoin] = useState<JoinFlow | null>(null);
  const [feedError, setFeedError] = useState(false);
  const [hover, setHover] = useState<{ server: GameServer; x: number; y: number } | null>(null);
  const { isFavorite, toggle } = useFavorites();
  const toast = useToast();
  const joinToken = useRef(0);
  const hoverTimer = useRef<number>(0);
  const hoverPending = useRef<{ server: GameServer; x: number; y: number } | null>(null);

  /** Steam-style dwell peek: after 1.2s on a row, show the hover card.
   *  A setting — off suppresses the peek (right-click offers it manually);
   *  a manual surface already up (a player card, the menu) keeps it down —
   *  the two guards useDwellHover has. */
  const armHover = (s: GameServer, e: React.MouseEvent) => {
    if (!loadSettings().hoverCards || peeksSuppressed()) return;
    hoverPending.current = { server: s, x: e.clientX, y: e.clientY };
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => {
      // a manual surface may have opened mid-dwell (a card on the owner
      // handle inside this very row)
      if (hoverPending.current && !peeksSuppressed()) setHover({ ...hoverPending.current });
    }, 1200);
  };
  const moveHover = (s: GameServer, e: React.MouseEvent) => {
    // keep the pending coords fresh during the dwell window (same fix as
    // useDwellHover — spawn where the cursor IS, not where it entered)
    if (hoverPending.current && hoverPending.current.server.id === s.id) {
      hoverPending.current = { server: s, x: e.clientX, y: e.clientY };
    }
    if (hover && hover.server.id === s.id) setHover({ server: s, x: e.clientX, y: e.clientY });
  };
  const disarmHover = () => {
    window.clearTimeout(hoverTimer.current);
    hoverPending.current = null;
    setHover(null);
  };
  // a manual surface opening closes this page's peek too — registered once,
  // through a ref, because disarmHover is recreated every render
  const disarmRef = useRef(disarmHover);
  disarmRef.current = disarmHover;
  useEffect(() => addPeekDismisser(() => disarmRef.current()), []);

  // scrolling doesn't move the cursor → no mouseleave when rows slide out
  // from under it; any wheel/scroll closes the peek immediately
  useEffect(() => {
    window.addEventListener('wheel', disarmHover, { passive: true });
    window.addEventListener('scroll', disarmHover, { passive: true });
    return () => {
      window.removeEventListener('wheel', disarmHover);
      window.removeEventListener('scroll', disarmHover);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Every list this page shows comes out of a QUERY (the request-object
  // lifecycle): the populate on entry, then a re-probe of the known rows
  // every 4 s. Servers answer as they answer, so each batch lands on its
  // own — the FLIP pass turns every batch's snap into a glide — and the pass
  // is over at `done`. The re-probe reorders nothing by itself (the
  // frozen-order ref below keeps rank stable); counts drift and rows append.
  // The toolbar's Refresh is a whole-masterlist pass again — the list is
  // filling anew, so rows may land where the sort now puts them.
  const QUERY_POLL_MS = 150;
  const refreshRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    let alive = true;
    let open: number | null = null;
    let running = false;
    const merge = (b: QueryBatch) => {
      const next = mergeServers(b.servers);
      withSmoothUpdate(() => setServers(next));
    };
    const pass = async (q?: ServerQuery) => {
      if (running) return; // one query in flight
      running = true;
      try {
        const t = await dataSource.openQuery(q);
        if (!alive) {
          void dataSource.closeQuery(t.queryId).catch(() => undefined);
          return;
        }
        open = t.queryId;
        setTotal(t.batch.total);
        let b = t.batch;
        merge(b);
        while (alive && !b.done) {
          await sleep(QUERY_POLL_MS);
          b = await dataSource.pollQuery(t.queryId, b.cursor);
          merge(b);
        }
        open = null;
        void dataSource.closeQuery(t.queryId).catch(() => undefined);
        if (!alive) return;
        setFilling(false);
        withSmoothUpdate(() => {
          setFeedError(false);
          setUpdatedAt(Date.now()); // only a finished pass refreshes the stamp
        });
        window.dispatchEvent(new Event('vicem:servers')); // presence re-reads on a finished pass
      } catch {
        if (alive) {
          // a failed pass keeps the last data — wiping it read as "no matches"
          setFeedError(true);
          setServers((prev) => prev ?? []);
          setFilling(false);
        }
      } finally {
        running = false;
      }
    };
    void pass();
    refreshRef.current = () => {
      // a re-probe in flight finishes first (one query at a time) — the
      // click waits the few hundred ms rather than being dropped
      void (async () => {
        while (running) await sleep(50);
        setFilling(true);
        await pass();
      })();
    };
    const t = setInterval(() => {
      const ids = seenServers().map((s) => s.id);
      if (ids.length) void pass({ ids });
    }, 4000);
    return () => {
      alive = false;
      refreshRef.current = () => undefined;
      clearInterval(t);
      if (open !== null) void dataSource.closeQuery(open).catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // deep-link selection from home storefront cards. Applies ONCE per
  // focusId — `servers` is in the deps only to wait for the first load;
  // without the ref guard every 4s data tick would re-select focusId and
  // yank the user back off whatever row they clicked.
  const focusedRef = useRef<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const pendingScroll = useRef<string | null>(null);
  useEffect(() => {
    if (focusId && servers && focusedRef.current !== focusId) {
      focusedRef.current = focusId;
      // a deep link beats stale UI state: if the target is screened out by
      // leftover filters, or the current tab can't contain it, clear them —
      // otherwise selection opens an orphan detail pane over an empty list
      if (tab === 'favorites' && !isFavorite(focusId)) onTabChange('discover');
      else if (tab === 'history' && played[focusId] === undefined) onTabChange('discover');
      if (!rowRefs.current.has(focusId)) {
        setQuery('');
        setFacet(null);
        setHideFull(false);
        setLang('any');
      }
      setSelected(focusId);
      // scroll once the row actually renders (filter resets above may need
      // a commit first) — the retry effect below fires after every commit
      pendingScroll.current = focusId;
    }
  }, [focusId, servers]);
  // the content scroll position survives page switches, so a deep-linked row
  // can select while sitting off-screen (scrolled-down list → Home → click a
  // server near the top). Center it once its row exists.
  useEffect(() => {
    const target = pendingScroll.current;
    if (!target) return;
    const el = rowRefs.current.get(target);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      pendingScroll.current = null;
    }
  });
  // stale peeks: clear the hover card when the list changes under it
  useEffect(() => {
    disarmHover();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, query, facet, lang]);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  useEffect(() => setLightbox(null), [selected]);

  // filters whose controls live only on the discover tab (gamemode facets,
  // hide-full) must not haunt the other tabs invisibly
  useEffect(() => {
    setFacet(null);
    setHideFull(false);
  }, [tab]);

  /** Frozen row order for the current view. The 4s data tick drifts player
   *  counts ±2, which would reshuffle a players-sorted list under the
   *  cursor every poll — mis-clicks waiting to happen. Positions only
   *  re-sort when the view scope (tab/sort/query/filters) actually changes;
   *  servers that appear mid-session append at the end. */
  const orderRef = useRef<{ scope: string; ids: string[] }>({ scope: '', ids: [] });

  const filtered = useMemo(() => {
    let list = servers ?? [];
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.host.toLowerCase().includes(q) ||
          s.tags.some((t) => t.includes(q)),
      );
    }
    if (facet) list = list.filter((s) => s.gamemode === facet);
    if (lang !== 'any') list = list.filter((s) => s.language === lang);
    if (hideFull) list = list.filter((s) => s.players < s.maxPlayers);
    if (tab === 'favorites') list = list.filter((s) => isFavorite(s.id));
    let result: GameServer[];
    if (tab === 'history') {
      // real sessions (vicem.played) outrank the mock's seeded dates, so the
      // tab lists what you actually joined — newest first
      const last = (s: GameServer) => played[s.id] ?? s.lastPlayed ?? '';
      result = list.filter((s) => last(s)).sort((a, b) => (last(a) < last(b) ? 1 : -1));
    } else {
      const sorters: Record<SortKey, (a: GameServer, b: GameServer) => number> = {
        players: (a, b) => b.players - a.players,
        ping: (a, b) => (isUnmeasured(a.id) ? 99999 : a.ping) - (isUnmeasured(b.id) ? 99999 : b.ping),
        rating: (a, b) =>
          (b.rating ? RATING_RANK[b.rating.label] : -1) - (a.rating ? RATING_RANK[a.rating.label] : -1),
        // the user-chosen view — bumps never touch the default sort
        bumps: compareBumps,
        name: (a, b) => a.name.localeCompare(b.name),
      };
      result = [...list].sort(sorters[sort]);
    }
    // played-stamp in the scope: a fresh join is a real event, not data-tick
    // drift — the frozen order must re-sort for it (your newest session first)
    const playedStamp = Object.values(played).sort().pop() ?? '';
    const scope = `${tab}|${sort}|${query}|${facet}|${lang}|${hideFull}|${playedStamp}`;
    // while the first pass fills the list from nothing, every batch lands
    // where the sort puts it (Steam's list behaviour); the freeze is for
    // the passes after it
    if (!filling && orderRef.current.scope === scope) {
      const rank = new Map(orderRef.current.ids.map((id, i) => [id, i]));
      result = [...result].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
    }
    orderRef.current = { scope, ids: result.map((s) => s.id) };
    return result;
  }, [servers, query, facet, lang, hideFull, sort, tab, isFavorite, played, filling]);

  const selectedServer = (servers ?? []).find((s) => s.id === selected) ?? null;
  // the card's entrance nudge, per server, on the main thread — a CSS
  // animation composited the card for its 430ms and the banner's edges rode
  // fractions the whole way in
  useSlideIn(cardRef, selectedServer?.id ?? '');
  /** The server with a join in flight — independent of what's selected, so
   *  the card head's status keeps showing that join while you browse others. */
  const joiningServer = (servers ?? []).find((s) => s.id === join?.serverId) ?? null;

  // the card's ping is a measurement, not the list's: the selected server
  // is re-pinged as its card opens and the number written back, so the row
  // agrees until the next pass
  useEffect(() => {
    const id = selectedServer?.id;
    if (!id) return;
    let alive = true;
    dataSource
      .pingServer(id)
      .then((ping) => {
        const record = serverById(id);
        if (!alive || ping === null || !record) return;
        const next = mergeServers([{ ...record, ping }]);
        withSmoothUpdate(() => setServers(next));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedServer?.id]);

  /** Join rehearsal — walks the full JoinState chain so the flow (and its
   *  states) are real UI today; the backend slots into the same enum.
   *  The gate below is the SAME one Home uses (full guard + session
   *  record + toast) — this page's head status is just UI layered on top. */
  const joinAction = useJoin('servers');
  // events: the shared clock + RSVP store, for the card's Upcoming events row
  const now = useNow(30_000);
  const { isGoing, setGoing } = useRsvps();
  // THE bump path for this page — the detail block is the only bump surface
  // here (rows carry the mark, never a second button beside the star)
  const bumpActions = useBumpActions('servers.detail.bumps');
  const startJoin = async (s: GameServer) => {
    if (!joinAction(s)) return;
    const token = ++joinToken.current;
    const steps: [JoinState, number][] = [
      ['authenticating', 650],
      ['checkingAssets', 800],
      ['downloading', 2400],
      ['patching', 800],
      ['loading', 1100],
    ];
    for (const [state, ms] of steps) {
      setJoin({ serverId: s.id, state, pct: 0 });
      if (state === 'downloading') {
        const t0 = Date.now();
        for (;;) {
          const elapsed = Date.now() - t0;
          if (elapsed >= ms || joinToken.current !== token) break;
          await sleep(140);
          if (joinToken.current !== token) return;
          setJoin({ serverId: s.id, state, pct: Math.min(100, ((Date.now() - t0) / ms) * 100) });
        }
        if (joinToken.current !== token) return;
      } else {
        await sleep(ms);
        if (joinToken.current !== token) return;
      }
    }
    setJoin({ serverId: s.id, state: 'connected', pct: 100 });
    // the session was already recorded by the join gate at start — the
    // vote unlock, History and Home's Continue all flow from that one
    // record, wherever you navigated meanwhile
    toast(`Connected to ${s.name} — rehearsal complete (mock)`);
    await sleep(2600);
    if (joinToken.current !== token) return;
    setJoin(null);
  };

  const copyAddress = (s: GameServer) => {
    navigator.clipboard
      ?.writeText(`${s.host}:${s.port}`)
      .then(() => toast('Address copied'))
      .catch(() => undefined);
  };

  const secondsAgo = Math.max(0, Math.round((Date.now() - updatedAt) / 1000));
  // "updated 0s ago" reads like a glitch; minutes once past a minute
  const updatedLabel =
    secondsAgo < 5
      ? 'just now'
      : secondsAgo < 60
        ? `${secondsAgo}s ago`
        : `${Math.floor(secondsAgo / 60)}m ago`;

  return (
    <div className="vm-page vm-page-wide">
      <header className="vm-page-head">
        <h1>Servers</h1>
        <span className="vm-page-sub">
          {servers === null
            ? 'loading…'
            : filling
              ? `${servers.length} of ${total} servers…`
              : `${servers.length} servers · ${feedError ? 'offline — ' : ''}updated ${updatedLabel}`}
        </span>
      </header>

      <div className="vm-servers-toolbar">
        <div
          className="vm-tabs"
          role="tablist"
          onKeyDown={(e) => {
            // arrow-key tab travel — a tablist promises it (WAI-ARIA)
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            const i = TABS.indexOf(tab);
            const next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : (i - 1 + TABS.length) % TABS.length;
            withSmoothUpdate(() => onTabChange(TABS[next]));
          }}
        >
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              aria-controls="vm-server-list"
              className={`vm-tab${tab === t ? ' on' : ''}`}
              onClick={() => {
                track(`servers.tab.${t}`);
                withSmoothUpdate(() => onTabChange(t));
              }}
            >
              {/* icon parity: every tab carries one, mirroring the sidebar
                  (grid=servers, star=favorites, clock=history) */}
              {t === 'discover' && <Icon name="grid" size={13} />}
              {t === 'favorites' && <Icon name="star" size={13} />}
              {t === 'history' && <Icon name="clock" size={13} />}
              {t}
            </button>
          ))}
        </div>
        <label className="vm-search">
          <Icon name="search" size={14} />
          <input
            placeholder="Search servers, hosts, tags"
            value={query}
            onChange={(e) => {
              track('servers.search');
              setQuery(e.target.value);
            }}
          />
        </label>
        {/* history is a fixed recency order — a sort select that does
            nothing there is a lie, so it only renders where it applies */}
        {tab !== 'history' && (
          <select
            className="vm-select"
            value={sort}
            onChange={(e) => {
              track(`servers.sort.${e.target.value}`);
              withSmoothUpdate(() => onSortChange(e.target.value as SortKey));
            }}
          >
            <option value="players">Sort: players</option>
            <option value="rating">Sort: rating</option>
            <option value="bumps">Sort: bumps</option>
            <option value="ping">Sort: ping</option>
            <option value="name">Sort: name</option>
          </select>
        )}
        <select
          className="vm-select"
          value={lang}
          onChange={(e) => withSmoothUpdate(() => setLang(e.target.value))}
        >
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {l === 'any' ? 'Language: any' : l.toUpperCase()}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="vm-iconbtn"
          title="Refresh"
          onClick={() => {
            track('servers.refresh');
            refreshRef.current();
          }}
        >
          <Icon name="refresh" size={15} />
        </button>
      </div>

      {tab === 'discover' && (
        <div className="vm-facets">
          <button
            type="button"
            className={`vm-facet${facet === null ? ' on' : ''}`}
            onClick={() => withSmoothUpdate(() => setFacet(null))}
          >
            all
          </button>
          {GAMEMODES.map((g) => (
            <button
              key={g}
              type="button"
              className={`vm-facet${facet === g ? ' on' : ''}`}
              onClick={() => {
                track(`servers.facet.${g}`);
                withSmoothUpdate(() => setFacet(facet === g ? null : g));
              }}
            >
              {g}
            </button>
          ))}
          <button
            type="button"
            className={`vm-facet vm-facet-toggle${hideFull ? ' on' : ''}`}
            onClick={() => withSmoothUpdate(() => setHideFull((v) => !v))}
          >
            hide full
          </button>
        </div>
      )}

      <div className="vm-servers-body">
        <div className="vm-srv-list" id="vm-server-list">
          {servers === null &&
            Array.from({ length: 7 }, (_, i) => <div key={i} className="vm-skel" />)}

          {servers !== null && filtered.length === 0 && (
            <div className="vm-empty">
              <Icon name={tab === 'favorites' ? 'star' : 'search'} size={22} />
              <p>
                {tab === 'favorites'
                  ? 'No favorites yet — tap the star on any server.'
                  : tab === 'history'
                    ? 'No history yet — servers you join will show up here.'
                    : 'No servers match your filters.'}
              </p>
            </div>
          )}

          {filtered.map((s) => (
            <div
              key={s.id}
              ref={(el) => {
                if (el) rowRefs.current.set(s.id, el);
                else rowRefs.current.delete(s.id);
              }}
              role="button"
              tabIndex={0}
              aria-selected={selected === s.id}
              className={`vm-srv-row${selected === s.id ? ' sel' : ''}`}
              data-flip={`row-${s.id}`}
              onMouseEnter={(e) => armHover(s, e)}
              onMouseMove={(e) => moveHover(s, e)}
              onMouseLeave={disarmHover}
              onContextMenu={(e) => {
                e.preventDefault();
                disarmHover();
                openServerMenu(s, e.clientX, e.clientY);
              }}
              onClick={() => {
                track('servers.row.select');
                disarmHover();
                setSelected(s.id);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                // a nested control (the owner handle, the star, the join
                // strip) owns its keys — a preventDefault here would cancel
                // the click Enter is about to make on it
                if (e.target !== e.currentTarget) return;
                e.preventDefault(); // space scrolls otherwise
                track('servers.row.select');
                setSelected(s.id);
              }}
            >
              {/* quick-join strip — the whole zone from the seam to the
                  avatar is the button: sunset solid at the seam morphing
                  (pure gradient, no border) into the row's gray right where
                  the content begins. The row's padding-left transition
                  shoves that content aside as this unveils. */}
              <button
                type="button"
                className={`vm-row-join${selected === s.id ? ' on' : ''} vm-joinhost vm-joinhost-solid`}
                title={join ? 'A join is already in progress' : `Join ${s.name}`}
                disabled={join !== null}
                onClick={(e) => {
                  e.stopPropagation();
                  startJoin(s);
                }}
              >
                <JoinGlyph />
              </button>
              <ServerAvatar id={s.id} name={s.name} />
              <div className="vm-srv-info">
                <div className="vm-srv-name">
                  <span className="vm-srv-name-text">{s.name}</span>
                  {s.players >= s.maxPlayers && <span className="vm-full-badge">full</span>}
                  {s.rating ? (
                    <span className={`vm-srv-rating vm-microlabel vm-microlabel-${s.rating.label}`}>
                      {s.rating.label}
                    </span>
                  ) : (
                    /* unrated servers keep the badge slot — the column scans
                       vertically instead of ragging on name length */
                    <span className="vm-srv-rating vm-srv-rating-none">unrated</span>
                  )}
                  <BumpMark server={s} />
                </div>
                <div className="vm-srv-sub">
                  {/* the facts only — the owner lives in the detail head (and
                      the peek's text): a handle on every row was a mis-click
                      magnet on the way to the server itself. Only the parts a
                      server has: one with no region yet leaves no gap */}
                  {[s.host, s.region, s.gamemode, s.language.toUpperCase()].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div className={`vm-srv-players${s.players >= s.maxPlayers ? ' full' : ''}`}>
                {s.players}
                <span>/{s.maxPlayers}</span>
              </div>
              {isUnmeasured(s.id) ? (
                <div className="vm-srv-ping p-none">new</div>
              ) : (
                <div className={`vm-srv-ping p-${s.ping < 50 ? 'good' : s.ping < 100 ? 'mid' : 'bad'}`}>
                  <span className="vm-ping-dot" />
                  {s.ping} ms
                </div>
              )}
              <button
                type="button"
                className={`vm-star${isFavorite(s.id) ? ' on' : ''}`}
                title="Favorite"
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(s.id);
                }}
              >
                <Icon name="star" size={15} />
              </button>
            </div>
          ))}
        </div>

        <div className="vm-detail-col" ref={detailRef}>
            {selectedServer ? (
            <aside className="vm-detail" key={`detail-${selectedServer.id}`} ref={cardRef}>
            {/* the card: head, then about | community once it's wide enough
                (container query in ui.css) — the gallery leads the about column
                so rating, bumps and comments sit beside it from the first pixel,
                never below a fold */}
            <div className="vm-detail-head">
              <ServerAvatar id={selectedServer.id} name={selectedServer.name} size={48} />
              <div className="vm-detail-id">
                <div className="vm-detail-name">
                  <span className="vm-detail-name-text">{selectedServer.name}</span>
                  {/* the favorite star rides the title — the head's right end
                      belongs to the join */}
                  <button
                    type="button"
                    className={`vm-star vm-detail-star${isFavorite(selectedServer.id) ? ' on' : ''}`}
                    onClick={() => toggle(selectedServer.id)}
                    title="Favorite"
                  >
                    <Icon name="star" size={16} />
                  </button>
                </div>
                <button
                  type="button"
                  className="vm-detail-host"
                  onClick={() => copyAddress(selectedServer)}
                  title="Copy address"
                >
                  <Icon name="copy" size={12} />
                  <span className="vm-detail-host-addr">
                    {selectedServer.host}:{selectedServer.port}
                  </span>
                </button>
                {selectedServer.owner && (
                  <div className="vm-detail-owner">
                    by <PlayerHandle player={selectedServer.owner} source="owner" avatar={14} />
                  </div>
                )}
              </div>
              {/* the join owns the head's right end. Its status — the state
                  line over a progress bar while a join is under way, the rate
                  prompt once connected — sits LEFT of the button: the button
                  never moves, the status is what comes and goes. The state is
                  the PAGE's (join/joiningServer), so a head remount on
                  selection shows the same in-flight join while you browse */}
              <div className="vm-detail-joinwrap">
                {join && join.state !== 'connected' && joiningServer && (
                  <div className={`vm-join-state vm-join-dock-state${join.state === 'downloading' ? '' : ' indeterminate'}`}>
                    {joiningServer.id !== selectedServer.id && (
                      <span className="vm-join-host">{joiningServer.name}</span>
                    )}
                    <span className="vm-join-line">
                      <span className="vm-join-label">{JOIN_STATE_LABEL[join.state]}</span>
                      {/* only the download has a number — the other states
                          sweep instead of pretending */}
                      {join.state === 'downloading' && <b>{Math.round(join.pct)}%</b>}
                    </span>
                    <span className="vm-join-bar">
                      <i style={{ width: `${join.state === 'downloading' ? join.pct : 34}%` }} />
                    </span>
                  </div>
                )}
                {join?.state === 'connected' && joiningServer && (
                  <div className="vm-join-dock-rate">
                    <RatePrompt server={joiningServer} />
                  </div>
                )}
                <button
                  type="button"
                  className={`vm-btn vm-btn-primary vm-detail-join vm-joinhost vm-joinhost-solid${
                    join !== null ? ' vm-join-locked' : ''
                  }${join?.state === 'connected' ? ' vm-join-done' : ''}`}
                  disabled={join !== null}
                  title={join ? 'A join is already in progress' : `Join ${selectedServer.name}`}
                  onClick={() => startJoin(selectedServer)}
                >
                  {join?.state === 'connected' ? <Icon name="check" size={16} /> : <JoinGlyph />}
                  {join?.state === 'connected' ? 'Connected' : 'Join server'}
                </button>
              </div>
            </div>

            <div className="vm-detail-chips vm-detail-tags">
              <span className="vm-microlabel vm-microlabel-pink">{selectedServer.gamemode}</span>
              <span className="vm-chip">{selectedServer.language.toUpperCase()}</span>
              {selectedServer.tags.map((t) => (
                <span key={t} className="vm-chip">
                  {t}
                </span>
              ))}
            </div>

            <div className="vm-detail-body">
              <div className="vm-detail-about">
                <ShowcaseGallery
                  images={selectedServer.showcase?.images ?? []}
                  fallback={`linear-gradient(115deg, ${paletteFor(selectedServer.id).join(', ')})`}
                  // no region yet — the gallery wears no chip for it
                  label={
                    selectedServer.region
                      ? `${regionInfo(selectedServer.region)?.location ?? selectedServer.region} · ${regionInfo(selectedServer.region)?.operator ?? 'unknown relay'}`
                      : ''
                  }
                  onOpen={setLightbox}
                />
                <p className="vm-detail-desc vm-detail-lede">{selectedServer.description}</p>

                <Highlights items={selectedServer.highlights} />
                <ServerAchievements server={selectedServer} />
                <ServerEvents
                  server={selectedServer}
                  now={now}
                  isGoing={isGoing}
                  onToggle={(e) => setGoing(e.id, !isGoing(e.id), 'servers')}
                  onJoin={(s) => startJoin(s)}
                />

                <div>
                  <div className="vm-detail-label">Live activity · last 24h</div>
                  <ActivityBand data={selectedServer.playerHistory} />
                </div>

                <RulesRows server={selectedServer} />

                <div className="vm-detail-stats">
                  <div>
                    <b>{selectedServer.players}</b>
                    <span>/{selectedServer.maxPlayers} players</span>
                  </div>
                  <div>
                    <b>{isUnmeasured(selectedServer.id) ? '—' : selectedServer.ping}</b>
                    <span>ms ping</span>
                  </div>
                  <div>
                    <b>{isUnmeasured(selectedServer.id) ? '—' : selectedServer.downloadMb >= 1024 ? `${(selectedServer.downloadMb / 1024).toFixed(1)} GB` : `${selectedServer.downloadMb} MB`}</b>
                    <span>asset pack</span>
                  </div>
                </div>
                <div className="vm-detail-stats">
                  <div>
                    <b>{isUnmeasured(selectedServer.id) ? '—' : `${selectedServer.uptime30d.toFixed(1)}%`}</b>
                    <span>uptime 30d</span>
                  </div>
                  <div>
                    <b>{isUnmeasured(selectedServer.id) ? '—' : `${(selectedServer.hoursPlayed30d / 1000).toFixed(1)}k`}</b>
                    <span>hours played 30d</span>
                  </div>
                  <div>
                    <b>{selectedServer.createdAt ? selectedServer.createdAt.slice(0, 7) : 'est.'}</b>
                    <span>{selectedServer.createdAt ? 'on the list since' : 'established server'}</span>
                  </div>
                </div>

                <HistoryBlock
                  server={selectedServer}
                  lastPlayed={played[selectedServer.id] ?? selectedServer.lastPlayed}
                  sessions={sessionCounts[selectedServer.id] ?? 0}
                  onJoin={startJoin}
                />
              </div>

              <div className="vm-detail-side">
                {/* bumps LEAD the column: the live, player-driven number and
                    the one button a regular wants — first thing the eye lands
                    on. The rating (a slow 30-day aggregate) and the reviews
                    follow; comments take the rest of the column */}
                <BumpBlock server={selectedServer} actions={bumpActions} />

                {selectedServer.rating ? (
                  <div>
                    <div className="vm-detail-label">Rating · session votes</div>
                    <div className="vm-rating">
                      <div>
                        <b>{selectedServer.rating.recent.pctPositive}%</b>
                        <span>recent 30d · {selectedServer.rating.recent.count.toLocaleString()} votes</span>
                      </div>
                      <div>
                        <b>{selectedServer.rating.all.pctPositive}%</b>
                        <span>all-time · {selectedServer.rating.all.count.toLocaleString()} votes</span>
                      </div>
                      <div className="vm-rating-label">
                        <span className={`vm-microlabel vm-microlabel-${selectedServer.rating.label}`}>
                          {selectedServer.rating.label}
                        </span>
                        <span className={`vm-rating-steam vm-tone-${ratingTone(selectedServer.rating.label)}`}>
                          {RATING_TEXT[selectedServer.rating.label]}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="vm-detail-label">Rating · session votes</div>
                    <div className="vm-detail-desc">Not yet rated — labels need at least 50 session votes.</div>
                  </div>
                )}

                <CommunityBlock server={selectedServer} played={played[selectedServer.id] !== undefined} />
              </div>
            </div>
          </aside>
            ) : (
            <div className="vm-empty vm-detail-empty">
              <Icon name="grid" size={22} />
              <p>
                Select a server — its details, rating, community, and quick
                actions land here.
              </p>
            </div>
            )}
        </div>
      </div>

      {selectedServer && (
        <Lightbox
          images={selectedServer.showcase?.images ?? []}
          index={lightbox}
          onIndex={setLightbox}
          onClose={() => setLightbox(null)}
        />
      )}
      {hover && <HoverCard server={hover.server} x={hover.x} y={hover.y} />}
    </div>
  );
}
