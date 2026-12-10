import type { KeyboardEvent, MouseEvent } from 'react';
import type { GameServer, ServerEvent } from '../types/server';
import { fmtWhen, orderEntries, type EventEntry } from '../data/events';
import { EventWhen } from './EventStrip';
import { Icon } from './Icon';
import { ServerAvatar } from './ServerAvatar';
import { openServerMenu } from './ServerMenu';

/**
 * "You're going" — the right rail's first slot when you have RSVPs, gone
 * when you don't (a new user still sees Latest news first). Up to three, the
 * strip's own ordering (live first, then soonest). A row says "going" with a
 * check in its top-right corner — never a second button squeezed into the
 * row — and the check is the withdraw toggle (it turns into an × on
 * hover); a live event shows Join there instead. Both text lines end in an
 * ellipsis short of that corner (the body's right padding), whatever the
 * title's length. The click target for the
 * reminder toast, which is text-only. The block carries `data-flip` so it
 * rises in and the rail glides under it (Home toggles through
 * withSmoothUpdate).
 */
export function GoingRail({
  entries,
  now,
  isGoing,
  onToggle,
  onJoin,
  onOpen,
}: {
  entries: EventEntry[];
  now: number;
  isGoing: (id: string) => boolean;
  onToggle: (e: ServerEvent) => void;
  onJoin: (s: GameServer) => void;
  onOpen: (id: string) => void;
}) {
  const going = entries.filter((x) => isGoing(x.event.id));
  const mine = orderEntries(
    going,
    new Set(going.map((x) => x.server.id)),
    now,
  ).slice(0, 3);
  if (mine.length === 0) return null;
  return (
    <div className="vm-going" data-flip="going-block">
      <div className="vm-section-head">
        <h2 className="vm-section-title">You're going</h2>
      </div>
      <div className="vm-rail-list">
        {mine.map(({ server, event }) => {
          const live = fmtWhen(event, now).state === 'live';
          const act = (run: () => void) => (e: MouseEvent | KeyboardEvent) => {
            e.stopPropagation(); // the row opens the server; the corner acts
            if ('key' in e) {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
            }
            run();
          };
          return (
            <button
              key={event.id}
              type="button"
              className={`vm-srv-card vm-going-row${live ? ' live' : ''}`}
              data-flip={`going-${event.id}`}
              onClick={() => onOpen(server.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                openServerMenu(server, e.clientX, e.clientY);
              }}
            >
              <ServerAvatar id={server.id} name={server.name} size={26} />
              {/* the rail rows' own divs (Home, Bumps): the name must be a
                  block to ellipsize — an inline span runs under the check */}
              <div className="vm-srv-card-body">
                <div className="vm-srv-card-name">{event.title}</div>
                <div className="vm-srv-card-meta">
                  <EventWhen event={event} now={now} /> · {server.name}
                </div>
              </div>
              {live ? (
                <span role="button" tabIndex={0} className="vm-btn vm-btn-primary vm-going-join" onClick={act(() => onJoin(server))} onKeyDown={act(() => onJoin(server))}>
                  Join
                </span>
              ) : (
                <span
                  role="button"
                  tabIndex={0}
                  className="vm-going-check"
                  title="You're going — click to withdraw"
                  onClick={act(() => onToggle(event))}
                  onKeyDown={act(() => onToggle(event))}
                >
                  <Icon name="check" size={12} />
                  <Icon name="x" size={12} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
