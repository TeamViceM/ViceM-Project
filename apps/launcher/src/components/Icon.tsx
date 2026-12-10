import type { ReactNode } from 'react';
import { useAppearance } from '../data/appearance';

export type IconName =
  | 'home'
  | 'grid'
  | 'star'
  | 'bolt'
  | 'gear'
  | 'play'
  | 'search'
  | 'globe'
  | 'clock'
  | 'download'
  | 'refresh'
  | 'x'
  | 'check'
  | 'chevronRight'
  | 'copy'
  | 'trophy'
  | 'thumbUp'
  | 'thumbDown'
  | 'panelLeft'
  | 'alert'
  | 'news'
  | 'info'
  | 'user'
  | 'bump'
  | 'comment'
  | 'playCircle'
  | 'chevronLeft'
  | 'expand'
  | 'zoomIn'
  | 'zoomOut'
  | 'rotateLeft'
  | 'rotateRight'
  | 'fit'
  | 'joystick'
  | 'bell'
  | 'bellOff';

const FILLED: readonly IconName[] = ['play'];

const PATHS: Record<IconName, ReactNode> = {
  home: <path d="M3 10.8 12 3l9 7.8M5.5 9.3V21h13V9.3" />,
  grid: <path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z" />,
  star: <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.6l6.1-.8z" />,
  bolt: <path d="M13 2.5 4.5 13.5H10l-1 8L18.5 10H13l1-7.5z" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
    </>
  ),
  play: <path d="M8.5 5.5v13l10-6.5z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16.2 16.2 4.3 4.3" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c3.2 2.6 3.2 14.4 0 17M12 3.5c-3.2 2.6-3.2 14.4 0 17" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  download: <path d="M12 3.5v11m0 0-4.5-4.5M12 14.5l4.5-4.5M4.5 20.5h15" />,
  refresh: <path d="M20 12a8 8 0 1 1-2.5-5.8M20 3.5V8h-4.5" />,
  x: <path d="m5.5 5.5 13 13m0-13-13 13" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  chevronRight: <path d="m8.5 5 7 7-7 7" />, // centred in the box (8.5–15.5): the left one mirrors it exactly — the events arrow turns one into the other
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a1.5 1.5 0 0 1 1.5-1.5H15" />
    </>
  ),
  trophy: (
    <>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.5 22 20H2z" />
      <path d="M12 9.5v5M12 17.2v.3" />
    </>
  ),
  thumbUp: (
    <>
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </>
  ),
  thumbDown: (
    <>
      <path d="M17 14V2" />
      <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
    </>
  ),
  panelLeft: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </>
  ),
  news: (
    <>
      <path d="m3 11 18-5v12L3 14v-3z" />
      <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11.2v4.8M12 7.8v.3" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5c1.2-4 4-6 7.5-6s6.3 2 7.5 6" />
    </>
  ),
  // double chevron up — the forum "bump" idiom: push it up
  bump: <path d="m17 11-5-5-5 5M17 18l-5-5-5 5" />,
  // speech bubble — a comment thread
  comment: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  // the classic play button: ring + solid triangle (the bare triangle alone
  // read as an arrowhead at menu size)
  playCircle: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 8.7v6.6l5.8-3.3z" fill="currentColor" stroke="none" />
    </>
  ),
  chevronLeft: <path d="m15.5 5-7 7 7 7" />,
  // maximize: the "open this larger" affordance on the gallery banner
  expand: (
    <>
      <path d="M15 3.5h5.5V9M9 20.5H3.5V15M20.5 3.5 14 10M3.5 20.5 10 14" />
    </>
  ),
  zoomIn: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16.2 16.2 4.3 4.3M8.2 11h5.6M11 8.2v5.6" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16.2 16.2 4.3 4.3M8.2 11h5.6" />
    </>
  ),
  rotateLeft: <path d="M4 5v5h5M4.5 10a8 8 0 1 1 1 6" />,
  rotateRight: <path d="M20 5v5h-5M19.5 10a8 8 0 1 0-1 6" />,
  // fit to screen — the lightbox's reset
  fit: (
    <>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </>
  ),
  // the arcade stick — the Creator mark's glyph: the ball, the stick, the base
  joystick: (
    <>
      <circle cx="12" cy="5.5" r="2.5" />
      <path d="M12 8v4" />
      <path d="M7 12h10a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Z" />
      <path d="M15.5 15.5h.01" />
    </>
  ),
  // a server's news: ringing, and muted (the News page's Sources panel)
  bell: <path d="M6 16v-5a6 6 0 0 1 12 0v5l1.6 2.2H4.4zM10 20.5a2.2 2.2 0 0 0 4 0" />,
  bellOff: (
    <>
      <path d="M6 16v-5a6 6 0 0 1 12 0v5l1.6 2.2H4.4zM10 20.5a2.2 2.2 0 0 0 4 0" />
      <path d="M4 4l16 16" />
    </>
  ),
};

/** `size` is the base glyph size; Settings → Appearance → Icon size adds its
 *  offset here, once, so every icon in the app follows the setting without
 *  touching call sites (default +2: at 13–16 the glyphs read as specks beside
 *  12.5–13.5px text and sat optically off-center in their rows). */
export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  const filled = FILLED.includes(name);
  const px = size + useAppearance().iconBump;
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
