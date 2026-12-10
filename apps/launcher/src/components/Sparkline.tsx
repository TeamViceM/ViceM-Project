export function Sparkline({ data, width = 276, height = 44, label = 'player count trend' }: { data: number[]; width?: number; height?: number; label?: string }) {
  if (data.length < 2) return null;
  const max = Math.max(...data, 1);
  const stepX = width / (data.length - 1);
  const y = (v: number) => height - 3 - (v / max) * (height - 8);
  const points = data.map((v, i) => `${(i * stepX).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = data.length - 1;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <defs>
        <linearGradient id="vm-spark-stroke" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2ad4c4" />
          <stop offset="1" stopColor="#ff3d8a" />
        </linearGradient>
        <linearGradient id="vm-spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="rgba(255, 61, 138, 0.2)" />
          <stop offset="1" stopColor="rgba(255, 61, 138, 0)" />
        </linearGradient>
      </defs>
      <polygon points={`0,${height} ${points} ${width},${height}`} fill="url(#vm-spark-fill)" />
      <polyline
        points={points}
        fill="none"
        stroke="url(#vm-spark-stroke)"
        strokeWidth={1.6}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={last * stepX} cy={y(data[last])} r={2.6} fill="#ff3d8a" />
    </svg>
  );
}
