import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dataSource } from '../data/dataSource';
import { placeShowcase, rotateStaffPicks, heatOf, surgeOf, SURGE_CHIP_MIN, type Tier } from '../data/showcase';
import { withSmoothUpdate } from '../data/smooth';
import type { GameServer, NewsItem } from '../types/server';
import type { Page, ServerSort, ServerTab } from '../types/nav';
import { Icon } from '../components/Icon';
import { ServerAvatar, paletteFor } from '../components/ServerAvatar';
import { StoreCard } from '../components/StoreCard';
import { JoinConfirm } from '../components/JoinConfirm';
import { FeatureCarousel, type CarouselSlide } from '../components/FeatureCarousel';
import { useDwellHover } from '../components/HoverCard';
import { useStickyFit } from '../hooks/useStickyFit';
import { Leaderboard } from '../components/Leaderboard';
import { BumpRail } from '../components/Bumps';
import { EventStrip } from '../components/EventStrip';
import { GameStrip } from '../components/GameStrip';
import { PartnerStrip } from '../components/PartnerStrip';
import type { SettingsSection } from './Settings';
import { GoingRail } from '../components/GoingRail';
import { FriendsRail } from '../components/FriendsRail';
import { openServerMenu } from '../components/ServerMenu';
import { useFavorites } from '../hooks/useFavorites';
import { useEventReminders } from '../hooks/useEventReminders';
import { eventEnd, upcoming, useNow, useRsvps } from '../data/events';
import { usePlayedMap } from '../data/sessions';
import { ageDays } from '../data/time';
import { useJoin } from '../hooks/useJoin';
import { track } from '../data/instrument';

interface HomeProps {
  onNavigate: (page: Page, tab?: ServerTab, sort?: ServerSort) => void;
  onOpenServer: (id: string) => void;
  onOpenNews: (id: string) => void;
  /** The game strip's Settings control, landed on a section. */
  onOpenSettings: (section: SettingsSection) => void;
}

/**
 * Staff-pick candidate pool — curation as the staff's free promo
 * (labelled as curated, never paid).
 *
 * The staff DELIBERATELY does not pick the server that already tops every
 * board: downtown-vice leads players, hours and rating, and Popular plus
 * the global Top-communities podium hand it more traction than any pick
 * could. Picks exist to give deserving servers a moment they wouldn't get
 * otherwise. rotateStaffPicks() steps 3 slots through this pool each ISO
 * week (8 candidates → 8-week cycle): the shelf changes every Monday and
 * every candidate gets its turn. The staff-picks tier owns its winners
 * outright — they never double into the carousel.
 */
const STAFF_PICK_POOL: { id: string; pick: string }[] = [
  { id: 'keys-racing', pick: 'staff pick' },
  { id: 'vice-nights', pick: 'staff pick' },
  { id: 'grassrivers', pick: 'staff pick' },
  { id: 'kelly-cnr', pick: 'staff pick' },
  { id: 'ocean-drive', pick: 'staff pick' },
  { id: 'vice-shores', pick: 'staff pick' },
  { id: 'grand-palm', pick: 'staff pick' },
  { id: 'hamlet-trucking', pick: 'staff pick' },
];

/** Carousel one-liners (Steam capsule copy). */
const REASONS: Record<string, string> = {
  'downtown-vice': 'Legendary hardcore RP — applications open monthly. The city does not forgive.',
  'keys-racing': 'League racing with real stewards — the new season starts this week.',
  grassrivers: 'PvE survival in the wetlands — hurricane season is here.',
  'leonida-life': 'The biggest life server in Leonida. Careers, property, a living legal system.',
};

function Section({
  title,
  sub,
  row,
  action,
  children,
}: {
  title: string;
  sub: string;
  row: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="vm-section">
      <div className="vm-section-head">
        <h2 className="vm-section-title">{title}</h2>
        <span className="vm-section-sub">{sub}</span>
        {action}
      </div>
      {children}
      {/* row name kept for instrumentation discoverability */}
      <span data-row={row} hidden />
    </section>
  );
}

