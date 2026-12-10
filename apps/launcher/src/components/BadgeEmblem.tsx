import { useId } from 'react';
import type { Badge, BadgeArt } from '../types/badge';
import { ART, ART_OF_TAG, INK_HALF, type Shape, type Tone } from './badgeArt';
import { PLAYER_PALETTES } from '../data/mockPlayers';
import { paletteFor } from './ServerAvatar';

/** The level's ornaments — ABSOLUTE, so a one-level badge (a medal) never
 *  wears any: a ring from II, a gem from III, laurels from IV, the foil at V.
 *  Every layer stays once earned. */
export const ornamentsOf = (level: number) => ({ ring: level >= 2, gem: level >= 3, laurels: level >= 4, foil: level >= 5 });

/** The sunset (the wordmark's three), gold and silver — the tokens' own stops,
 *  since an SVG gradient cannot read a CSS gradient. */
const SUNSET = ['#ff9e4a', '#ff3d8a', '#b26bff'];
const GOLD = ['#fff0b8', '#ffb454', '#e08a1e'];
const SILVER = ['#f6f8fc', '#c3ccdb', '#8f9cb2'];
/** The laurels' gold — solid, so a turned leaf shades like its neighbours. */
const LEAF = '#ffc96a';
const PAINT: Record<Exclude<Tone, 'body' | 'gold'>, string> = { light: 'rgba(255, 255, 255, 0.92)', glass: 'rgba(255, 255, 255, 0.24)', deep: 'rgba(10, 12, 20, 0.8)' };

/** A server's two letters — its coin's. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

const stops = (colors: string[]) => colors.map((c, i) => <stop key={i} offset={colors.length === 2 ? i : i / (colors.length - 1)} stopColor={c} />);

/** A laurel branch up the box's left edge, clear of the ring; the emblem
 *  mirrors it for the right side. [x, y, turn, small]. */
function Laurel() {
  const outer = 'M0 0c2.3-1.45 4.8-1.3 6.2 0c-1.4 1.3-3.9 1.45-6.2 0z';
  const inner = 'M0 0c1.6-1 3.2-0.9 4.2 0c-1 0.9-2.6 1-4.2 0z';
  const leaves: [number, number, number, boolean][] = [
    [11.9, 39.4, -165, false],
    [8.6, 35.2, -150, false],
    [6.1, 29.7, -135, false],
    [6.1, 23.1, -118, false],
    [7.4, 15.5, -78, false],
    [5.8, 29.7, -60, true],
    [6.1, 23.1, -62, true],
  ];
  return (
    <>
      <path d="M16 42.5c-7.4-4-12.6-13.5-8.6-27" fill="none" stroke={LEAF} strokeWidth={1.5} strokeLinecap="round" />
      {leaves.map(([x, y, r, small], i) => (
        <path key={i} d={small ? inner : outer} fill={LEAF} transform={`translate(${x} ${y}) rotate(${r})`} />
      ))}
    </>
  );
}

/**
 * A badge's picture — icons worn as badges, in the manner of a chat platform's
 * profile badges.
 * An SVG pictogram from badgeArt, filled with its palette; the level's
 * ornaments are layers in the same box — a ring (II), a gem at the top-right
 * (III), laurels (IV), the sunset foil with a light streak (V). Level 0 is the
 * picture's hollow outline in the muted ink. Three silhouettes: the long
 * road's free pictures, a server's coin (its letters inside), an event's medal
 * (its tag's picture in white, two ribbon tails). A picture, not a control:
 * the words ride the cursor tip and the aria-label.
 */
