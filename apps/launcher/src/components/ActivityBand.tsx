/**
 * The server card's live activity band: the 12-point player history as a
 * chart with an area fill, plus now / peak / average and the trend over the
 * last few points. The hover card keeps the small Sparkline; this is the
 * in-depth reading.
 */
export function ActivityBand({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const W = 600;
  const H = 120;
  const max = Math.max(...data, 1);
  const now = data[data.length - 1];
  const peak = Math.max(...data);
  const avg = Math.round(data.reduce((a, b) => a + b, 0) / data.length);
  const back = data[Math.max(0, data.length - 4)];
  const delta = now - back;
  // a couple of players of drift is noise, not a trend
  const band = Math.max(2, max * 0.03);
  const trend = Math.abs(delta) < band ? 'flat' : delta > 0 ? 'rising' : 'falling';

  const stepX = W / (data.length - 1);
  const y = (v: number) => H - 8 - (v / max) * (H - 20);
  const pts = data.map((v, i) => `${(i * stepX).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const lastX = (data.length - 1) * stepX;

  return (
    <div className="vm-activity">
      <div className="vm-activity-stats">
        <div>
          <b>{now}</b>
          <span>online now</span>
        </div>
        <div>
          <b>{peak}</b>
          <span>24h peak</span>
        </div>
        <div>
          <b>{avg}</b>
          <span>average</span>
        </div>
        <span className={`vm-activity-trend ${trend}`}>
          {trend === 'rising' ? '▲' : trend === 'falling' ? '▼' : '■'} {trend}
        </span>
      </div>
      <svg className="vm-activity-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="player count over the last 24 hours">
        <defs>
          <linearGradient id="vm-act-stroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#2ad4c4" />
            <stop offset="1" stopColor="#ff3d8a" />
          </linearGradient>
          <linearGradient id="vm-act-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgba(255, 61, 138, 0.22)" />
            <stop offset="1" stopColor="rgba(255, 61, 138, 0)" />
          </linearGradient>
        </defs>
        {/* quarter gridlines — readable scale without axis chrome */}
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={y(max * f)} y2={y(max * f)} className="vm-activity-grid" />
        ))}
        <polygon points={`0,${H} ${pts} ${W},${H}`} fill="url(#vm-act-fill)" />
        <polyline points={pts} fill="none" stroke="url(#vm-act-stroke)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={lastX} cy={y(now)} r={3.4} fill="#ff3d8a" />
      </svg>
      <div className="vm-activity-axis">
        <span>24h ago</span>
        <span>12h</span>
        <span>now</span>
      </div>
    </div>
  );
}
