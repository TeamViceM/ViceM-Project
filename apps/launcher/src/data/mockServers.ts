// The server seeds — the generator's source (scripts/gen-mock.py writes them
// to crates/vicem-core/src/mock/servers.json; the brain derives playerHistory
// itself). Keep both sides in sync (or change historyFor/history_for together).
// Steam-pattern fields (rating/hours/uptime/region/version/facts) follow the
// two-window + floors model.

import type { GameServer, NewsItem } from '../types/server';
import { SEED_ACHIEVEMENTS } from './mockAchievements';

/** Deterministic 12-point history from the server id — mirrors
 *  vicem-core::masterlist::history_for() so both sides agree. The last point
 *  IS the current count: a history ends at now from the first instant. */
function historyFor(id: string, players: number, maxPlayers: number): number[] {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pts: number[] = [];
  for (let i = 0; i < 12; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    const w = ((h >>> 16) & 0xff) / 255 - 0.5;
    pts.push(Math.max(0, Math.min(maxPlayers, Math.round(players + w * maxPlayers * 0.18))));
  }
  pts[pts.length - 1] = players;
  return pts;
}

// the mock set carries no showcase videos: the two clips it had were
// off-theme stock footage (flower macro / storybook forest) that took
// over the hero carousel while a slide was active. ShowcaseMedia's video
// path stays intact — real server media will bring videos back.
const RAW: Omit<GameServer, 'playerHistory'>[] = [
  { id: 'vice-nights', showcase: { images: ["/showcase/gta6-t2.jpg","/showcase/pic-2.jpg","/showcase/pic-4.jpg","/showcase/pic-8.jpg","/showcase/pic-11.jpg","/showcase/gta6-t1.jpg"] }, highlights: ["Player-driven economy with 140+ player-owned businesses","Serious RP enforced — in character at all times","Weekly story arcs run by the staff team","Custom phone, radio and streaming apps"], name: 'Vice City Nights', host: 'play.vicenights.net', port: 30120, players: 214, maxPlayers: 300, ping: 24, gamemode: 'roleplay', language: 'en', tags: ['whitelist', 'economy', 'serious'], description: 'Long-running serious RP in the heart of Vice. Player-driven economy, business ownership, and a strict whitelist.', downloadMb: 840, lastPlayed: '2026-11-23T19:42:00Z', rating: { recent: { pctPositive: 91, count: 214 }, all: { pctPositive: 87, count: 4820 }, label: 'excellent' }, hoursPlayed30d: 91830, uptime30d: 99.4, region: 'us_east', version: '3.7.2', updatedAt: '2026-11-18T10:00:00Z', facts: { whitelist: true, modpack: 'vnx-core', micRequired: true, ageRating: '18+' } },
  { id: 'leonida-life', showcase: { images: ["/showcase/gtav.jpg","/showcase/pic-5.jpg","/showcase/pic-6.jpg","/showcase/pic-1.jpg","/showcase/pic-9.jpg","/showcase/pic-13.jpg","/showcase/pic-3.jpg"] }, highlights: ["Careers, property and a living legal system","Housing market with mortgages and rentals","Court trials with player judges","Faction wars over turf and businesses"], name: 'Leonida Life', host: 'life.leonida.gg', port: 30120, players: 487, maxPlayers: 500, ping: 41, gamemode: 'roleplay', language: 'en', tags: ['whitelist', 'jobs', 'housing'], description: 'The biggest Leonida life server. Careers, property, and a living legal system.', downloadMb: 1240, lastPlayed: '2026-11-22T22:10:00Z', rating: { recent: { pctPositive: 88, count: 612 }, all: { pctPositive: 84, count: 15230 }, label: 'excellent' }, hoursPlayed30d: 240511, uptime30d: 99.8, region: 'us_east', version: '5.2.0', updatedAt: '2026-11-22T09:30:00Z', facts: { whitelist: true, modpack: 'life-v4', micRequired: true } },
  { id: 'ocean-drive', showcase: { images: ["/showcase/pic-4.jpg","/showcase/pic-5.jpg","/showcase/pic-7.jpg","/showcase/pic-10.jpg","/showcase/pic-2.jpg"] }, highlights: ["Garage anywhere — spawn whatever you like","Neon strip cruise nights every Friday","Custom car meets with live DJ sets"], name: 'Ocean Drive Freeroam', host: 'od.vicem.community', port: 30121, players: 96, maxPlayers: 200, ping: 18, gamemode: 'freeroam', language: 'en', tags: ['chill', 'custom-cars'], description: 'Cruise the neon strip. Garage anywhere, spawn what you like, zero rules except being cool.', downloadMb: 120, lastPlayed: '2026-11-18T21:00:00Z', rating: { recent: { pctPositive: 95, count: 89 }, all: { pctPositive: 96, count: 2401 }, label: 'excellent' }, hoursPlayed30d: 30122, bumps: { last24h: 3, last7d: 22 }, uptime30d: 98.9, region: 'us_west', version: '1.9.4', updatedAt: '2026-11-10T14:00:00Z', facts: { whitelist: false, micRequired: false } },
  { id: 'keys-racing', showcase: { images: ["/showcase/pic-3.jpg","/showcase/pic-4.jpg","/showcase/gtav.jpg","/showcase/pic-12.jpg","/showcase/pic-6.jpg","/showcase/pic-14.jpg"] }, highlights: ["Weekly ranked series with stewards","Practice lobbies open all day","Full telemetry and lap archives","Season championship with prizes"], name: 'Keys Racing League', host: 'racing.keys.gg', port: 30125, players: 58, maxPlayers: 64, ping: 55, gamemode: 'racing', language: 'en', tags: ['competitive', 'tournaments'], description: 'Weekly ranked series across the Keys. Proper grids, practice lobbies, and stewards.', downloadMb: 310, lastPlayed: '2026-11-21T20:05:00Z', rating: { recent: { pctPositive: 97, count: 586 }, all: { pctPositive: 95, count: 7214 }, label: 'legendary' }, hoursPlayed30d: 15540, bumps: { last24h: 2, last7d: 19 }, uptime30d: 99.9, region: 'us_east', version: '2.1.0', updatedAt: '2026-11-21T18:00:00Z', facts: { whitelist: true, micRequired: true } },
  { id: 'port-gellhorn-milsim', showcase: { images: ["/showcase/pic-13.jpg","/showcase/pic-14.jpg","/showcase/pic-8.jpg","/showcase/pic-2.jpg","/showcase/gta6-t1.jpg"] }, highlights: ["Structured ops out of Port Gellhorn","Attendance and comms discipline enforced","Ops-modset auto-installed on join","After-action reports after every operation"], name: 'Port Gellhorn MilSim', host: 'pg-milsim.ops', port: 30130, players: 44, maxPlayers: 80, ping: 88, gamemode: 'milsim', language: 'en', tags: ['tactical', 'voice-required'], description: 'Structured tactical operations out of Port Gellhorn. Attendance and comms discipline expected.', downloadMb: 2100, rating: { recent: { pctPositive: 93, count: 141 }, all: { pctPositive: 91, count: 3120 }, label: 'excellent' }, hoursPlayed30d: 21044, bumps: { last24h: 41, last7d: 230 }, uptime30d: 99.1, region: 'us_central', version: '4.0.1', updatedAt: '2026-11-05T08:00:00Z', facts: { whitelist: true, modpack: 'ops-modset', micRequired: true, ageRating: '18+' } },
  { id: 'ambrosia-dm', showcase: { images: ["/showcase/pic-14.jpg","/showcase/pic-7.jpg","/showcase/pic-11.jpg","/showcase/pic-3.jpg","/showcase/pic-5.jpg","/showcase/pic-9.jpg"] }, highlights: ["Rotating arena modes","Instant respawns, zero downtime","Ladder with seasonal resets"], name: 'Ambrosia Deathmatch', host: 'dm.ambrosia.fun', port: 30120, players: 31, maxPlayers: 64, ping: 33, gamemode: 'deathmatch', language: 'en', tags: ['casual', 'fast-respawn'], description: 'Drop in, shoot, repeat. Rotating arena modes with instant respawns.', downloadMb: 90, lastPlayed: '2026-11-20T23:30:00Z', rating: { recent: { pctPositive: 74, count: 96 }, all: { pctPositive: 71, count: 2840 }, label: 'good' }, hoursPlayed30d: 18700, bumps: { last24h: 9, last7d: 71 }, uptime30d: 97.8, region: 'us_west', version: '1.3.7', updatedAt: '2026-11-15T12:00:00Z', facts: { whitelist: false, micRequired: false } },
  { id: 'vice-drift', showcase: { images: ["/showcase/pic-6.jpg","/showcase/pic-3.jpg","/showcase/pic-12.jpg","/showcase/pic-10.jpg","/showcase/pic-1.jpg"] }, highlights: ["Tandem nights in the industrial districts","Deep tuning: 200+ parts per chassis","No-grip policy — strict","Regulars' build showcase every month"], name: 'Vice Underground Drift', host: 'drift.vice.gg', port: 30122, players: 72, maxPlayers: 100, ping: 27, gamemode: 'racing', language: 'en', tags: ['drift', 'tuning'], description: 'Tandem nights in the industrial districts. Deep tuning, tire smoke, a strict no-grip policy — and a regulars clique that flames your build before your first run is over.', downloadMb: 260, rating: { recent: { pctPositive: 63, count: 244 }, all: { pctPositive: 81, count: 5310 }, label: 'mixed' }, hoursPlayed30d: 42300, bumps: { last24h: 2, last7d: 13 }, uptime30d: 98.2, region: 'us_west', version: '2.6.3', updatedAt: '2026-11-19T20:00:00Z', facts: { whitelist: false, micRequired: false } },
  { id: 'grassrivers', showcase: { images: ["/showcase/pic-1.jpg","/showcase/pic-6.jpg","/showcase/gta6-t2.jpg","/showcase/pic-9.jpg","/showcase/pic-14.jpg","/showcase/pic-4.jpg"] }, highlights: ["PvE survival in the wetlands","Base building with decay","Hurricane season events","Scavenge economy with crafting"], name: 'Grassrivers Survival', host: 'survival.grassrivers.net', port: 30120, players: 119, maxPlayers: 128, ping: 66, gamemode: 'freeroam', language: 'en', tags: ['survival', 'pve'], description: 'PvE survival in the wetlands. Scavenge, build, and survive hurricane season.', downloadMb: 480, createdAt: '2026-08-30', rating: { recent: { pctPositive: 86, count: 178 }, all: { pctPositive: 83, count: 2210 }, label: 'excellent' }, hoursPlayed30d: 26011, bumps: { last24h: 4, last7d: 31 }, uptime30d: 96.5, region: 'us_east', version: '0.9.2', updatedAt: '2026-10-28T16:00:00Z', facts: { whitelist: false, micRequired: true } },
  { id: 'kelly-cnr', showcase: { images: ["/showcase/pic-2.jpg","/showcase/pic-1.jpg","/showcase/pic-8.jpg","/showcase/pic-13.jpg","/showcase/pic-7.jpg","/showcase/pic-5.jpg"] }, highlights: ["Pull heists, dodge the KCPD","Level both sides of the law","Rotating heist targets","Bounty board for wanted players"], name: 'Kelly County Cops & Robbers', host: 'cnr.kellycounty.us', port: 30124, players: 143, maxPlayers: 200, ping: 47, gamemode: 'deathmatch', language: 'en', tags: ['cops', 'heists'], description: 'Classic CnR: pull heists, dodge the KCPD, level up both sides of the law.', downloadMb: 350, rating: { recent: { pctPositive: 81, count: 402 }, all: { pctPositive: 79, count: 9104 }, label: 'excellent' }, hoursPlayed30d: 51230, uptime30d: 98.0, region: 'us_east', version: '3.3.0', updatedAt: '2026-11-12T11:00:00Z', facts: { whitelist: false, micRequired: false } },
  { id: 'mount-kalaga', showcase: { images: ["/showcase/pic-11.jpg","/showcase/pic-12.jpg","/showcase/pic-1.jpg","/showcase/pic-8.jpg","/showcase/pic-14.jpg"] }, highlights: ["Trail runs across Mount Kalaga","Camping and fishing systems","Off-road championships"], name: 'Mount Kalaga Adventure', host: 'kalaga.trail.gg', port: 30120, players: 37, maxPlayers: 100, ping: 74, gamemode: 'freeroam', language: 'en', tags: ['offroad', 'exploration'], description: 'Trail runs, recovery missions, and campfire hangouts in the Kalaga backcountry. The owner went quiet in October — the regulars keep the lights on, barely.', downloadMb: 210, createdAt: '2026-10-15', rating: { recent: { pctPositive: 34, count: 62 }, all: { pctPositive: 41, count: 141 }, label: 'rough' }, hoursPlayed30d: 4210, uptime30d: 94.2, region: 'us_west', version: '1.0.6', updatedAt: '2026-11-02T09:00:00Z', facts: { whitelist: false, micRequired: false } },
  { id: 'hafen-nights', showcase: { images: ["/showcase/pic-5.jpg","/showcase/pic-6.jpg","/showcase/pic-3.jpg","/showcase/pic-10.jpg","/showcase/gta6-t1.jpg","/showcase/pic-12.jpg"] }, highlights: ["Customs shows every Saturday","Dyno tuning and a parts market","Crew garages with shared storage"], name: 'Hafen Nights Customs', host: 'hafen.nights.gg', port: 30132, players: 63, maxPlayers: 96, ping: 44, gamemode: 'roleplay', language: 'de', tags: ['meets', 'cruise'], description: 'Wöchentliche Auto-Meets am Hafen: Cruising, Show-Builds, keine Whitelist.', downloadMb: 240, createdAt: '2026-10-28', hoursPlayed30d: 6800, bumps: { last24h: 26, last7d: 140 }, uptime30d: 97.2, region: 'eu_fra', version: '1.1.0', updatedAt: '2026-11-12T10:00:00Z', facts: { whitelist: false, micRequired: false } },
  { id: 'neon-kart', showcase: { images: ["/showcase/pic-2.jpg","/showcase/pic-3.jpg","/showcase/pic-9.jpg","/showcase/pic-4.jpg","/showcase/pic-13.jpg"] }, highlights: ["Kart leagues with live standings","Custom tracks: 30+ in rotation","Rubber-band-free racing"], name: 'Neon Turbo Kart', host: 'kart.neon.city', port: 30133, players: 45, maxPlayers: 60, ping: 26, gamemode: 'racing', language: 'en', tags: ['arcade', 'weekly'], description: 'Eight-lap arcade karting under the neon. Fresh track rotation every Friday — the lobby chat, sadly, never found its manners.', downloadMb: 95, createdAt: '2026-10-22', rating: { recent: { pctPositive: 27, count: 54 }, all: { pctPositive: 33, count: 61 }, label: 'rough' }, hoursPlayed30d: 5900, uptime30d: 96.8, region: 'us_east', version: '1.0.2', updatedAt: '2026-11-10T09:00:00Z', facts: { whitelist: false, micRequired: false } },
  { id: 'grand-palm', showcase: { images: ["/showcase/pic-9.jpg","/showcase/pic-10.jpg","/showcase/pic-6.jpg","/showcase/pic-1.jpg","/showcase/pic-7.jpg","/showcase/pic-11.jpg"] }, highlights: ["Generous plot system","Community build contests","Beginner-friendly builder mentorship"], name: 'Grand Palm Creative', host: 'creative.grandpalm.net', port: 30126, players: 28, maxPlayers: 64, ping: 30, gamemode: 'creative', language: 'en', tags: ['building', 'sandbox'], description: 'Plot-based building sandbox. Bring your Vice dream home to life with friends.', downloadMb: 540, createdAt: '2026-09-20', rating: { recent: { pctPositive: 92, count: 66 }, all: { pctPositive: 90, count: 940 }, label: 'excellent' }, hoursPlayed30d: 12870, bumps: { last24h: 6, last7d: 44 }, uptime30d: 99.0, region: 'eu_fra', version: '2.0.0', updatedAt: '2026-11-20T17:00:00Z', facts: { whitelist: true, micRequired: false } },
  { id: 'downtown-vice', showcase: { images: ["/showcase/gta6-t1.jpg","/showcase/pic-1.jpg","/showcase/pic-2.jpg","/showcase/pic-6.jpg","/showcase/pic-10.jpg","/showcase/pic-3.jpg","/showcase/gtav.jpg"] }, highlights: ["Hardcore RP with character death","Player-run government and elections","Custom jobs: 80+ on the list","Whitelist applications reviewed weekly"], name: 'Downtown Vice RP', host: 'rp.downtownvice.com', port: 30120, players: 489, maxPlayers: 500, ping: 52, gamemode: 'roleplay', language: 'en', tags: ['hardcore', 'whitelist'], description: 'Hardcore character-driven RP. Applications open monthly. The city does not forgive.', downloadMb: 3200, rating: { recent: { pctPositive: 96, count: 1120 }, all: { pctPositive: 94, count: 18340 }, label: 'legendary' }, hoursPlayed30d: 320400, uptime30d: 99.6, region: 'us_east', version: '7.1.3', updatedAt: '2026-11-23T08:00:00Z', facts: { whitelist: true, modpack: 'dv-hardcore', micRequired: true, ageRating: '18+' } },
  { id: 'hamlet-trucking', showcase: { images: ["/showcase/pic-8.jpg","/showcase/pic-13.jpg","/showcase/pic-4.jpg","/showcase/pic-2.jpg","/showcase/pic-5.jpg"] }, highlights: ["Long-haul contracts across Leonida","Player companies with fleets","Convoy nights every Thursday"], name: 'Hamlet Trucking Sim', host: 'truck.hamlet.jobs', port: 30128, players: 51, maxPlayers: 120, ping: 39, gamemode: 'freeroam', language: 'en', tags: ['jobs', 'relaxed'], description: 'Haul freight across Leonida. Own your rig, mind your routes, make your deliveries.', downloadMb: 160, rating: { recent: { pctPositive: 89, count: 74 }, all: { pctPositive: 86, count: 1180 }, label: 'excellent' }, hoursPlayed30d: 8900, bumps: { last24h: 5, last7d: 40 }, uptime30d: 99.3, region: 'eu_lon', version: '1.4.9', updatedAt: '2026-11-08T13:00:00Z', facts: { whitelist: false, micRequired: true } },
  { id: 'fight-club', showcase: { images: ["/showcase/pic-12.jpg","/showcase/pic-9.jpg","/showcase/pic-14.jpg","/showcase/pic-6.jpg","/showcase/pic-3.jpg","/showcase/pic-7.jpg"] }, highlights: ["Underground fight nights","Weight classes with rankings","No weapons, no excuses"], name: 'Leonida Fight Club', host: 'fc.leonida.gg', port: 30123, players: 22, maxPlayers: 32, ping: 35, gamemode: 'deathmatch', language: 'pt-br', tags: ['1v1', 'ranked'], description: 'Ranked unarmed and melee combat ladders. Luta livre welcome.', downloadMb: 70, rating: { recent: { pctPositive: 82, count: 155 }, all: { pctPositive: 80, count: 3010 }, label: 'excellent' }, hoursPlayed30d: 9600, bumps: { last24h: 7, last7d: 52 }, uptime30d: 97.0, region: 'sa_gru', version: '2.2.1', updatedAt: '2026-11-14T19:00:00Z', facts: { whitelist: false, micRequired: false } },
  { id: 'crosstown', showcase: { images: ["/showcase/pic-10.jpg","/showcase/pic-11.jpg","/showcase/pic-7.jpg","/showcase/pic-1.jpg","/showcase/gta6-t2.jpg"] }, highlights: ["Boulevard wars: turf and corners","Street-level RP with consequences","Weekly block parties"], name: 'Crosstown Boulevard Battles', host: 'crosstown.srv.br', port: 30120, players: 61, maxPlayers: 64, ping: 112, gamemode: 'deathmatch', language: 'pt-br', tags: ['tdm', 'clans'], description: 'Team deathmatch clan wars up and down the boulevard. The weeknight ladder imploded after the ranked reset — what remains is a feud, not a community.', downloadMb: 130, rating: { recent: { pctPositive: 14, count: 611 }, all: { pctPositive: 41, count: 4820 }, label: 'notorious' }, hoursPlayed30d: 14500, uptime30d: 95.4, region: 'sa_gru', version: '4.4.2', updatedAt: '2026-11-16T21:00:00Z', facts: { whitelist: false, micRequired: true } },
  { id: 'vice-shores', showcase: { images: ["/showcase/pic-7.jpg","/showcase/gta6-t2.jpg","/showcase/pic-8.jpg","/showcase/pic-4.jpg","/showcase/pic-11.jpg"] }, highlights: ["Chill freeroam on the SA-SCL relay","Boat and plane meets","Zero rules except being cool"], name: 'Vice Shores Freeroam', host: 'shores.vicem.community', port: 30129, players: 84, maxPlayers: 150, ping: 21, gamemode: 'freeroam', language: 'es', tags: ['latin', 'events'], description: 'Freeroam con eventos nocturnos: carreras ilegales, fiestas en la playa y más.', downloadMb: 180, createdAt: '2026-11-05', rating: { recent: { pctPositive: 94, count: 187 }, all: { pctPositive: 92, count: 2410 }, label: 'excellent' }, hoursPlayed30d: 17800, bumps: { last24h: 12, last7d: 96 }, uptime30d: 98.6, region: 'sa_scl', version: '1.2.0', updatedAt: '2026-11-17T22:00:00Z', facts: { whitelist: false, micRequired: false } },
  { id: 'rockridge', showcase: { images: ["/showcase/pic-5.jpg","/showcase/pic-7.jpg","/showcase/pic-9.jpg","/showcase/pic-2.jpg","/showcase/pic-13.jpg","/showcase/pic-6.jpg"] }, highlights: ["Story-first RP, no grind","Small-community feel, big map","Monthly community events"], name: 'Rockridge Roleplay', host: 'rockridge.rp', port: 30120, players: 167, maxPlayers: 250, ping: 58, gamemode: 'roleplay', language: 'es', tags: ['semi-serious', 'gangs'], description: 'RP semi-serio con foco en facciones: bandas, policía y prensa.', downloadMb: 620, rating: { recent: { pctPositive: 77, count: 129 }, all: { pctPositive: 75, count: 2040 }, label: 'good' }, hoursPlayed30d: 22400, bumps: { last24h: 19, last7d: 118 }, uptime30d: 96.9, region: 'eu_mad', version: '3.0.4', updatedAt: '2026-11-06T10:00:00Z', facts: { whitelist: true, micRequired: true } },
  { id: 'hd-universe', showcase: { images: ["/showcase/pic-3.jpg","/showcase/pic-4.jpg","/showcase/pic-12.jpg","/showcase/pic-8.jpg","/showcase/pic-5.jpg","/showcase/gtav.jpg","/showcase/pic-10.jpg"] }, highlights: ["Clean racing, zero contact","HD-modset tracks","Time-trial leaderboards"], name: 'HD Universe Racing', host: 'hdracing.fr', port: 30127, players: 49, maxPlayers: 64, ping: 96, gamemode: 'racing', language: 'fr', tags: ['gt-classic', 'weekly'], description: 'Circuits classiques et rencontres hebdomadaires. Le clan VRC contrôle tout — stewards partiaux, ambiance devenue franchement pourrie.', downloadMb: 290, lastPlayed: '2026-11-15T18:20:00Z', rating: { recent: { pctPositive: 18, count: 88 }, all: { pctPositive: 44, count: 2140 }, label: 'toxic' }, hoursPlayed30d: 7300, uptime30d: 97.5, region: 'eu_par', version: '2.8.0', updatedAt: '2026-10-30T15:00:00Z', facts: { whitelist: true, micRequired: true } },
];

