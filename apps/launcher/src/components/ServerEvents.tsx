import type { GameServer, ServerEvent } from '../types/server';
import { eventEnd, fmtWhen, goingCount } from '../data/events';
import { EventWhen, RsvpButton } from './EventStrip';
import { GoingList } from './GoingList';

/** "Upcoming events" on the server card — the owner's events in their own
 *  home, right after the owner's highlights (the owner's voice in one place:
 *  what's inside, then what's on). Up to three, same toggle. */
export function ServerEvents({
  server,
  now,
  isGoing,
  onToggle,
  onJoin,
}: {
  server: GameServer;
  now: number;
  isGoing: (id: string) => boolean;
  onToggle: (e: ServerEvent) => void;
  onJoin: (s: GameServer) => void;
}) {
  const list = (server.events ?? []).filter((e) => eventEnd(e) > now).slice(0, 3);
  if (list.length === 0) return null;
  return (
    <div className="vm-events-block">
      <div className="vm-detail-label">Upcoming events</div>
      <div className="vm-ev-rows">
        {list.map((event) => {
          const live = fmtWhen(event, now).state === 'live';
          const mine = isGoing(event.id);
          const count = goingCount(event, mine);
          return (
            <div key={event.id} className={`vm-ev-row${live ? ' live' : ''}`}>
              <span className={`vm-microlabel vm-microlabel-${event.tag}`}>{event.tag}</span>
              <EventWhen event={event} now={now} />
              <span className="vm-ev-row-title">{event.title}</span>
              {count !== null && <GoingList event={event} count={count} mine={mine} pileSize={16} />}
              <RsvpButton mine={mine} live={live} onToggle={() => onToggle(event)} onJoin={() => onJoin(server)} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
