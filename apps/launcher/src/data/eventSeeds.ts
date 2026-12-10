import type { ServerEvent } from '../types/server';

/**
 * The event seeds — nine events across seven servers, hand-written to match
 * what the server seeds already claim about themselves (Ocean Drive's Friday
 * cruise, Keys Racing's season, Grassrivers' hurricane season, Kelly CnR's
 * heists, Vice City Nights' story arcs, Leonida Life's court — the one server
 * the seeds mark as played, so "yours first" shows on first load — and
 * downtown vice's next season). No apostrophes in the copy: these are
 * single-quoted.
 *
 * Nothing here runs in the app. The generator (scripts/gen-mock.py) dumps
 * this table into crates/vicem-core/src/mock/events.json, and the Rust brain
 * stamps the events around "now" per poll: the live / in-2h / tomorrow /
 * Friday states ARE the feature, and a static ISO date would be fiction the
 * moment the clock moved. The event IDS are stable strings, so your RSVPs
 * survive regeneration.
 */

interface Seed {
  id: string;
  serverId: string;
  title: string;
  blurb: string;
  tag: ServerEvent['tag'];
  /** minutes from now; negative = already started */
  at: number;
  /** how long it runs, in minutes */
  run: number;
  going: number;
}

export const SEEDS: Seed[] = [
  { id: 'ocean-drive-cruise', serverId: 'ocean-drive', title: 'Neon strip cruise night', blurb: 'Meet at the marina, roll out at 20:15. Custom cars welcome, stock tolerated.', tag: 'meetup', at: -20, run: 120, going: 42 },
  { id: 'keys-racing-finale', serverId: 'keys-racing', title: 'Season 3 finale — the decider', blurb: 'Grid of 24, stewards on, one race to settle the championship.', tag: 'race', at: 120, run: 60, going: 38 },
  { id: 'keys-racing-practice', serverId: 'keys-racing', title: 'Practice lobby — open grid', blurb: 'Free running all afternoon; telemetry on for everyone.', tag: 'race', at: 26 * 60, run: 180, going: 14 },
  { id: 'kelly-cnr-heist', serverId: 'kelly-cnr', title: 'Heist night: the Kelly County vault', blurb: 'Both sides sign up at the courthouse. The bounty board doubles.', tag: 'rp', at: 30 * 60, run: 120, going: 17 },
  { id: 'grassrivers-hurricane', serverId: 'grassrivers', title: 'Hurricane weekend — shelter build', blurb: 'A cat-3 rolls in Saturday. Bring planks, leave with a base.', tag: 'meetup', at: 42 * 60, run: 240, going: 21 },
  { id: 'vice-nights-arc', serverId: 'vice-nights', title: 'Story arc finale — the trial of Marcus Vale', blurb: 'Jury call at 20:00. Citizens sit the bench; the outcome sticks.', tag: 'rp', at: 3 * 1440, run: 150, going: 64 },
  { id: 'leonida-life-court', serverId: 'leonida-life', title: 'Court trials — jury call', blurb: 'Player judges, real cases. Whitelist members only on the bench.', tag: 'rp', at: 4 * 1440, run: 120, going: 29 },
  { id: 'vice-nights-hall', serverId: 'vice-nights', title: 'Open floor at city hall', blurb: 'Bring your gripes and your permits; the council answers.', tag: 'meetup', at: 5 * 1440, run: 90, going: 19 },
  { id: 'downtown-season', serverId: 'downtown-vice', title: 'Season 4 launch — the docks open', blurb: 'A new district, new plots. Applications close at midnight.', tag: 'update', at: 6 * 1440, run: 120, going: 88 },
];
