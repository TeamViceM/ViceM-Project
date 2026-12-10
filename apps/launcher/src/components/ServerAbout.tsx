import type { GameServer } from '../types/server';
import { regionInfo } from '../data/regions';
import { Icon } from './Icon';
import { JoinGlyph } from './JoinGlyph';
import { useProgression } from '../data/progression';
import { BadgeEmblem } from './BadgeEmblem';

/**
 * The server card's "about" extras: the owner's feature bullets, the entry
 * rules as labelled rows (facts were loose chips in the narrow pane), and
 * the player's own history on this server with a jump back in.
 */

export function Highlights({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <div className="vm-detail-label">What&apos;s inside · by the owner</div>
      <ul className="vm-highlights">
        {items.slice(0, 8).map((h) => (
          <li key={h}>
            <Icon name="check" size={12} />
            {h}
          </li>
        ))}
      </ul>
    </div>
  );
}

type Tone = 'req' | 'ok' | 'info';

export function RulesRows({ server }: { server: GameServer }) {
  const region = regionInfo(server.region);
  const rows: [string, string, Tone][] = [
    ['Whitelist', server.facts.whitelist ? 'Required — apply first' : 'Open to everyone', server.facts.whitelist ? 'req' : 'ok'],
    ['Microphone', server.facts.micRequired ? 'Required' : 'Optional', server.facts.micRequired ? 'req' : 'ok'],
    ['Modpack', server.facts.modpack ? server.facts.modpack : 'Vanilla', server.facts.modpack ? 'info' : 'ok'],
    ['Age rating', server.facts.ageRating ?? 'All ages', server.facts.ageRating ? 'info' : 'ok'],
    ['Language', server.language.toUpperCase(), 'info'],
    // no region yet (a listed-but-unqueried server): the row keeps its label and says —
    ['Region · relay', server.region ? `${region?.location ?? server.region} · ${region?.operator ?? 'unknown relay'}` : '—', 'info'],
    ['Version', `${server.version} · updated ${server.updatedAt.slice(5, 10).replace('-', '/')}`, 'info'],
  ];
  return (
    <div>
      <div className="vm-detail-label">Rules &amp; requirements</div>
      <dl className="vm-rules">
        {rows.map(([label, value, tone]) => (
          <div key={label} className={`vm-rule ${tone}`}>
            <dt>{label}</dt>
            <dd>
              {tone === 'req' && <Icon name="alert" size={12} />}
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** "today" / "yesterday" / "3 days ago" — the profile page prints it too. */
export function relWhen(iso: string): string {
  const days = Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** `lastPlayed` is the merged stamp (your real sessions over the mock's
 *  seed); `sessions` counts real joins only, so a seeded stamp shows the
 *  date without a count. */
export function HistoryBlock({
  server,
  lastPlayed,
  sessions,
  onJoin,
}: {
  server: GameServer;
  lastPlayed?: string;
  sessions: number;
  onJoin: (s: GameServer) => void;
}) {
  // your level here — the server badge's level, with what is left to the next
  const progression = useProgression();
  const here = progression.byServer.get(server.id);
  const badge = progression.badges.find((b) => b.id === `server:${server.id}`);
  return (
    <div>
      <div className="vm-detail-label">Your history</div>
      {lastPlayed ? (
        <div className="vm-history">
          <div className="vm-history-stats">
            <div>
              <b>{relWhen(lastPlayed)}</b>
              <span>last joined</span>
            </div>
            {sessions > 0 && (
              <div>
                <b>{sessions}</b>
                <span>{sessions === 1 ? 'session' : 'sessions'}</span>
              </div>
            )}
          </div>
          {here && badge && (
            <div className="vm-history-level">
              <BadgeEmblem badge={badge} size={32} />
              <span>{here.need > 0 ? `Level ${here.level} here · ${here.need} XP to level ${here.level + 1}` : `Level ${here.level} here — the top`}</span>
            </div>
          )}
          <button type="button" className="vm-btn vm-btn-ghost vm-joinhost" onClick={() => onJoin(server)}>
            <JoinGlyph /> Jump back in
          </button>
        </div>
      ) : (
        <p className="vm-detail-desc">You haven&apos;t joined this server yet — one session unlocks rating and bumps.</p>
      )}
    </div>
  );
}
