// Achievements: the launcher's own six, the rule evaluation, and your
// earned set — DERIVED from the stores on every read, never stored (the
// identity rule): nothing to sync, nothing to reset, nothing to drift. The
// unlock moment is the diff between renders (hooks/useAchievements.ts).

import type { Achievement, AchievementRule } from '../types/achievement';
import type { GameServer } from '../types/server';
import type { Me } from './players';

/** The launcher's own — what it witnesses itself. All earnable in a demo. */
export const LAUNCHER_ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first-join', name: 'First join', description: 'Join any server once', icon: 'bolt', palette: 1, rule: { kind: 'sessions', n: 1 } },
  { id: 'regular', name: 'Regular', description: 'Play 5 sessions', icon: 'star', palette: 4, rule: { kind: 'sessions', n: 5 } },
  { id: 'critic', name: 'Critic', description: 'Review a server', icon: 'comment', palette: 9, rule: { kind: 'review' } },
  { id: 'patron', name: 'Patron', description: 'Cast 10 bumps', icon: 'bump', palette: 0, rule: { kind: 'bumps', n: 10 } },
  { id: 'event-veteran', name: 'Event veteran', description: 'RSVP to 5 events', icon: 'clock', palette: 2, rule: { kind: 'events', n: 5 } },
  { id: 'social', name: 'Social', description: 'Add a friend', icon: 'user', palette: 3, rule: { kind: 'friends', n: 1 } },
];

/** The scope of the launcher's own in a qualified id. */
export const LAUNCHER = 'launcher';

/** `launcher:first-join`, `keys-racing:first-race` — an id is unique only
 *  within its scope. */
export function qualify(scope: string, id: string): string {
  return `${scope}:${id}`;
}

/** The scope half of a qualified id. */
export function scopeOf(qualified: string): string {
  return qualified.slice(0, qualified.indexOf(':'));
}

/** What a per-server rule needs to know about its server. */
export type RuleScope = Pick<GameServer, 'id' | 'events'>;

/** The rule against the facts. `scope` narrows sessions, reviews and RSVPs
 *  to ONE server (its events by id); absent = anywhere (the launcher's). */
export function isEarned(rule: AchievementRule, me: Me, counts: Record<string, number>, scope?: RuleScope): boolean {
  switch (rule.kind) {
    case 'sessions':
      return scope ? (counts[scope.id] ?? 0) >= rule.n : me.stats.sessions >= rule.n;
    case 'review':
      return me.reviews.some((r) => !scope || r.serverId === scope.id);
    case 'bumps':
      return me.stats.bumps >= rule.n;
    case 'events': {
      if (!scope) return me.stats.going >= rule.n;
      const here = new Set((scope.events ?? []).map((e) => e.id));
      return me.goingIds.filter((id) => here.has(id)).length >= rule.n;
    }
    case 'servers':
      return me.stats.servers >= rule.n;
    case 'friends':
      return me.stats.friends >= rule.n;
  }
}

export interface AchievementHit {
  achievement: Achievement;
  server?: GameServer;
}

/** Every achievement the app knows, by qualified id. */
export function allAchievements(servers: GameServer[]): Map<string, AchievementHit> {
  const m = new Map<string, AchievementHit>();
  for (const a of LAUNCHER_ACHIEVEMENTS) m.set(qualify(LAUNCHER, a.id), { achievement: a });
  for (const s of servers) for (const a of s.achievements ?? []) m.set(qualify(s.id, a.id), { achievement: a, server: s });
  return m;
}

/** Your earned set, derived. */
export function deriveEarned(me: Me, counts: Record<string, number>, servers: GameServer[]): Set<string> {
  const out = new Set<string>();
  for (const a of LAUNCHER_ACHIEVEMENTS) if (isEarned(a.rule, me, counts)) out.add(qualify(LAUNCHER, a.id));
  for (const s of servers) for (const a of s.achievements ?? []) if (isEarned(a.rule, me, counts, s)) out.add(qualify(s.id, a.id));
  return out;
}