export function BadgeEmblem({ badge, size = 28, className = '', tight = false }: { badge: Badge; size?: number; className?: string; /** the box is only as wide as what the picture draws — the marks beside a handle */ tight?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [a, b] = badge.emblem.kind === 'server' ? paletteFor(badge.emblem.serverId) : PLAYER_PALETTES[badge.palette % PLAYER_PALETTES.length];
  const art: BadgeArt | 'coin' = badge.emblem.kind === 'server' ? 'coin' : badge.emblem.kind === 'event' ? ART_OF_TAG[badge.emblem.tag] : badge.emblem.art;
  const level = badge.level;
  const hollow = level === 0;
  const on = ornamentsOf(level);
  const medal = badge.emblem.kind === 'event';
  const shapes: Shape[] = art === 'coin' ? [] : ART[art];
  const body = `url(#${uid}b)`;
  const gold = `url(#${uid}g)`;
  const paintOf = (s: Shape): string => (medal && s.tone !== 'deep' ? PAINT.light : s.tone === 'body' ? body : s.tone === 'gold' ? gold : PAINT[s.tone]);
  const picture = shapes.map((s, i) =>
    hollow ? <path key={i} d={s.d} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" /> : <path key={i} d={s.d} fill={paintOf(s)} fillRule={s.evenodd ? 'evenodd' : undefined} />,
  );
  // the box's width: the square grid — or, `tight` (beside a handle), only
  // what the picture and its ornaments reach. The viewBox crops with it, so
  // the drawing keeps its scale (a narrower box never squashes or shrinks it).
  const half = art === 'coin' ? 13.6 : medal ? 13 : Math.max(INK_HALF[art] + (hollow ? 0.75 : 0), on.ring ? 16.9 : 0, on.gem ? 20 : 0, on.laurels ? 23.2 : 0);
  const view = tight ? 2 * (half + 2) : 48;
  return (
    <svg
      className={`vm-badge-emblem${hollow ? ' locked' : ''}${className ? ` ${className}` : ''}`}
      width={(size * view) / 48}
      height={size}
      viewBox={`${24 - view / 2} 0 ${view} 48`}
      role="img"
      aria-label={`${badge.name}${badge.maxLevel > 1 ? ` — level ${level} of ${badge.maxLevel}` : ''}${badge.next ? ` — ${badge.next}` : ''}`}
      data-art={art}
      data-level={level}
    >
      <defs>
        <linearGradient id={`${uid}b`} gradientUnits="userSpaceOnUse" x1="0" y1={medal ? 6.6 : 10} x2="0" y2={medal ? 32.6 : 38}>
          {stops(on.foil ? SUNSET : [a, b])}
        </linearGradient>
        <linearGradient id={`${uid}g`} gradientUnits="userSpaceOnUse" x1="0" y1="4.3" x2="0" y2="15.9">
          {stops(GOLD)}
        </linearGradient>
        <linearGradient id={`${uid}r`} gradientUnits="userSpaceOnUse" x1="0" y1="8.5" x2="0" y2="39.5">
          {stops(on.foil ? SUNSET : SILVER)}
        </linearGradient>
        {on.foil && shapes.length > 0 && (
          <clipPath id={`${uid}c`}>
            {shapes.map((s, i) => (
              <path key={i} d={s.d} />
            ))}
          </clipPath>
        )}
      </defs>
      {on.laurels && (
        <g data-layer="laurels" transform="translate(24 24) scale(1.045) translate(-24 -24)">
          <Laurel />
          <g transform="translate(48 0) scale(-1 1)">
            <Laurel />
          </g>
        </g>
      )}
      {on.ring && (
        <>
          {/* the dark bed under the ring: what makes a silver ring read on a light theme */}
          <circle data-layer="ring" cx="24" cy="24" r="16.1" fill="none" stroke="rgba(8, 10, 18, 0.5)" strokeWidth="2.8" />
          <circle cx="24" cy="24" r="16.1" fill="none" stroke={`url(#${uid}r)`} strokeWidth="1.6" />
        </>
      )}
      {art === 'coin' ? (
        <>
          <circle data-layer="coin" cx="24" cy="24" r="13.6" fill={body} />
          <circle cx="24" cy="24" r="10.9" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="1" />
          <text x="24" y="24" textAnchor="middle" dominantBaseline="central" fontSize="11.2" fontWeight="800" fill="#fff" style={{ fontFamily: 'var(--font-display)' }}>
            {initials(badge.name)}
          </text>
        </>
      ) : medal ? (
        <g data-layer="medal">
          <path d="M17.2 27.5l-4.4 14.6l6-2.6l3.4 4.2l4.6-14z" fill={b} stroke="rgba(8, 10, 18, 0.45)" strokeWidth="0.6" />
          <path d="M30.8 27.5l4.4 14.6l-6-2.6l-3.4 4.2l-4.6-14z" fill={b} stroke="rgba(8, 10, 18, 0.45)" strokeWidth="0.6" />
          <circle cx="24" cy="19.6" r="13" fill={body} />
          <circle cx="24" cy="19.6" r="10.6" fill="none" stroke="rgba(255, 255, 255, 0.42)" strokeWidth="1" />
          <g transform="translate(12 7.6) scale(0.5)">{picture}</g>
        </g>
      ) : (
        <g data-layer="icon" transform="translate(24 24) scale(1.05) translate(-24 -24)">
          {picture}
          {on.foil && <path data-layer="foil" d="M10 34L30 10h4L14 34z" fill="rgba(255, 255, 255, 0.24)" clipPath={`url(#${uid}c)`} />}
        </g>
      )}
      {on.gem && (
        <>
          <path data-layer="gem" d="M38.2 4.3c0.8 3.3 2.5 5 5.8 5.8c-3.3 0.8-5 2.5-5.8 5.8c-0.8-3.3-2.5-5-5.8-5.8c3.3-0.8 5-2.5 5.8-5.8z" fill={gold} stroke="rgba(60, 32, 4, 0.6)" strokeWidth="0.6" strokeLinejoin="round" />
          <circle cx="37.3" cy="9.2" r="0.7" fill="#fff" />
        </>
      )}
    </svg>
  );
}
