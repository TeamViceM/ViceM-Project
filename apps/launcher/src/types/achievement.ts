// What earns an achievement. The mock evaluates these against your local
// record; the backend replaces the evaluation with the server's event stream
// — the shape stays. Mirrored by vicem-core::AchievementRule.

import type { IconName } from '../components/Icon';

export type AchievementRule =
  /** Sessions on THIS server (a launcher rule: anywhere). */
  | { kind: 'sessions'; n: number }
  /** A review on this server (a launcher rule: anywhere). */
  | { kind: 'review' }
  | { kind: 'bumps'; n: number }
  | { kind: 'events'; n: number }
  | { kind: 'servers'; n: number }
  | { kind: 'friends'; n: number };

export interface Achievement {
  /** Unique within its scope (the launcher, or one server). */
  id: string;
  name: string;
  /** The condition in the owner's words — what the tile says when locked. */
  description: string;
  icon: IconName;
  /** Index into the player palettes. */
  palette: number;
  rule: AchievementRule;
}
