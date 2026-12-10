import type { Achievement } from '../types/achievement';
import { PLAYER_PALETTES } from '../data/mockPlayers';
import { Icon } from './Icon';

/**
 * An achievement's tile: its icon over its palette. Earned is full colour
 * with a one-device-px inner highlight (whole px at any zoom — --dev-px);
 * locked is the same tile dimmed — opacity, never a filter (a filter
 * composites a layer). A picture, not a control: the name rides the cursor
 * tip in the showcase and the text beside it everywhere else.
 */
export function AchievementTile({ achievement, earned, size = 28, className = '' }: { achievement: Achievement; earned: boolean; size?: number; className?: string }) {
  const [a, b] = PLAYER_PALETTES[achievement.palette % PLAYER_PALETTES.length];
  return (
    <span
      className={`vm-ach-tile${earned ? '' : ' locked'}${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${a}, ${b})` }}
      role="img"
      aria-label={`${achievement.name} — ${achievement.description}${earned ? '' : ' (locked)'}`}
    >
      <Icon name={achievement.icon} size={Math.round(size * 0.55)} />
    </span>
  );
}