/** Compact list row (sidebar stacks) — static thumb, live count, rating. */
function MiniRow({ s, onClick }: { s: GameServer; onClick: () => void }) {
  const [a, b] = paletteFor(s.id);
  const dwell = useDwellHover();
  return (
    <>
      {dwell.node}
      <button
        type="button"
        className="vm-mini"
        data-flip={`pop-${s.id}`}
        onClick={() => {
          dwell.leave();
          onClick();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          dwell.leave(); // the peek and the menu must never stack
          openServerMenu(s, e.clientX, e.clientY);
        }}
        onMouseEnter={dwell.enter(s)}
        onMouseMove={dwell.move(s)}
        onMouseLeave={dwell.leave}
      >
        <span className="vm-mini-thumb" style={{ background: `linear-gradient(115deg, ${a}, ${b})` }}>
          {s.showcase?.images[0] && <img src={s.showcase.images[0]} alt="" decoding="async" />}
        </span>
        <span className="vm-mini-body">
          <span className="vm-mini-name">{s.name}</span>
          <span className="vm-mini-sub">
            <i className="vm-dot-live" />
            {s.players} online
          </span>
        </span>
        {/* a live influx — same trend language as the rising rows */}
        {surgeOf(s) >= SURGE_CHIP_MIN && (
          <span className="vm-mini-trend up" title={`gained ${surgeOf(s)} players just now`}>
            ▲{surgeOf(s)}
          </span>
        )}
        {s.rating && (
          <span className={`vm-microlabel vm-microlabel-${s.rating.label} vm-mini-rating`}>
            {s.rating.label}
          </span>
        )}
      </button>
    </>
  );
}

/** Compact "Nov 23" for the rail. */
function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Short relative stamp for the jump-back-in chips ("12m ago", "3h ago"). */
function relTime(iso: string): string {
  const mins = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'yesterday' : `${days}d ago`;
}

/** Rising list row (New & trending) — age + live trend delta. */
function RisingRow({ s, onClick }: { s: GameServer; onClick: () => void }) {
  const [a, b] = paletteFor(s.id);
  const h = s.playerHistory;
  const delta = h.length >= 2 ? h[h.length - 1] - h[h.length - 2] : 0;
  // rounded, 1 at the least (data/time.ts) — everything listed today is a day old
  const age = s.createdAt ? ageDays(s.createdAt) : 0;
  const dwell = useDwellHover();
  return (
    <>
      {dwell.node}
      <button
        type="button"
        className="vm-mini"
        data-flip={`fresh-${s.id}`}
        onClick={() => {
          dwell.leave();
          onClick();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          dwell.leave(); // the peek and the menu must never stack
          openServerMenu(s, e.clientX, e.clientY);
        }}
        onMouseEnter={dwell.enter(s)}
        onMouseMove={dwell.move(s)}
        onMouseLeave={dwell.leave}
      >
        <span className="vm-mini-thumb" style={{ background: `linear-gradient(115deg, ${a}, ${b})` }}>
          {s.showcase?.images[0] && <img src={s.showcase.images[0]} alt="" decoding="async" />}
        </span>
        <span className="vm-mini-body">
          <span className="vm-mini-name">{s.name}</span>
          <span className="vm-mini-sub">{age ? `${age} day${age === 1 ? '' : 's'} old` : 'established'}</span>
        </span>
        <span className={`vm-mini-trend${delta >= 0 ? ' up' : ' down'}`}>
          {delta >= 0 ? '+' : '−'}
          {Math.abs(delta)}
        </span>
      </button>
    </>
  );
}

