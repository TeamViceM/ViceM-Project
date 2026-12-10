/** Two-letter gradient tile, deterministic per server id — no icon assets
 *  needed until servers ship real artwork through the masterlist. */

const PALETTES: readonly [string, string][] = [
  ['#FF3D8A', '#FF9E4A'],
  ['#2AD4C4', '#4E7CFF'],
  ['#B26BFF', '#FF3D8A'],
  ['#FFB454', '#FF5C7A'],
  ['#3EE6A0', '#2AD4C4'],
  ['#FF6A3D', '#B26BFF'],
];

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** Gradient pair for a server id — shared by the avatar and the detail-pane
 *  banner strip (generated fallback until servers ship real art kits). */
export function paletteFor(id: string): [string, string] {
  return PALETTES[hash(id) % PALETTES.length];
}

export function ServerAvatar({ name, id, size = 36 }: { name: string; id: string; size?: number }) {
  const [a, b] = PALETTES[hash(id) % PALETTES.length];
  const letters = name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <div
      className="vm-avatar"
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${a}, ${b})`, fontSize: Math.round(size * 0.34) }}
    >
      {letters}
    </div>
  );
}
