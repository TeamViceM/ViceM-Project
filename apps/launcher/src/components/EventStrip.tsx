import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GameServer, ServerEvent } from '../types/server';
import { fmtWhen, goingCount, orderEntries, upcoming, type EventEntry } from '../data/events';
import { track } from '../data/instrument';
import { sweepScroll } from '../data/smooth';
import { useDwellHover } from './HoverCard';
import { GoingList } from './GoingList';
import { Icon } from './Icon';
import { paletteFor } from './ServerAvatar';
import { ShowcaseMedia } from './ShowcaseMedia';
import { openServerMenu } from './ServerMenu';

/**
 * The events strip — one row under Top communities, never rotating. A card
 * IS a cover card (StoreCard's grammar at strip size): full-bleed art, the
 * time chip and the tag in the ribbon corners, then title, server and the
 * action over the bottom scrim — the action bottom-left, the going count
 * bottom-right, in the same place on every card whatever the title's
 * length. Cards grow from 200px to fill the row (a row is never half
 * empty); past that the head's arrow pages it by whole cards — the native
 * scrollbar is hidden; one button at the right end, › until the end and the
 * same button flipped to ‹ there, a second at the left end only on a row
 * with more than two pages. Cards
 * carry `data-flip` so a card glides when an event goes live and jumps to
 * the front (the Home poll runs through withSmoothUpdate). Hover is the
 * cover-card grammar (ring, the whole-device-px lift, shadow, animated
 * media) plus the server dwell peek. The top corners are two glass chips
 * on the raw art — white for the time, the hue for the tag.
 */

/** One page of the strip = as many whole cards as the row shows: the fit's
 *  n (--ev-per-view) × (card + gap). Zero when there is no card yet. */
function pageSize(el: HTMLElement): number {
  const card = el.querySelector<HTMLElement>('.vm-ev-card');
  if (!card) return 0;
  const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
  return (parseFloat(getComputedStyle(card).width) + gap) * (Number(el.style.getPropertyValue('--ev-per-view')) || 1);
}

/** The time chip: LIVE NOW in pink with the pulse dot, else mono text. */
export function EventWhen({ event, now }: { event: ServerEvent; now: number }) {
  const w = fmtWhen(event, now);
  const live = w.state === 'live';
  return (
    <span
      className={`vm-ev-when${live ? ' live' : ''}`}
      title={live ? `ends in ${Math.floor(w.endsIn / 60)}h ${w.endsIn % 60}m` : new Date(event.startsAt).toLocaleString()}
    >
      {live && <i className="vm-pulse-dot" />}
      {w.text}
    </span>
  );
}

/** The one action an event carries: Join when live, "I'm going" / ✓ Going
 *  before — plain words for the same thing every surface calls going (the
 *  count, the list, the rail), never the French. A span with role=button —
 *  the card root is a <button> (the StoreCard rule: HTML forbids nesting
 *  buttons). The button keeps one width in both states and the check slides
 *  in (CSS), so the tap never shifts the row. */
