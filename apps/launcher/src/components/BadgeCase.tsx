import type { Badge } from '../types/badge';
import type { GameServer } from '../types/server';
import type { ServerProgress } from '../data/progression';
import { BadgeEmblem } from './BadgeEmblem';
import { CursorTip } from './CursorTip';
import { RoleBadge, type Role } from './RoleBadge';
import { ServerBadgeCard, type ServerHistory } from './ServerBadgeCard';
import { relWhen } from './ServerAbout';
import { useMe } from '../data/players';
import { usePlayedMap, useSessionCounts } from '../data/sessions';
import { useBumps } from '../data/bumps';
import { upcoming, useNow, useRsvps } from '../data/events';
import { useAttended } from '../data/attended';
import { useFavorites } from '../hooks/useFavorites';
import { serverById, useServers } from '../data/serverCache';
import { serverFraction, serverNext } from '../data/progression';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

/** How many server cards the case shows; the rest are named in one line. */
export const MAX_SERVER_CARDS = 12;

/** "Dec 6" — an event badge's date. */
const shortDate = (iso: string) =>
  Number.isNaN(Date.parse(iso)) ? '' : new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/**
 * The badge case — the profile's collection, by family: the Roles (the
 * ribbons), Servers (a CARD per server — its cover, its name, your level; a
 * hover turns it onto your history there), Events (a medal
 * and its date), and the long road — the launcher badges with the next tier
 * in plain words under each. A server the lists no longer show keeps its
 * coin (no name, no cover to show — its badge is still yours). The cards'
 * history is read from the stores on every render; nothing new is stored.
 */
export function BadgeCase({ badges, roles = [], byServer, onOpenServer }: { badges: Badge[]; roles?: Role[]; byServer?: Map<string, ServerProgress>; onOpenServer?: (id: string) => void }) {
  const servers = badges.filter((b) => b.family === 'server');
  const events = badges.filter((b) => b.family === 'event');
  const road = badges.filter((b) => b.family === 'launcher');
  // your history per server — the cards' backs
  const me = useMe();
  const counts = useSessionCounts();
  const played = usePlayedMap();
  const bumps = useBumps();
  const { rsvps } = useRsvps();
  const attended = useAttended();
  const isFavorite = useFavorites().isFavorite;
  const list = useServers();
  const now = useNow(30_000);
  const serverOf = (id: string): GameServer | undefined => serverById(id) ?? list.find((s) => s.id === id);
  const cards = servers.filter((b) => b.emblem.kind === 'server' && !!serverOf(b.emblem.serverId));
  const coins = servers.filter((b) => !cards.includes(b));
  const historyOf = (id: string): ServerHistory => {
    const xp = byServer?.get(id)?.xp ?? 0;
    const review = me.reviews.find((r) => r.serverId === id);
    return {
      ...serverNext(xp),
      fraction: serverFraction(xp),
      sessions: counts[id] ?? 0,
      last: played[id],
      favorite: isFavorite(id),
      bumped: bumps[id],
      review: review ? { up: review.up, hours: review.hours } : undefined,
      going: upcoming(list, now).filter((x) => x.server.id === id && rsvps[x.event.id]).map((x) => x.event.title),
      attended: Object.values(attended).filter((a) => a.serverId === id).length,
    };
  };
  return (
    <section className="vm-profile-sec vm-profile-panel vm-profile-badges">
      <h3 className="vm-detail-label">Badges</h3>
      {roles.length > 0 && (
        <div className="vm-badge-family">
          <div className="vm-badge-family-name">Roles</div>
          <div className="vm-badge-row">
            {roles.map((r) => (
              <span key={r} className="vm-badge-item">
                <RoleBadge role={r} size={20} />
                <span className="vm-badge-item-text">
                  <b>{r === 'staff' ? 'runs ViceM' : 'makes servers'}</b>
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
      {servers.length === 0 && <p className="vm-detail-desc">Your first session earns the first one.</p>}
      {cards.length > 0 && (
        <div className="vm-badge-family">
          <div className="vm-badge-family-name">Servers</div>
          <div className="vm-sbc-grid">
            {cards.slice(0, MAX_SERVER_CARDS).map((b) => {
              const id = b.emblem.kind === 'server' ? b.emblem.serverId : '';
              const s = serverOf(id);
              return s ? <ServerBadgeCard key={b.id} server={s} history={historyOf(id)} when={relWhen} onOpen={() => onOpenServer?.(id)} /> : null;
            })}
          </div>
          {cards.length > MAX_SERVER_CARDS && (
            <p className="vm-detail-desc vm-sbc-more">{cards.length - MAX_SERVER_CARDS} more under Your servers</p>
          )}
          {coins.length > 0 && (
            <div className="vm-badge-row vm-badge-row-coins">
              {coins.map((b) => (
                <CursorTip key={b.id} label={`${b.name} · level ${b.level}${b.next ? ` · ${b.next}` : ''}`}>
                  <BadgeEmblem badge={b} size={44} />
                </CursorTip>
              ))}
            </div>
          )}
        </div>
      )}
      {events.length > 0 && (
        <div className="vm-badge-family">
          <div className="vm-badge-family-name">Events</div>
          <div className="vm-badge-row">
            {events.map((b) => (
              <span key={b.id} className="vm-badge-item">
                <BadgeEmblem badge={b} size={44} />
                <span className="vm-badge-item-text">
                  <b>{b.name}</b>
                  <span>{b.at ? shortDate(b.at) : ''}</span>
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="vm-badge-family">
        <div className="vm-badge-family-name">The long road</div>
        <div className="vm-badge-row vm-badge-row-road">
          {road.map((b) => (
            <span key={b.id} className="vm-badge-item">
              <BadgeEmblem badge={b} size={44} />
              <span className="vm-badge-item-text">
                <b>
                  {b.name}
                  {b.level > 0 ? ` ${ROMAN[b.level]}` : ''}
                </b>
                <span>{b.next ?? 'Complete'}</span>
              </span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
