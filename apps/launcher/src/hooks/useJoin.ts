import type { GameServer } from '../types/server';
import { recordJoin } from '../data/sessions';
import { track } from '../data/instrument';
import { useToast } from '../components/Toast';

/**
 * THE join path — one function every join button in the app funnels
 * through: storefront cards, the carousel, jump-back-in chips, server
 * rows, the detail dock, the right-click menu. The guard, the session
 * record and the feedback
 * live HERE; pages pick a source label for instrumentation and layer
 * their own UI on top of the returned boolean (Home's cards just fire
 * and forget, Servers runs its rehearsal dock when this returns true).
 *
 * A page-local copy of this logic is exactly how the "Continue slide
 * vanished" bug was born — a join path that recorded sessions its own
 * way while the showcase logic assumed another. No page grows a second
 * copy again.
 *
 * Returns false when the join was refused (server full — the toast says
 * so from any page, no matter which button was clicked); true means the
 * session is recorded and the mock connect is considered under way.
 */
export function useJoin(source: string) {
  const toast = useToast();
  return (s: GameServer): boolean => {
    track(`${source}.join`);
    // full is full — one refusal copy everywhere
    if (s.players >= s.maxPlayers) {
      track(`${source}.join.full`);
      toast(`${s.name} is full — try again when a spot opens`, 'error');
      return false;
    }
    // record the session NOW, not on completion — a join that registers
    // nowhere breaks Continue, the jump bar and the history tab. The
    // store notifies every subscribed surface on every page.
    recordJoin(s.id);
    toast(`Connecting to ${s.name} — backend pending (mock)`, 'pending');
    return true;
  };
}