export function RsvpButton({
  mine,
  live,
  onToggle,
  onJoin,
}: {
  mine: boolean;
  live: boolean;
  onToggle: () => void;
  onJoin: () => void;
}) {
  if (live) {
    return (
      <span
        role="button"
        tabIndex={0}
        className="vm-btn vm-btn-primary vm-ev-join"
        onClick={(e) => {
          e.stopPropagation();
          onJoin();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onJoin();
          }
        }}
      >
        Join
      </span>
    );
  }
  return (
    <span
      role="button"
      tabIndex={0}
      aria-pressed={mine}
      className={`vm-rsvp-btn${mine ? ' on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        }
      }}
    >
      <span className="vm-rsvp-check" aria-hidden="true">
        <Icon name="check" size={12} />
      </span>
      {mine ? 'Going' : "I'm going"}
    </span>
  );
}

type Actions = {
  onToggle: (e: ServerEvent) => void;
  onJoin: (s: GameServer) => void;
  onOpen: (id: string) => void;
};

function EventCard({ entry, now, mine, onToggle, onJoin, onOpen }: Actions & { entry: EventEntry; now: number; mine: boolean }) {
  const { server, event } = entry;
  const dwell = useDwellHover();
  const [hover, setHover] = useState(false);
  const [a, b] = paletteFor(server.id);
  const live = fmtWhen(event, now).state === 'live';
  const count = goingCount(event, mine);
  return (
    <>
      {dwell.node}
      <button
        type="button"
        // vm-onart: the title, the server line and the action sit on cover
        // media under a fixed dark scrim — light themes keep the Vice ink
        className="vm-cover-card vm-onart vm-ev-card"
        data-flip={`event-${event.id}`}
        onClick={() => {
          dwell.leave();
          onOpen(server.id);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          dwell.leave(); // the peek and the menu must never stack
          openServerMenu(server, e.clientX, e.clientY);
        }}
        onMouseEnter={(e) => {
          setHover(true);
          dwell.enter(server)(e);
        }}
        onMouseMove={dwell.move(server)}
        onMouseLeave={() => {
          setHover(false);
          dwell.leave();
        }}
      >
        {/* the palette gradient is the loading bed under the art — the
            same contract as StoreCard: ShowcaseMedia drops it once the
            first picture decoded; it stays only for a server with no art */}
        <div className="vm-cover-media" style={server.showcase?.images?.length ? undefined : { background: `linear-gradient(115deg, ${a}, ${b})` }}>
          <ShowcaseMedia media={server.showcase} playing={hover} placeholder={`linear-gradient(115deg, ${a}, ${b})`} />
        </div>

        {/* the two top corners, one chip grammar: the time leads, the tag
            takes the region slot — both on glass, that part of the card is
            raw art */}
        <span className="vm-ev-top">
          <EventWhen event={event} now={now} />
          <span className={`vm-microlabel vm-microlabel-${event.tag} vm-ev-tag`}>{event.tag}</span>
        </span>

        {/* identity — the action where the cover card keeps its join cap,
            the count where it keeps the players line */}
        <span className="vm-ev-body">
          <span className="vm-ev-title">{event.title}</span>
          <span className="vm-ev-server">{server.name}</span>
          <span className="vm-ev-foot">
            <RsvpButton mine={mine} live={live} onToggle={() => onToggle(event)} onJoin={() => onJoin(server)} />
            {count !== null && <GoingList event={event} count={count} mine={mine} />}
          </span>
        </span>
      </button>
    </>
  );
}

/** The strip. Renders nothing at all when no upcoming event exists — never
 *  an empty box. `mine` = the server ids you have played or starred. */
export function EventStrip({
  servers,
  now,
  mine,
  isGoing,
  ...actions
}: Actions & { servers: GameServer[]; now: number; mine: Set<string>; isGoing: (id: string) => boolean }) {
  const entries = useMemo(() => orderEntries(upcoming(servers, now), mine, now), [servers, now, mine]);
  const rowRef = useRef<HTMLDivElement>(null);
  // which arrows exist. The head keeps ONE button at its right end: › while
  // there is more to the right, the SAME button flipped to ‹ once the row
  // is at its end (back). A second arrow at the left end exists only when
  // both sides have content at once AND the row is longer than two pages —
  // on a two-page row a page back always reaches the start, so one button is
  // all it ever needs (a left arrow unfolding mid-ride and folding again is
  // the pop this replaces). Only a change re-renders: scroll fires every frame
  const [edges, setEdges] = useState({ left: false, right: false, both: false });
  const measureEdges = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
    const both = left && right && el.scrollWidth - el.clientWidth > pageSize(el) + 1;
    setEdges((prev) => (prev.left === left && prev.right === right && prev.both === both ? prev : { left, right, both }));
  }, []);
  // the fit: how many whole cards the row shows at its 200px floor — CSS
  // turns that into the card width ((100% − the gaps) / n), so the row is
  // always exactly full however many events there are. Re-fitted on resize
  // (the sidebar toggle, the window) and when the card count changes.
  const refit = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const perView = Math.max(1, Math.floor((el.clientWidth + gap) / (200 + gap))); // 200 = the CSS floor
    el.style.setProperty('--ev-per-view', String(perView));
    measureEdges();
  }, [measureEdges]);
  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    refit();
    el.addEventListener('scroll', measureEdges, { passive: true });
    const ro = new ResizeObserver(refit);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', measureEdges);
      ro.disconnect();
    };
  }, [entries.length, refit, measureEdges]);
  if (entries.length === 0) return null;

  /** One arrow = one page = as many whole cards as the row shows. The ride
   *  is ours (sweepScroll), not scrollBy(smooth): that one is killed by any
   *  layout in the row — the hovered card's lift — and jumps to the end. */
  const page = (dir: 1 | -1) => {
    const el = rowRef.current;
    if (!el || pageSize(el) === 0) return;
    track(dir > 0 ? 'home.events.next' : 'home.events.prev');
    sweepScroll(el, el.scrollLeft + dir * pageSize(el));
  };
  // an arrow with nothing beyond it is not drawn — it folds away (CSS
  // transition) rather than popping, and leaves the tab order with it. The
  // turn is two glyphs in one box: the visible one carries no transform at
  // rest (a transform under the app zoom resamples — a mirrored ‹ came out
  // soft); the turn squeezes it to nothing while the other grows
  const arrow = (on: boolean, back: boolean) => (
    <button
      type="button"
      className={`vm-ev-arrow${on ? '' : ' off'}${back ? ' back' : ''}`}
      tabIndex={on ? 0 : -1}
      aria-hidden={!on}
      aria-label={back ? 'Earlier events' : 'More events'}
      onClick={() => page(back ? -1 : 1)}
    >
      <span className="vm-ev-arrow-icon">
        <Icon name="chevronRight" size={14} className="vm-ev-glyph r" />
        <Icon name="chevronLeft" size={14} className="vm-ev-glyph l" />
      </span>
    </button>
  );

  return (
    <section className="vm-section vm-events">
      <div className="vm-section-head">
        <h2 className="vm-section-title">Events</h2>
        <span className="vm-section-sub">live and upcoming on your servers</span>
        <span className="vm-ev-arrows">
          {arrow(edges.both, true)}
          {arrow(edges.left || edges.right, !edges.right)}
        </span>
      </div>
      <div className="vm-events-row" ref={rowRef}>
        {entries.map((x) => (
          <EventCard key={x.event.id} entry={x} now={now} mine={isGoing(x.event.id)} {...actions} />
        ))}
      </div>
      <span data-row="events" hidden />
    </section>
  );
}
