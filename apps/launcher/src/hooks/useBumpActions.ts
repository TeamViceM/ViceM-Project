import type { GameServer } from '../types/server';
import {
  BUMP_DAILY_BUDGET,
  bumpBlockReason,
  castBump,
  useBumps,
  useBumpBudget,
  withdrawBump,
  type BumpBlock,
  type BumpBudget,
  type BumpMap,
} from '../data/bumps';
import { usePlayedMap } from '../data/sessions';
import { track } from '../data/instrument';
import { useToast } from '../components/Toast';

/**
 * THE bump path — every bump button (rail row, detail block) funnels
 * through here, the way every join funnels through useJoin: the guard, the
 * store write and the feedback live in one place; surfaces pick a source
 * label and layer UI on the returned budget. A page-local copy of this is
 * exactly how the two played maps drifted — no surface grows one again.
 */
export function useBumpActions(source: string) {
  const toast = useToast();
  const mine = useBumps();
  const budget = useBumpBudget();
  const playedMap = usePlayedMap();

  /** Null when the button may be pressed; else the lock's reason. */
  const blockFor = (s: GameServer): BumpBlock | null =>
    bumpBlockReason(s, playedMap[s.id] !== undefined, budget.left);

  const cast = (s: GameServer): boolean => {
    if (blockFor(s)) return false;
    track(`${source}.cast`);
    const after = castBump(s.id);
    toast(`Bumped ${s.name} — ${after.left} of ${BUMP_DAILY_BUDGET} left today`);
    return true;
  };

  const withdraw = (s: GameServer): void => {
    track(`${source}.withdraw`);
    const after = withdrawBump(s.id);
    toast(`Bump withdrawn — ${after.left} of ${BUMP_DAILY_BUDGET} left today`);
  };

  return { mine, budget, blockFor, cast, withdraw };
}

export type BumpActions = ReturnType<typeof useBumpActions>;
export type { BumpBudget, BumpMap };
