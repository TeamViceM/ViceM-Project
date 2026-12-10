import { useEffect, useRef, type CSSProperties } from 'react';
import type { GameServer } from '../types/server';
import { paletteFor } from './ServerAvatar';
import { ShowcaseMedia } from './ShowcaseMedia';
import { Icon } from './Icon';
import { reducedMotion, tween } from '../data/smooth';

/** What the launcher knows about YOU on one server — the card's back. Each
 *  line is absent when there is nothing, and nothing here is estimated. */
export interface ServerHistory {
  level: number;
  /** XP to the next level; 0 at the top. */
  need: number;
  /** The level bar's fill, 0..1. */
  fraction: number;
  sessions: number;
  /** ISO — your last join. */
  last?: string;
  favorite: boolean;
  /** ISO — when you bumped it. */
  bumped?: string;
  review?: { up: boolean; hours: number };
  /** The titles of this server's events you are going to. */
  going: string[];
  /** This server's events you attended. */
  attended: number;
}

/** Hover this long before the turn — a brush across the row turns nothing. */
const DWELL_MS = 140;
const TURN_MS = 380;

/**
 * A server's badge card — Home's cover card in miniature: the cover over its
 * palette bed, the name
 * on a scrim, your level plate, your level bar as the foot. Hovering turns it
 * over (after a short dwell) onto your history there, and it stays while you
 * are on it; a click opens the server.
 *
 * AT REST NEITHER FACE CARRIES A TRANSFORM, whichever way it rests — text
 * rasterizes like any other, crisp at any zoom. The 3D context (perspective,
 * preserve-3d, backface-visibility) exists only under `.vm-sbc-flying`, and
 * the turn is written frame by frame on the main thread: a compositor-owned
 * transition demotes its layer when it ends, and the two rasterizers place a
 * fractional box differently (as the gallery banner shows).
 */
export function ServerBadgeCard({ server: s, history: h, when, onOpen }: { server: GameServer; history: ServerHistory; when: (iso: string) => string; onOpen: () => void }) {
  const [a, b] = paletteFor(s.id);
  const grad = `linear-gradient(115deg, ${a}, ${b})`;
  const art = !!s.showcase?.images.length;
  const bar = { '--f': h.fraction, '--bar': grad } as CSSProperties;
  const root = useRef<HTMLButtonElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  /** the turn's angle in degrees: 0 face-on front, 180 face-on back */
  const angle = useRef(0);
  /** the face being headed for — the same ask on the way is no ask */
  const want = useRef<'front' | 'back'>('front');
  const stop = useRef<() => void>(() => undefined);
  const dwell = useRef(0);

  useEffect(
    () => () => {
      window.clearTimeout(dwell.current);
      stop.current();
    },
    [],
  );

  /** Come to rest on `to` — all of it in ONE task, so nothing in between
   *  is ever painted: the resting face's class first (it is the face already
   *  toward the viewer), then the transform off, then the 3D context off.
   *  The face is the DOM's, not React's: a state update commits in a later
   *  task, and for that long the OTHER face showed at every landing. */
  const settle = (to: 'front' | 'back') => {
    stop.current();
    const el = root.current;
    if (el) {
      el.classList.toggle('vm-sbc-back', to === 'back');
      el.dataset.face = to;
    }
    if (inner.current) inner.current.style.transform = '';
    el?.classList.remove('vm-sbc-flying');
    angle.current = to === 'back' ? 180 : 0;
  };

  /** Turn to `to` from wherever the card is — one interrupted by its
   *  opposite starts again from the angle it had reached. Reduced motion, or
   *  already there: rest at once. */
  const turn = (to: 'front' | 'back') => {
    window.clearTimeout(dwell.current);
    if (want.current === to) return;
    want.current = to;
    const from = angle.current;
    const target = to === 'back' ? 180 : 0;
    if (reducedMotion() || from === target) {
      settle(to);
      return;
    }
    const el = inner.current;
    if (!el) return;
    root.current?.classList.add('vm-sbc-flying');
    // the angle it starts from, written NOW — the tween's first step is a
    // frame away, and until it the inner stood at rest on its other face
    el.style.transform = `rotateY(${from}deg)`;
    stop.current();
    stop.current = tween(TURN_MS, (p) => {
      if (p >= 1) {
        settle(to);
        return;
      }
      angle.current = from + (target - from) * p;
      el.style.transform = `rotateY(${angle.current}deg)`;
    });
  };

  return (
    <button
      type="button"
      ref={root}
      className="vm-sbc"
      data-server={s.id}
      data-face="front"
      aria-label={`${s.name} — level ${h.level} here · ${h.sessions} ${h.sessions === 1 ? 'session' : 'sessions'}${h.need > 0 ? ` · ${h.need} XP to level ${h.level + 1}` : ''}`}
      onMouseEnter={() => {
        window.clearTimeout(dwell.current);
        dwell.current = window.setTimeout(() => turn('back'), DWELL_MS);
      }}
      onMouseLeave={() => turn('front')}
      onFocus={(e) => {
        // only a focus the keyboard would show — a click focuses and opens in one beat
        if (e.target.matches(':focus-visible')) turn('back');
      }}
      onBlur={() => turn('front')}
      onClick={onOpen}
    >
      <span className="vm-sbc-inner" ref={inner}>
        <span className="vm-sbc-face vm-sbc-front vm-onart">
          <span className="vm-sbc-media" style={art ? undefined : { background: grad }}>
            {art && <ShowcaseMedia media={s.showcase} playing={false} placeholder={grad} />}
          </span>
          <span className="vm-sbc-name">{s.name}</span>
          <span className="vm-sbc-front-level">{`L${h.level}`}</span>
          <span className="vm-lvl-bar vm-sbc-bar" style={bar}>
            <i />
          </span>
        </span>
        {/* the back is what the pointer reads while it is there; the button's
            label says the rest to everything else */}
        <span className="vm-sbc-face vm-sbc-rear" aria-hidden="true">
          <span className="vm-sbc-head">
            <span className="vm-sbc-rear-name">{s.name}</span>
            <span className="vm-sbc-rear-level">{`L${h.level}`}</span>
          </span>
          <span className="vm-sbc-way">
            <span className="vm-lvl-bar" style={bar}>
              <i />
            </span>
            <span className="vm-sbc-line vm-sbc-xp">{h.need > 0 ? `${h.need} XP to level ${h.level + 1}` : 'Top level'}</span>
          </span>
          <span className="vm-sbc-line">
            {h.sessions} {h.sessions === 1 ? 'session' : 'sessions'}
            {h.last ? ` · ${when(h.last)}` : ''}
          </span>
          {(h.favorite || h.bumped) && (
            <span className="vm-sbc-line">
              {h.favorite && <Icon name="star" size={10} />}
              {[h.favorite ? 'Favorited' : '', h.bumped ? `bumped ${when(h.bumped)}` : ''].filter(Boolean).join(' · ')}
            </span>
          )}
          {h.review && (
            <span className="vm-sbc-line">
              Reviewed{h.review.hours > 0 ? ` · ${h.review.hours} hrs` : ''}
              <Icon name={h.review.up ? 'thumbUp' : 'thumbDown'} size={10} />
            </span>
          )}
          {h.going.length > 0 && <span className="vm-sbc-line">{h.going.length === 1 ? `Going to ${h.going[0]}` : `Going to ${h.going.length} events`}</span>}
          {h.attended > 0 && <span className="vm-sbc-line">{h.attended === 1 ? '1 event attended' : `${h.attended} events attended`}</span>}
        </span>
      </span>
    </button>
  );
}
