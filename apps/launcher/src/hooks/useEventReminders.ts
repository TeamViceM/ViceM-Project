import { useEffect } from 'react';
import { useToast } from '../components/Toast';
import { REMIND_BEFORE, eventEnd, type EventEntry, type Rsvps } from '../data/events';
import { track } from '../data/instrument';

/**
 * The reminder: on every clock tick, for each event you are going to that has
 * not fired yet — inside the 15 minutes before its start → "starts in N min";
 * opened after the window but still live → "Live now" (once, so a launch
 * after the fact still tells you); already ended → nothing. `remindedAt` on
 * the RSVP record is the once-guard. The toast is text-only, so the rail's
 * "You're going" list is the click target.
 */
export function useEventReminders(entries: EventEntry[], now: number, rsvps: Rsvps, markReminded: (id: string) => void): void {
  const toast = useToast();
  useEffect(() => {
    for (const { server, event } of entries) {
      const r = rsvps[event.id];
      if (!r || r.remindedAt) continue;
      const starts = Date.parse(event.startsAt);
      if (starts > now && starts - now <= REMIND_BEFORE) {
        toast(`${event.title} starts in ${Math.max(1, Math.round((starts - now) / 60000))} min · ${server.name}`);
        markReminded(event.id);
        track('home.events.remind');
      } else if (starts <= now && eventEnd(event) > now) {
        toast(`Live now — ${event.title} · ${server.name}`);
        markReminded(event.id);
        track('home.events.remind');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, entries, rsvps]);
}
