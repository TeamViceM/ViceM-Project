import { useEffect, useMemo, useRef } from 'react';
import { allAchievements, deriveEarned } from '../data/achievements';
import { useMe } from '../data/players';
import { useSessionCounts } from '../data/sessions';
import { useServers } from '../data/serverCache';
import { useToast } from '../components/Toast';
import { AchievementTile } from '../components/AchievementTile';
import { track } from '../data/instrument';

/** Your earned set, derived — re-derived whenever any store behind it moves. */
export function useAchievements() {
  const me = useMe();
  const counts = useSessionCounts();
  const servers = useServers();
  const earned = useMemo(() => deriveEarned(me, counts, servers), [me, counts, servers]);
  const all = useMemo(() => allAchievements(servers), [servers]);
  return { earned, all, servers };
}

/**
 * The unlock moment: the diff between renders. Mounted once at the root so
 * it lives for the whole app. The first derived set is the baseline — your
 * history never toasts five unlocks on load; a reset empties the stores and
 * the set empties with them, nothing fires (a diff only fires on ids that
 * are NEW, never on ids that went away).
 */
export function AchievementUnlockWatcher() {
  const { earned, all, servers } = useAchievements();
  const toast = useToast();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (seen.current === null) {
      // the baseline waits for the first servers poll: before it the set
      // holds only the launcher's, and every per-server unlock would look new
      if (servers.length === 0) return;
      seen.current = earned;
      return;
    }
    for (const id of earned) {
      if (seen.current.has(id)) continue;
      const hit = all.get(id);
      if (!hit) continue;
      track(`achievement.unlock.${id}`);
      // 32, like every tile size a multiple of 4: whole device px at the 125 % zoom (30 is 37.5)
      toast(`${hit.achievement.name}${hit.server ? ` — ${hit.server.name}` : ''}`, 'achievement', <AchievementTile achievement={hit.achievement} earned size={32} />);
    }
    seen.current = earned;
  }, [earned, all, servers, toast]);
  return null;
}
