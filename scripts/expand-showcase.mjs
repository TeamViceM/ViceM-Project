// One-shot: give every mock server a real gallery (5–7 placeholder images,
// the owner's hero first) and owner-written highlights — injected into BOTH
// mock datasets (TS literal + Rust JSON) so they stay mirrored. Re-runnable:
// it strips its own previous injection first. Run from the repo root:
//   node scripts/expand-showcase.mjs
// Placeholder media provenance: public/showcase/README.md.

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const MAP = {
  'vice-nights': { images: ['gta6-t2', 'pic-2', 'pic-4', 'pic-8', 'pic-11', 'gta6-t1'], highlights: ['Player-driven economy with 140+ player-owned businesses', 'Serious RP enforced — in character at all times', 'Weekly story arcs run by the staff team', 'Custom phone, radio and streaming apps'] },
  'leonida-life': { images: ['gtav', 'pic-5', 'pic-6', 'pic-1', 'pic-9', 'pic-13', 'pic-3'], highlights: ['Careers, property and a living legal system', 'Housing market with mortgages and rentals', 'Court trials with player judges', 'Faction wars over turf and businesses'] },
  'ocean-drive': { images: ['pic-4', 'pic-5', 'pic-7', 'pic-10', 'pic-2'], highlights: ['Garage anywhere — spawn whatever you like', 'Neon strip cruise nights every Friday', 'Custom car meets with live DJ sets'] },
  'keys-racing': { images: ['pic-3', 'pic-4', 'gtav', 'pic-12', 'pic-6', 'pic-14'], highlights: ['Weekly ranked series with stewards', 'Practice lobbies open all day', 'Full telemetry and lap archives', 'Season championship with prizes'] },
  'port-gellhorn-milsim': { images: ['pic-13', 'pic-14', 'pic-8', 'pic-2', 'gta6-t1'], highlights: ['Structured ops out of Port Gellhorn', 'Attendance and comms discipline enforced', 'Ops-modset auto-installed on join', 'After-action reports after every operation'] },
  'ambrosia-dm': { images: ['pic-14', 'pic-7', 'pic-11', 'pic-3', 'pic-5', 'pic-9'], highlights: ['Rotating arena modes', 'Instant respawns, zero downtime', 'Ladder with seasonal resets'] },
  'vice-drift': { images: ['pic-6', 'pic-3', 'pic-12', 'pic-10', 'pic-1'], highlights: ['Tandem nights in the industrial districts', 'Deep tuning: 200+ parts per chassis', 'No-grip policy — strict', "Regulars' build showcase every month"] },
  grassrivers: { images: ['pic-1', 'pic-6', 'gta6-t2', 'pic-9', 'pic-14', 'pic-4'], highlights: ['PvE survival in the wetlands', 'Base building with decay', 'Hurricane season events', 'Scavenge economy with crafting'] },
  'kelly-cnr': { images: ['pic-2', 'pic-1', 'pic-8', 'pic-13', 'pic-7', 'pic-5'], highlights: ['Pull heists, dodge the KCPD', 'Level both sides of the law', 'Rotating heist targets', 'Bounty board for wanted players'] },
  'downtown-vice': { images: ['gta6-t1', 'pic-1', 'pic-2', 'pic-6', 'pic-10', 'pic-3', 'gtav'], highlights: ['Hardcore RP with character death', 'Player-run government and elections', 'Custom jobs: 80+ on the list', 'Whitelist applications reviewed weekly'] },
  'vice-shores': { images: ['pic-7', 'gta6-t2', 'pic-8', 'pic-4', 'pic-11'], highlights: ['Chill freeroam on the SA-SCL relay', 'Boat and plane meets', 'Zero rules except being cool'] },
  rockridge: { images: ['pic-5', 'pic-7', 'pic-9', 'pic-2', 'pic-13', 'pic-6'], highlights: ['Story-first RP, no grind', 'Small-community feel, big map', 'Monthly community events'] },
  'mount-kalaga': { images: ['pic-11', 'pic-12', 'pic-1', 'pic-8', 'pic-14'], highlights: ['Trail runs across Mount Kalaga', 'Camping and fishing systems', 'Off-road championships'] },
  'hafen-nights': { images: ['pic-5', 'pic-6', 'pic-3', 'pic-10', 'gta6-t1', 'pic-12'], highlights: ['Customs shows every Saturday', 'Dyno tuning and a parts market', 'Crew garages with shared storage'] },
  'neon-kart': { images: ['pic-2', 'pic-3', 'pic-9', 'pic-4', 'pic-13'], highlights: ['Kart leagues with live standings', 'Custom tracks: 30+ in rotation', 'Rubber-band-free racing'] },
  'grand-palm': { images: ['pic-9', 'pic-10', 'pic-6', 'pic-1', 'pic-7', 'pic-11'], highlights: ['Generous plot system', 'Community build contests', 'Beginner-friendly builder mentorship'] },
  'hamlet-trucking': { images: ['pic-8', 'pic-13', 'pic-4', 'pic-2', 'pic-5'], highlights: ['Long-haul contracts across Leonida', 'Player companies with fleets', 'Convoy nights every Thursday'] },
  'fight-club': { images: ['pic-12', 'pic-9', 'pic-14', 'pic-6', 'pic-3', 'pic-7'], highlights: ['Underground fight nights', 'Weight classes with rankings', 'No weapons, no excuses'] },
  crosstown: { images: ['pic-10', 'pic-11', 'pic-7', 'pic-1', 'gta6-t2'], highlights: ['Boulevard wars: turf and corners', 'Street-level RP with consequences', 'Weekly block parties'] },
  'hd-universe': { images: ['pic-3', 'pic-4', 'pic-12', 'pic-8', 'pic-5', 'gtav', 'pic-10'], highlights: ['Clean racing, zero contact', 'HD-modset tracks', 'Time-trial leaderboards'] },
};

const img = (n) => `/showcase/${n}.jpg`;

for (const [file, make, idPattern, strip] of [
  [
    'apps/launcher/src/data/mockServers.ts',
    (id, m) =>
      `showcase: { images: ${JSON.stringify(m.images.map(img))} }, highlights: ${JSON.stringify(m.highlights)}, `,
    (id) => `{ id: '${id}', `,
    /(showcase: \{[^}]*\}, )|(highlights: \[[^\]]*\], )/g,
  ],
  [
    'crates/vicem-core/src/mock_servers.json',
    (id, m) =>
      `"showcase": { "images": ${JSON.stringify(m.images.map(img))} }, "highlights": ${JSON.stringify(m.highlights)}, `,
    (id) => `{ "id": "${id}", `,
    /("showcase": \{[^}]*\}, )|("highlights": \[[^\]]*\], )/g,
  ],
]) {
  const path = join(root, file);
  let src = readFileSync(path, 'utf8');
  src = src.replace(strip, '');
  let n = 0;
  for (const [id, m] of Object.entries(MAP)) {
    const anchor = idPattern(id);
    if (!src.includes(anchor)) throw new Error(`anchor not found: ${anchor} in ${file}`);
    src = src.replace(anchor, `${anchor}${make(id, m)}`);
    n++;
  }
  writeFileSync(path, src);
  console.log(`${file}: injected ${n}`);
}