export default function Home({ onNavigate, onOpenServer, onOpenNews, onOpenSettings }: HomeProps) {
  const railRef = useRef<HTMLElement>(null);
  useStickyFit(railRef); // the rail's box ends where the visible area does
  const [servers, setServers] = useState<GameServer[] | null>(null);
  // null = not yet loaded, [] = loaded-but-empty (a real feed with zero
  // items must NOT show skeletons forever)
  const [news, setNews] = useState<NewsItem[] | null>(null);
  // id → when you last joined it. The SHARED session store, not local
  // state: joins made on ANY page flow into Continue/Recent live, and the
  // snapshot is already fresh when this page remounts after navigation
  const playedMap = usePlayedMap();
  // jump-back-in chips ask before joining — a mis-click on a busy strip
  // must not fling you into a server
  const [confirmJoin, setConfirmJoin] = useState<GameServer | null>(null);
  // events: the one clock every surface reads, your RSVPs, and "yours" =
  // played or starred — the strip's personal ordering
  const now = useNow(30_000);
  const { rsvps, isGoing, setGoing, markReminded, pruneEnded } = useRsvps();
  const { favorites } = useFavorites();
  const mineIds = useMemo(() => new Set([...Object.keys(playedMap), ...favorites]), [playedMap, favorites]);
  const eventEntries = useMemo(() => upcoming(servers ?? [], now), [servers, now]);
  useEventReminders(eventEntries, now, rsvps, markReminded);
  // RSVPs for events that have ended are dropped, lazily, on the tick
  useEffect(() => {
    const ended = (servers ?? []).flatMap((s) => (s.events ?? []).filter((e) => eventEnd(e) <= now).map((e) => e.id));
    if (ended.length) pruneEnded(ended);
  }, [now, servers, pruneEnded]);

  useEffect(() => {
    let alive = true;
    dataSource.listServers().then((s) => alive && withSmoothUpdate(() => setServers(s))).catch(() => setServers([]));
    dataSource.getNews().then((n) => alive && setNews(n)).catch(() => setNews([]));
    return () => {
      alive = false;
    };
  }, []);

  // the storefront is live: re-pull on a slow cadence so surges and player
  // counts actually move the shelves while you watch — "popular RIGHT NOW"
  // is a claim about this moment, not the moment you opened the page. The
  // update runs as a view transition: tier moves glide instead of snap.
  useEffect(() => {
    let alive = true;
    const t = setInterval(() => {
      dataSource.listServers().then((s) => alive && withSmoothUpdate(() => setServers(s))).catch(() => {});
    }, 10000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  // All showcase CATEGORIES flow through ONE placement (data/showcase.ts):
  // highest eligible tier wins, cascade only when displaced or full, and no
  // server lands in two categories. Two surfaces are exempt on purpose —
  // Top communities (the global ranking: a true #1 belongs on its podium
  // however else it's placed) and Recently updated (a strict update feed:
  // newest first, whoever it is).
  const sections = useMemo(() => {
    const list = servers ?? [];
    // a real session (vicem.played) outranks the mock's seeded dates —
    // Continue and Recent must reflect servers you actually joined
    const lastAt = (s: GameServer) => playedMap[s.id] ?? s.lastPlayed ?? '';
    // this week's editorial picks (rotateStaffPicks: same picks all week,
    // rotates Monday; never the #1-everything server — see the pool)
    const picks = rotateStaffPicks(STAFF_PICK_POOL, 3, new Date());
    const pickIndex = new Map(picks.map((id, i) => [id, i]));
    // the Continue capsule: your most recent session, full stop — including
    // staff picks. The shelf stays fixed (the staff decided it); the
    // carousel is the personal surface, so the overlap is accepted there
    const continueServer = [...list]
      .filter((s) => lastAt(s))
      .sort((a, b) => (lastAt(a) < lastAt(b) ? 1 : -1))[0];
    const continueId = continueServer?.id ?? null;

    const tiers: Tier[] = [
      {
        key: 'staff-picks',
        capacity: picks.length,
        // the shelf is FIXED by the staff: this week's three picks, always —
        // joining one doesn't swap it out or vacate it. The joined pick
        // additionally becomes the carousel's Continue server (the one
        // accepted overlap: editorial decision + your session, both true)
        eligible: (s) => pickIndex.has(s.id),
        rank: (a, b) => pickIndex.get(a.id)! - pickIndex.get(b.id)!,
      },
      {
        key: 'featured',
        capacity: 5,
        // "Hot right now" — heat, not just occupancy (see data/showcase.ts).
        // The Continue server does NOT compete here: it already owns the
        // carousel's overlay slot, and one placement means one placement —
        // letting it also rank here is exactly what swallowed its Continue
        // slide whenever a top-heat server was joined from the Servers page
        eligible: (s) => s.id !== continueId,
        rank: (a, b) => heatOf(b) - heatOf(a),
      },
      { key: 'popular', capacity: 5, eligible: () => true, rank: (a, b) => heatOf(b) - heatOf(a) },
      {
        // createdAt is the fairness-queue signal: newest listings first.
        key: 'fresh',
        capacity: 5,
        eligible: (s) => !!s.createdAt,
        rank: (a, b) => (a.createdAt! < b.createdAt! ? 1 : -1),
      },
      {
        // small communities, big love: quality-rated but under the radar
        key: 'gems',
        capacity: 4,
        eligible: (s) =>
          !!s.rating &&
          (s.rating.label === 'excellent' || s.rating.label === 'legendary') &&
          s.hoursPlayed30d < 15000,
        rank: (a, b) => b.rating!.recent.pctPositive - a.rating!.recent.pctPositive,
      },
      {
        // lowest tier, deliberately last: leftovers land here as the
        // "recently added" feed at the bottom of the page
        key: 'recent',
        capacity: 4,
        eligible: (s) => !!lastAt(s),
        rank: (a, b) => (lastAt(a) < lastAt(b) ? 1 : -1),
      },
    ];
    const t = placeShowcase(list, tiers).tiers;
    return {
      continueId,
      staffPicks: t['staff-picks'],
      featured: t['featured'],
      popular: t['popular'],
      fresh: t['fresh'],
      gems: t['gems'],
      recent: t['recent'],
      // NOT tiers — strict feeds, same exemption as Top communities:
      // `updated` is the latest updates whoever they are; your own session
      // history lives in the jump-back-in strip (see jumpBack below).
      updated: [...list].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 5),
    };
  }, [servers, playedMap]);

  /** Big front-page capsule — the Continue slide OVERLAY + the featured
   *  tier. Continue is your most recent session (even a staff pick — the
   *  shelf stays fixed, this is the personal surface); it prepends itself
   *  so a tier placement can never swallow it. */
  const carouselSlides: CarouselSlide[] = useMemo(() => {
    const slides: CarouselSlide[] = [];
    const cont = (servers ?? []).find((s) => s.id === sections.continueId);
    // no suppression needed: the featured tier excludes the continue
    // server, so the overlay can never duplicate a "Hot right now" slide —
    // and it renders whenever a session exists, from whichever page the
    // join was made
    if (cont) {
      slides.push({ server: cont, label: 'Continue', reason: REASONS[cont.id] });
    }
    for (const s of sections.featured) {
      slides.push({ server: s, label: 'Hot right now', reason: REASONS[s.id] });
    }
    return slides;
  }, [servers, sections.featured, sections.continueId]);

  // card-vs-compact rules for the split sections: a sparse stack wastes its
  // column on thin rows, so few leftovers promote to full-bleed cards.
  // fresh: 1-2 leftovers become cards, 3+ stay compact rising rows;
  // popular: a lone leftover joins the two big cards as a third, 2+ stay rows.
  const freshStack = sections.fresh.slice(1);
  const popStack = sections.popular.slice(2);

  /** Jump back in — your literal join history: the last 4 servers you
   *  actually joined (vicem.played), newest first, no placement filtering.
   *  It's a personal feed like Continue, so overlapping a shelf is fine —
   *  filtering it against placements would hide the freshest joins (the
   *  exact bug this strip existed to fix). Mock-seeded lastPlayed dates
   *  don't count: a session feed built from fake history would be a lie. */
  const jumpBack = useMemo(() => {
    const byId = new Map((servers ?? []).map((s) => [s.id, s]));
    return Object.entries(playedMap)
      .sort((a, b) => (a[1] < b[1] ? 1 : -1))
      .map(([id]) => byId.get(id))
      .filter((s): s is GameServer => !!s)
      .slice(0, 4);
  }, [servers, playedMap]);

  const open = (row: string, id: string) => {
    track(`home.row.${row}.open`);
    onOpenServer(id);
  };

  // THE join path (hooks/useJoin): guard, session record, feedback. Every
  // join button on this page funnels through it — cards, carousel, jump
  // chips — and Servers runs the SAME gate, so joins act identically
  // everywhere and none of these surfaces can drift apart again
  const join = useJoin('home');

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="vm-page vm-page-wide">
      <header className="vm-page-head">
        <h1>Home</h1>
        <span className="vm-page-sub">{today}</span>
      </header>

      <div className="vm-home-cols">
        <div className="vm-home-main">
          <GameStrip onOpenSettings={onOpenSettings} />
          <PartnerStrip />

          {servers === null ? (
            <div className="vm-skel" style={{ height: 300, marginBottom: 22 }} />
          ) : (
            <>
              {carouselSlides.length > 0 && (
                <FeatureCarousel slides={carouselSlides} onOpen={(id) => open('carousel', id)} onJoin={join} />
              )}

              {/* Jump back in — your own sessions, one slim strip, right where
                  the eye lands after the carousel. Max 4, real joins only. */}
              {jumpBack.length > 0 && (
                <div className="vm-jumpbar">
                  <span className="vm-jumpbar-label">Jump back in</span>
                  {jumpBack.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="vm-jumpchip"
                      data-flip={`recent-${s.id}`}
                      onClick={() => {
                        track('home.jump.ask');
                        setConfirmJoin(s);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openServerMenu(s, e.clientX, e.clientY);
                      }}
                      title={`${s.name} — last joined ${relTime(playedMap[s.id])}`}
                    >
                      <ServerAvatar id={s.id} name={s.name} size={26} />
                      <span className="vm-jumpchip-name">{s.name}</span>
                      <span className="vm-jumpchip-when">{relTime(playedMap[s.id])}</span>
                      <span className="vm-srv-card-join">
                        <Icon name="chevronRight" size={12} />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {servers === null ? (
            <>
              <div className="vm-skel" />
              <div className="vm-skel" />
              <div className="vm-skel" />
            </>
          ) : (
            <>
              {sections.staffPicks.length > 0 && (
                /* titled FEATURED — "featured by the staff"; the cards carry
                   the staff-pick ribbon, and the old title repeated it */
                <Section title="Featured" sub="editorial picks — curated, not paid" row="featured">
                  <div className="vm-store-grid lg">
                    {sections.staffPicks.map((s) => (
                      <StoreCard
                        key={s.id}
                        server={s}
                        variant="lg"
                        pick={STAFF_PICK_POOL.find((f) => f.id === s.id)?.pick}
                        vt={`pick-${s.id}`}
                        onJoin={join}
                        onClick={() => open('featured', s.id)}
                      />
                    ))}
                  </div>
                </Section>
              )}

              {sections.popular.length > 0 && (
                <Section
                  title="Popular right now"
                  sub="by players online"
                  row="popular"
                  action={
                    <button type="button" className="vm-link vm-section-all" onClick={() => onNavigate('servers')}>
                      browse all servers
                    </button>
                  }
                >
                  {popStack.length <= 1 ? (
                    // a lone leftover reads best as a third full card, not a
                    // row rattling in an empty stack
                    <div className="vm-store-grid lg">
                      {sections.popular.map((s) => (
                        <StoreCard
                          key={s.id}
                          server={s}
                          variant="lg"
                          vt={`pop-${s.id}`}
                          onJoin={join}
                          onClick={() => open('popular', s.id)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="vm-split">
                      {sections.popular.slice(0, 2).map((s) => (
                        <StoreCard
                          key={s.id}
                          server={s}
                          variant="lg"
                          vt={`pop-${s.id}`}
                          onJoin={join}
                          onClick={() => open('popular', s.id)}
                        />
                      ))}
                      <div className="vm-split-stack vm-split-stack-pop">
                        {popStack.map((s) => (
                          <MiniRow key={s.id} s={s} onClick={() => open('popular', s.id)} />
                        ))}
                      </div>
                    </div>
                  )}
                </Section>
              )}

              {/* the ONE intentional overlap: this is the global ranking, not
                  a showcase category — a true #1 belongs on its podium however
                  else the placement placed it */}
              {(servers?.length ?? 0) > 0 && (
                <Section title="Top communities" sub="the podium is earned — switch the metric" row="top">
                  <Leaderboard servers={servers} onOpen={(id) => open('top', id)} />
                </Section>
              )}

              {/* events — the time axis: live first, then your servers', then
                  soonest. Renders nothing when nothing is upcoming. */}
              {servers !== null && (
                <EventStrip
                  servers={servers}
                  now={now}
                  mine={mineIds}
                  isGoing={isGoing}
                  // through the FLIP: the rail's "You're going" block rises
                  // in and the rail glides under it instead of jumping
                  onToggle={(e) => withSmoothUpdate(() => setGoing(e.id, !isGoing(e.id), 'home'))}
                  onJoin={(s) => {
                    track('home.events.join');
                    setConfirmJoin(s);
                  }}
                  onOpen={(id) => open('events', id)}
                />
              )}

              {sections.fresh.length > 0 && (
                <Section title="New & trending" sub="newest communities finding their crowd" row="fresh">
                  <div className="vm-split">
                    <div className="vm-split-hero">
                      <StoreCard
                        server={sections.fresh[0]}
                        variant="lg"
                        vt={`fresh-${sections.fresh[0].id}`}
                        onJoin={join}
                        onClick={() => open('fresh', sections.fresh[0].id)}
                      />
                    </div>
                    <div className="vm-split-stack">
                      {freshStack.length <= 2
                        ? // sparse stack — full-bleed cards instead of thin rows
                          freshStack.map((s) => (
                            <StoreCard
                              key={s.id}
                              server={s}
                              vt={`fresh-${s.id}`}
                              onJoin={join}
                              onClick={() => open('fresh', s.id)}
                            />
                          ))
                        : freshStack.map((s) => <RisingRow key={s.id} s={s} onClick={() => open('fresh', s.id)} />)}
                    </div>
                  </div>
                </Section>
              )}

              {sections.gems.length > 0 && (
                <Section title="Hidden gems" sub="small communities, big love" row="gems">
                  <div className="vm-squares">
                    {sections.gems.map((s) => (
                      <StoreCard
                        key={s.id}
                        server={s}
                        square
                        vt={`gem-${s.id}`}
                        onJoin={join}
                        onClick={() => open('gems', s.id)}
                      />
                    ))}
                  </div>
                </Section>
              )}

              {/* the masterlist's newest faces — a SIMULATED feed until the
                  real backend exists. Deliberately NOT "Recent": your own
                  sessions live in the jump-back-in strip up top. */}
              {sections.recent.length > 0 && (
                <Section title="Recently added" sub="latest servers on the masterlist" row="recently-added">
                  <div className="vm-cards">
                    {sections.recent.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className="vm-srv-card"
                        data-flip={`recent-${s.id}`}
                        onClick={() => open('recently-added', s.id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          openServerMenu(s, e.clientX, e.clientY);
                        }}
                      >
                        <ServerAvatar id={s.id} name={s.name} size={40} />
                        <div className="vm-srv-card-body">
                          <div className="vm-srv-card-name">{s.name}</div>
                          <div className="vm-srv-card-meta">
                            {s.players} online · {s.gamemode}
                          </div>
                        </div>
                        <span className="vm-srv-card-join">
                          <Icon name="chevronRight" size={13} />
                        </span>
                      </button>
                    ))}
                  </div>
                </Section>
              )}
            </>
          )}
        </div>

        {/* Right rail — News and recently-updated, the two sections a long
            page would bury at its end, kept beside the feed instead. Sticky,
            so both stay in view for the whole scroll. */}
        <aside className="vm-home-rail" ref={railRef}>
          {/* Friends online leads the rail — live presence is the most "now"
              thing it knows; You're going follows when you have RSVPs and is
              gone when you don't (a new user still sees Latest news first).
              The blocks carry data-flip so the whole rail glides when one
              appears or leaves, headers included */}
          <FriendsRail
            onJoin={(s) => {
              track('friends.join');
              setConfirmJoin(s);
            }}
            onOpen={(id) => open('friends', id)}
          />
          {servers !== null && (
            <GoingRail
              entries={eventEntries}
              now={now}
              isGoing={isGoing}
              onToggle={(e) => withSmoothUpdate(() => setGoing(e.id, !isGoing(e.id), 'home'))}
              onJoin={(s) => {
                track('home.events.join');
                setConfirmJoin(s);
              }}
              onOpen={(id) => open('events', id)}
            />
          )}

          <div data-flip="rail-news">
            <div className="vm-section-head">
              <h2 className="vm-section-title">Latest news</h2>
              <button
                type="button"
                className="vm-link vm-section-all"
                onClick={() => {
                  track('home.rail.news.all');
                  onNavigate('news');
                }}
              >
                view all
              </button>
            </div>
            {servers === null || news === null ? (
              <>
                <div className="vm-skel" style={{ height: 58, marginBottom: 6 }} />
                <div className="vm-skel" style={{ height: 58, marginBottom: 6 }} />
                <div className="vm-skel" style={{ height: 58 }} />
              </>
            ) : (
              news.slice(0, 3).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className="vm-rail-news"
                  onClick={() => {
                    track('home.rail.news.open');
                    onOpenNews(n.id);
                  }}
                >
                  <span className="vm-rail-news-top">
                    <span className={`vm-microlabel vm-microlabel-${n.tag}`}>{n.tag}</span>
                    <time>{fmtDate(n.date)}</time>
                  </span>
                  <span className="vm-rail-news-title">{n.title}</span>
                  {n.deck && <span className="vm-rail-news-deck">{n.deck}</span>}
                </button>
              ))
            )}
          </div>

          {/* Community bumps — the crowd's vouches, a feed ranked by 24h.
              Hidden until something has a live bump; "see all" lands on the
              Servers page sorted by bumps. */}
          {servers === null ? (
            <div className="vm-skel" style={{ height: 150 }} />
          ) : (
            <BumpRail
              servers={servers}
              onOpen={(id) => open('bumps', id)}
              onSeeAll={() => onNavigate('servers', 'discover', 'bumps')}
              flip="rail-bumps"
            />
          )}

          <div data-flip="rail-updated">
            <div className="vm-section-head">
              <h2 className="vm-section-title">Recently updated</h2>
            </div>
            {servers === null ? (
              <div className="vm-skel" style={{ height: 150 }} />
            ) : (
              <div className="vm-rail-list">
                {sections.updated.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="vm-srv-card"
                    data-flip={`upd-${s.id}`}
                    onClick={() => {
                      track('home.rail.updated.open');
                      onOpenServer(s.id);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openServerMenu(s, e.clientX, e.clientY);
                    }}
                  >
                    <ServerAvatar id={s.id} name={s.name} size={36} />
                    <div className="vm-srv-card-body">
                      <div className="vm-srv-card-name">{s.name}</div>
                      <div className="vm-srv-card-meta">
                        <span className="vm-version-chip">v{s.version}</span> ·{' '}
                        {s.updatedAt.slice(5, 10).replace('-', '/')}
                      </div>
                    </div>
                    <span className="vm-srv-card-join">
                      <Icon name="chevronRight" size={13} />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {confirmJoin && (
        <JoinConfirm
          server={confirmJoin}
          onCancel={() => {
            track('home.jump.cancel');
            setConfirmJoin(null);
          }}
          onConfirm={() => {
            track('home.jump.confirm');
            const s = confirmJoin;
            setConfirmJoin(null);
            if (s) join(s);
          }}
        />
      )}
    </div>
  );
}
