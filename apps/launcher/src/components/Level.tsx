// The level, in its shapes: a chip — the number alone; a ring — the number
// small inside a slim arc that IS the progress to the next level (the level-up
// toast); and the avatar ring — the same arc drawn AROUND a picture, filling
// as you level (the top bar tile, the profile head). On the tile, hovering
// thickens the arc and shows the number in a small pill over the picture's
// top. The geometry lives in CSS (`--ring-*`, in DEVICE px through --dev-px)
// so the arc lands on whole device px at any zoom. Plain words ride the
// cursor tip and the aria-label; the surfaces around them say "Level 4" where
// there is room to say it.

import type { CSSProperties, ReactNode } from 'react';

export function LevelChip({ level, className = '' }: { level: number; className?: string }) {
  return (
    <span className={`vm-level-chip${className ? ` ${className}` : ''}`} title={`Level ${level}`} aria-label={`Level ${level}`}>
      {level}
    </span>
  );
}

const clamp01 = (f: number) => Math.max(0, Math.min(1, f));

/** The two circles — the track and the arc — drawn by `.vm-ring-svg` (CSS
 *  geometry: `--ring-r`, `--ring-stroke`, `--f`). */
function RingSvg({ f }: { f: number }) {
  return (
    <svg className="vm-ring-svg" aria-hidden="true">
      <circle className="vm-ring-track" />
      {f > 0 && <circle className="vm-ring-arc" />}
    </svg>
  );
}

/** The ring with the number inside — the level-up toast's tile. */
export function LevelRing({ level, fraction, size = 28, className = '' }: { level: number; fraction?: number; size?: number; className?: string }) {
  const f = clamp01(fraction ?? 0);
  return (
    <span
      className={`vm-level-ring${className ? ` ${className}` : ''}`}
      style={{ '--ring-face': `${size}px`, '--ring-stroke': 'calc(var(--dev-px, 1px) * 2)', '--ring-gap': '0px', '--f': f } as CSSProperties}
      role="img"
      aria-label={`Level ${level}`}
      title={`Level ${level}`}
    >
      <RingSvg f={f} />
      <span className="vm-level-ring-n" style={{ fontSize: Math.round(size * 0.4) }}>
        {level}
      </span>
    </span>
  );
}

/**
 * The avatar ring: the picture inside (`size` CSS px — the face), the sunset
 * arc around it. `reveal` adds the tile's hover: the arc thickens a little
 * and brightens, the face fades and the number takes its place inside the
 * ring — nothing scales, so nothing around it moves (CSS, on the parent's
 * hover). The stroke is 2 device px (4 for a face ≥ 48), the gap 1, so the
 * circle's radius lands whole.
 */
export function AvatarRing({ level, fraction, size = 24, reveal = false, className = '', children }: { level: number; fraction?: number; size?: number; reveal?: boolean; className?: string; children: ReactNode }) {
  const f = clamp01(fraction ?? 0);
  return (
    <span
      className={`vm-avatar-ring${size >= 48 ? ' lg' : ''}${reveal ? ' reveal' : ''}${className ? ` ${className}` : ''}`}
      style={{ '--ring-face': `${size}px`, '--f': f } as CSSProperties}
      role="img"
      aria-label={`Level ${level}`}
      title={reveal ? undefined : `Level ${level}`}
    >
      <RingSvg f={f} />
      <span className="vm-avatar-ring-face">{children}</span>
      {reveal && (
        <span className="vm-avatar-ring-level" style={{ fontSize: Math.round(size * 0.55) }} aria-hidden="true">
          {level}
        </span>
      )}
    </span>
  );
}
