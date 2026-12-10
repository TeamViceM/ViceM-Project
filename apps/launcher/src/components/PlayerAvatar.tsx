import type { PlayerRef } from '../types/player';
import { PLAYER_PALETTES, avatarIndexFor } from '../data/mockPlayers';

/** A person's tile: initials over a preset palette, round — servers keep
 *  square ServerAvatars, people are circles. The palette comes from the
 *  record, or from the id for a bare ref (the same number either way). */
export function PlayerAvatar({ player, size = 26, className = '' }: { player: PlayerRef & { avatar?: number }; size?: number; className?: string }) {
  const [a, b] = PLAYER_PALETTES[player.avatar ?? avatarIndexFor(player.id)];
  return (
    <span
      className={`vm-avatar vm-player-ava${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${a}, ${b})`, fontSize: Math.round(size * 0.36) }}
      aria-hidden="true"
    >
      {initialsOf(player.handle)}
    </span>
  );
}

/** Two letters from a handle — the first letter of its first two words
 *  (anything that isn't a letter or digit splits), else its first two. */
export function initialsOf(handle: string): string {
  const words = handle.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return handle.slice(0, 2).toUpperCase();
}
