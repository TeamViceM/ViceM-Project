import { useMemo, useState } from 'react';
import type { GameServer } from '../types/server';
import { Icon } from './Icon';
import { paletteFor } from './ServerAvatar';
import { openServerMenu } from './ServerMenu';
import { track } from '../data/instrument';

/**
 * Top-communities leaderboard — a ranked LIST, not a card shelf: trophies
 * carry the rank (gold #1 bigger + highlighted, silver/bronze, then plain
 * small ones), and the metric pills re-rank live by what we actually
 * measure: engagement (hours), activity (players online), rating (session
 * votes). Hover swaps the sub-line for the server's description.
 */

type LbMetric = 'hours' | 'players' | 'rating';

const METRICS: { key: LbMetric; label: string }[] = [
  { key: 'hours', label: 'engagement' },
  { key: 'players', label: 'activity' },
  { key: 'rating', label: 'rating' },
];

function rankValue(s: GameServer, m: LbMetric): number {
  if (m === 'players') return s.players;
  if (m === 'rating') {
    if (!s.rating) return -1;
    // below the 50-vote floor the score sinks — floors apply to ranks too
    return s.rating.recent.count >= 50 ? s.rating.recent.pctPositive : -0.5;
  }
  return s.hoursPlayed30d;
}

function metricValue(s: GameServer, m: LbMetric): { main: string; label: string } {
  if (m === 'players') return { main: String(s.players), label: 'online now' };
  if (m === 'rating') {
    return s.rating
      ? { main: `${s.rating.recent.pctPositive}%`, label: `positive · ${s.rating.recent.count} votes` }
      : { main: '—', label: 'not yet rated' };
  }
  return { main: `${(s.hoursPlayed30d / 1000).toFixed(1)}k`, label: 'hours · 30 days' };
}

function LeaderboardRow({
  s,
  rank,
  metric,
  onOpen,
}: {
  s: GameServer;
  rank: number;
  metric: LbMetric;
  onOpen: () => void;
}) {
  const [hover, setHover] = useState(false);
  const [a, b] = paletteFor(s.id);
  const medal = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'plain';
  const value = metricValue(s, metric);

  return (
    <button
      type="button"
      className={`vm-lb-row${rank === 1 ? ' first' : ''}`}
      onClick={onOpen}
      onContextMenu={(e) => {
        e.preventDefault();
        openServerMenu(s, e.clientX, e.clientY);
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <span className={`vm-lb-medal ${medal}`}>
        <Icon name="trophy" size={rank === 1 ? 26 : rank <= 3 ? 19 : 13} />
      </span>
      <span className="vm-lb-thumb" style={{ background: `linear-gradient(115deg, ${a}, ${b})` }}>
        {s.showcase?.images[0] && <img src={s.showcase.images[0]} alt="" decoding="async" />}
      </span>
      <span className="vm-lb-body">
        <span className="vm-lb-name">{s.name}</span>
        <span className={`vm-lb-sub${hover ? ' desc' : ''}`}>
          {hover ? s.description : [s.host, s.region].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="vm-lb-live">
        <i className="vm-dot-live" />
        {s.players} online
      </span>
      {s.rating && (
        <span className={`vm-microlabel vm-microlabel-${s.rating.label}`}>{s.rating.label}</span>
      )}
      <span className="vm-lb-value">
        <b>{value.main}</b>
        <span>{value.label}</span>
      </span>
    </button>
  );
}

export function Leaderboard({ servers, onOpen }: { servers: GameServer[]; onOpen: (id: string) => void }) {
  const [metric, setMetric] = useState<LbMetric>('hours');

  const ranked = useMemo(
    () => [...servers].sort((x, y) => rankValue(y, metric) - rankValue(x, metric)),
    [servers, metric],
  );

  return (
    <>
      <div className="vm-lb-metrics">
        {METRICS.map((m) => (
          <button
            key={m.key}
            type="button"
            className={`vm-lb-metric${metric === m.key ? ' on' : ''}`}
            onClick={() => {
              track(`home.top.metric.${m.key}`);
              setMetric(m.key);
            }}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="vm-lb">
        {ranked.slice(0, 6).map((s, i) => (
          <LeaderboardRow key={s.id} s={s} rank={i + 1} metric={metric} onOpen={() => onOpen(s.id)} />
        ))}
      </div>
    </>
  );
}