export const MOCK_SERVERS: GameServer[] = RAW.map((r) => ({
  ...r,
  achievements: SEED_ACHIEVEMENTS[r.id], // owner-published, like highlights
  playerHistory: historyFor(r.id, r.players, r.maxPlayers),
}));

export const MOCK_NEWS: NewsItem[] = [
  {
    id: 'bumps',
    tag: 'devpost',
    title: 'Bumps: a nudge from the people who play there',
    date: '2026-11-26',
    deck: 'A vouch, not a verdict — three a day, live for three days, players only.',
    body: 'Bumps are the community\'s way to say "this deserves eyes now": only players can cast one, each lasts three days, and you get three a day.',
    author: 'the core devs',
    long: [
      'Ratings answer a slow question: is this server good? A bump answers a fast one: where should people be looking right now? The two are deliberately separate systems — a bump never moves a rating, a ranking or the podium.',
      'Only players can bump. A recorded session on a server unlocks the button, the same way it unlocks voting — a vouch from someone who has never been there is worth nothing.',
      'Bumps cost something. You get three a day and each one is live for 72 hours, which makes a bump a rate rather than a tally: regulars keep vouching for the servers they keep playing, and a server the crowd stopped vouching for slides off the rail on its own. Withdraw any time; the slot comes back.',
      'Bumps are for the under-served. Servers above the engagement ceiling cannot be bumped — they do not need the nudge — and neither can servers with a negative rating. The rail on Home is ranked by the last 24 hours, so it moves while you watch.',
    ],
  },
  {
    id: 'welcome',
    tag: 'announce',
    title: 'Welcome to ViceM',
    date: '2026-11-23',
    deck: 'The launcher for GTA VI multiplayer, built in the open.',
    body: 'The launcher for GTA VI multiplayer, built in the open. This pre-alpha ships the full interface running on mock data — every screen you can click today is the real UI.',
    author: 'the ViceM team',
    long: [
      'ViceM exists for one job: make GTA VI multiplayer installable. One launcher, one masterlist, one click from browsing a community to standing in it — no forum threads full of mirrored .zip files, no "disable your antivirus" guides, no five competing updaters overwriting each other.',
      'That job has two halves. The half you are looking at is the launcher itself: browse, judge, connect, stay informed. The other half — game detection, asset-pack downloads, process management — is the backend that slots in behind this same interface when the PC version of GTA VI exists.',
      'Today this is a pre-alpha running entirely on mock data. That is a feature of the process, not a disclaimer we are embarrassed by: the interface is the part that takes years to get right, so it gets built and judged first. Every screen you can click is the real component, wired to a simulated masterlist.',
      'A promise about honesty, because launchers are full of lies: player counts here are simulated and say so, ratings obey minimum-count floors (you will never see "100% positive" off two votes), and nothing on the front page is paid placement. Featured rows are labeled editorial picks. If we ever run actual advertising, it will look like advertising.',
      'Welcome aboard. Watch this page — everything gets posted here first.',
    ],
  },
  {
    id: 'launch-plan',
    tag: 'devpost',
    title: 'The launch-day plan',
    date: '2026-11-23',
    deck: 'UI-first, so launch day is a backend swap — not a from-scratch scramble.',
    body: "We're building UI-first so that when GTA VI lands on PC, the technical side slots into existing interfaces instead of a from-scratch scramble. Game detection, the updater, and the vicem:// protocol are all scaffolded for that day.",
    author: 'the core devs',
    long: [
      'GTA VI ships to consoles first. The PC date is unknown, and we are treating that as runway rather than a wall — the scarce resource on launch day is never ideas, it is integration time.',
      'The whole interface talks to a single DataSource seam. Today its mock implementation simulates a masterlist; tomorrow a Tauri-backed implementation calls vicem-core commands, and no component will know the difference. Game detection, the updater, and the vicem:// deep-link protocol are scaffolded behind the same line.',
      'So PC launch day is a swap, not a scramble: point install detection at the real thing, flip the masterlist live, ship the same UI you have been clicking for months.',
      'One line we will not cross early: nothing touches game files while there is no official position on modifications. Until then, ViceM reads metadata only — versions, manifests, counts. The join button rehearses its full state machine against a mock so the real one is a drop-in, not a rewrite.',
    ],
  },
  {
    id: '0-1-0',
    tag: 'patch',
    title: 'Pre-alpha 0.1.0',
    date: '2026-11-23',
    deck: 'First scaffold: every screen of the launcher, running on the mock masterlist.',
    body: 'First scaffold: Home, Servers (discover/favorites/history + detail pane), Direct Connect, Settings, first-run wizard, splash, and the mock masterlist with live player counts.',
    author: 'the ViceM team',
    long: [
      'What shipped: Home, Servers with the discover/favorites/history tabs and the detail pane, Direct Connect, Settings, the first-run wizard, the splash, and the mock masterlist underneath it all.',
      'The mock breathes: player counts and ping drift every few seconds so the launcher feels alive before a real masterlist exists. It is labeled as simulation everywhere it shows up.',
      'Known gaps, stated plainly: nothing persists beyond your settings, and joining does not connect you to anything — though the join flow runs its complete state chain (resolving, downloading, validating, launching) so the real backend inherits a finished flow rather than a stub.',
      'Next up, in rough order: the announcements page you are reading right now, hover-card parity across every row, and the first pass of masterlist filtering built to survive contact with a real API.',
    ],
  },
  {
    id: 'no-paid-placement',
    tag: 'announce',
    title: 'Masterlist policy: no paid placement',
    date: '2026-11-21',
    deck: 'Ranking is earned. Featured rows are labeled editorial picks — never sold.',
    body: 'No server can buy a position in ViceM. Not the default sort, not a category, not the front page. Ranking is earned through engagement and session votes; featured rows are labeled editorial picks.',
    author: 'the ViceM team',
    long: [
      'No server can buy a position in ViceM. Not the default sort, not a category, not the front page. This is policy before it is code, because retro-fitting integrity onto a marketplace is how marketplaces die.',
      'What ranks servers: engagement (hours played across everyone, last thirty days) and session votes. Player count rewards being full; hours reward being loved. The leaderboard lets you switch the metric and see the difference — the podium is earned, not leased.',
      'Featured rows are staff picks, and they say so — "curated, not paid" is printed under the heading. If promotion is ever sold, it will be a clearly labeled slot that never shares a surface with ranked results. Disguised advertising is a trust breach, and trust is the only currency a masterlist has.',
      'New listings get a baseline-exposure guarantee through the fairness queue, so the chart cannot be locked in perpetuity by whoever arrived first. Discovery is a rotating duty, not a permanent property.',
      'Enforcement: vote manipulation, inflated player counts, or misrepresenting a modpack gets a listing delisted. One strike policy while small, published process once it is not.',
    ],
  },
  {
    id: 'rating-floors',
    tag: 'devpost',
    title: "Why you'll never see '100% positive' from two votes",
    date: '2026-11-19',
    deck: 'Minimum vote counts, two windows, session-weighted ballots.',
    body: 'Below fifty votes a server is simply "not yet rated" — floors stop small samples from wearing big labels. Legendary needs 95% at 500+ votes. Ratings carry a 30-day window and an all-time window, and votes are weighted per play session.',
    author: 'the core devs',
    long: [
      'A server with two votes and two positive sessions is not "100% positive". It is unrated. Below fifty votes, ViceM says exactly that — small samples do not get to wear big labels.',
      'The floors: legendary requires 95% positive at five hundred votes or more, excellent starts at 80%, and the grades step down through mixed and rough from there. The percentages are useless without the counts behind them, so the counts are always shown next to the label.',
      'Every rating carries two windows: the last thirty days and all-time. A server that earned its halo in year one and rotted since will show its recent grade first — you see what you are actually joining, not what it used to be.',
      'Votes are session-weighted: one ballot per play session, tied to time actually played. Bought accounts get expensive fast, and a coordinated bombing campaign has to actually play the game to land.',
      'The vocabulary — Overwhelmingly Positive, Very Positive, Mixed — is borrowed from the store you already read these labels on, so none of it needs explaining. Familiar language, our thresholds, no surprises.',
    ],
  },
];
