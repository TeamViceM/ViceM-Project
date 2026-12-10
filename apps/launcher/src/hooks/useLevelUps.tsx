import { useEffect, useRef } from 'react';
import { useProgression } from '../data/progression';
import { useServers } from '../data/serverCache';
import { useToast } from '../components/Toast';
import { LevelRing } from '../components/Level';
import { BadgeEmblem } from '../components/BadgeEmblem';
import { track } from '../data/instrument';

/**
 * The level-up moment: the diff between renders, the achievement toast's
 * rule. Mounted once at the root. The first derivation is the baseline —
 * your history never toasts on load; it waits for the first servers list,
 * because a server badge's level can rise by an RSVP's server becoming
 * known, and that is not a level-up. A level only ever fires on the way
 * UP: a reset drops the numbers and nothing fires.
 */
export function LevelUpWatcher() {
  const p = useProgression();
  const servers = useServers();
  const toast = useToast();
  const seen = useRef<{ level: number; badges: Map<string, number> } | null>(null);
  useEffect(() => {
    if (seen.current === null) {
      if (servers.length === 0) return;
      seen.current = { level: p.floor.level, badges: new Map(p.badges.map((b) => [b.id, b.level])) };
      return;
    }
    if (p.floor.level > seen.current.level) {
      track(`level.up.${p.floor.level}`);
      toast(`Level ${p.floor.level}`, 'achievement', <LevelRing level={p.floor.level} fraction={p.floor.into / (p.floor.next - p.floor.floor)} size={32} />, 'Level up');
    }
    for (const b of p.badges) {
      const was = seen.current.badges.get(b.id) ?? 0;
      if (b.level <= was) continue;
      track(`badge.up.${b.id}.${b.level}`);
      toast(`${b.name} · badge level ${b.level}`, 'achievement', <BadgeEmblem badge={b} size={36} />, 'Badge level up');
    }
    seen.current = { level: p.floor.level, badges: new Map(p.badges.map((b) => [b.id, b.level])) };
  }, [p, servers, toast]);
  return null;
}
