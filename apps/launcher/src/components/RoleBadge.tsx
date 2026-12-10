import type { Badge } from '../types/badge';
import type { Player } from '../types/player';
import { Icon } from './Icon';
import { BadgeEmblem } from './BadgeEmblem';
import { CursorTip } from './CursorTip';

export type Role = 'staff' | 'creator';

/** The two specialized marks — RIBBONS, not squares, so they read as unique
 *  rather than as one more blocky tile: a dark gray interior
 *  inside a one-device-px coloured outline, skewed like the shelf's FULL
 *  ribbon. Staff runs the platform — the golden outline, the logo (the
 *  wordmark itself, small, in place of the drawn VI); Creator
 *  makes servers — the blue outline, an arcade stick. */
const ROLE_ART: Record<Role, { text: string; words: string }> = {
  staff: { text: 'Staff', words: 'Staff — runs ViceM' },
  creator: { text: 'Creator', words: 'Creator — makes servers' },
};

/** The roles a player holds: the platform's (the record) plus Creator,
 *  DERIVED from owning a server — never stored, so it cannot lie. */
export function rolesOf(player: Pick<Player, 'roles' | 'owns'>): Role[] {
  return [...new Set<Role>([...(player.roles ?? []), ...(player.owns.length > 0 ? (['creator'] as Role[]) : [])])];
}

/** The wordmark's own image — what the top bar shows, with its 2x source.
 *  Sized to the ribbon's inner height: the mark inside the picture is about
 *  ten pixels tall. */
function LogoMark({ size }: { size: number }) {
  const px = Math.round(size * 0.78);
  return <img className="vm-role-logo" src="/brand/logo-128.png" srcSet="/brand/logo-256.png 2x" alt="" width={px} height={px} />;
}

/** The ribbon. `size` is its HEIGHT: 22 beside a profile handle, 20 in the
 *  case, 18 on a player card. */
export function RoleBadge({ role, size = 18 }: { role: Role; size?: number }) {
  const art = ROLE_ART[role];
  const glyph = Math.round(size * 0.56);
  return (
    <span className={`vm-role-badge vm-role-${role}`} style={{ height: size }} role="img" aria-label={art.words} title={art.words}>
      <span className="vm-role-inner">
        {role === 'staff' ? <LogoMark size={size} /> : <Icon name="joystick" size={glyph} />}
        <span className="vm-role-text">{art.text}</span>
      </span>
    </span>
  );
}

/** The row beside a handle: the roles first, then the top earned badges of
 *  THE LONG ROAD — highest level first, the derived order within a level —
 *  up to `max` marks altogether. A server's level is on its card in the
 *  badge case, not here — only the long road's badges sit beside a handle;
 *  a medal stays in the case. `size` is a badge's box,
 *  `roleHeight` the ribbons'. Nothing when there is nothing to show. */
export function HandleBadges({ roles, badges = [], max = 4, size = 18, roleHeight = size }: { roles: Role[]; badges?: Badge[]; max?: number; size?: number; roleHeight?: number }) {
  const top = [...badges].filter((b) => b.level > 0 && b.family === 'launcher').sort((a, b) => b.level - a.level).slice(0, Math.max(0, max - roles.length));
  if (roles.length === 0 && top.length === 0) return null;
  return (
    <span className="vm-handle-badges">
      {roles.map((r) => (
        <CursorTip key={r} label={ROLE_ART[r].words}>
          <RoleBadge role={r} size={roleHeight} />
        </CursorTip>
      ))}
      {top.map((b) => (
        <CursorTip key={b.id} label={`${b.name}${b.maxLevel > 1 ? ` · level ${b.level}` : ''}`}>
          <BadgeEmblem badge={b} size={size} tight />
        </CursorTip>
      ))}
    </span>
  );
}
