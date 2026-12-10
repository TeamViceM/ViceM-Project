//! The masterlist service — the launcher's one brain.
//!
//! Today its backend is a simulation: the same activity model the UI's TS
//! mock ran (populations breathing around a base, surges, bumps that land and
//! fade, event going counts that creep, presence that drifts), over a seed
//! GENERATED from the TS seeds (`scripts/gen-mock.py` → `mock/*.json`), so both
//! sides share one truth by construction. Tomorrow the real ViceM masterlist
//! client implements this same trait; the dev server (`vicem-masterlist`) and
//! the Tauri shell are two hosts of one service.
//!
//! `servers()` stamps events around `now + offset` and the owner from the
//! roster, exactly as the UI expects the record. Liveness is judged on the
//! REAL clock; the offset only slides stamps (the events checks rely on it).
//! Randomness is seeded (xorshift64*): a run is reproducible, and no check
//! depends on a roll.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use crate::{BumpStats, EventTag, GameServer, NewsItem, Player, PlayerRef, Presence, ServerEvent, ServerPost};

/// How much of a surge's crowd stays after it ends (the rest filter back
/// out over the following ticks via mean reversion).
const RETENTION: f32 = 0.25;
/// How fast a server's level eases back to its steady state, per tick (a
/// half-life of ~35 ticks ≈ 2.5 min). The TS mock never needed this — it died
/// with the page; the brain lives for a session, and without the ease the
/// idle walk drifts loose of the seed while every surge's quarter ratchets
/// the level up: within fifteen minutes the list sat pinned at its caps.
const BASE_EASE: f32 = 0.02;
/// The going count's ceiling, as a multiple of its seed. Events are stamped
/// around "now" forever, so the soon ones would creep all session.
const GOING_CAP: u32 = 3;
/// Chance per tick that an idle server catches fire (stream, event, weekend
/// crowd). 20 servers × 1.2 % ≈ one new surge somewhere every ~17 s.
const SURGE_CHANCE: f32 = 0.012;
/// Presence drift, per tick. (The TS mock moved friends faster; the service
/// knows no friends, so everyone drifts at the full rate.)
const PRESENCE_MOVE: f32 = 0.010;
const PRESENCE_OFFLINE: f32 = 0.004;
const PRESENCE_ONLINE: f32 = 0.012;
/// How long a forced presence (the check handle's set_presence) holds.
const PIN_MS: u64 = 60_000;
/// A tick, in ms — the events checks convert remaining time into ticks.
pub const TICK_MS: i64 = 4000;
pub const HOUR_MS: i64 = 3600_000;
pub const DAY_MS: i64 = 86_400_000;

/// The mock's network: a filter query's probes (the masterlist's answer,
/// then each server's first answer) land across this window after the open;
/// a re-probe is a round trip. Deterministic by id, so a run is reproducible.
const PROBE_MIN_MS: i64 = 40;
const PROBE_SPREAD_MS: i64 = 1100;
const REPROBE_MIN_MS: i64 = 10;
const REPROBE_SPREAD_MS: i64 = 110;
/// How long a pass may take before it ends without its stragglers (a query
/// may set its own; every mock server answers well inside this one).
pub const QUERY_DEADLINE_MS: u64 = 2500;
/// A query nobody closed (a tab that died) is dropped after this.
const QUERY_TTL_MS: i64 = 600_000;

/// What the UI asks the masterlist for — the server-browser request
/// (transfer map §7). A query is OPENED, READ in increments as servers
/// answer, and CLOSED; the one-shot `servers()` is the convenience built
/// beside it.
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ServerQuery {
    /// Free text over the name, host and tags; empty = everything.
    pub filter: String,
    /// 0 = no cap.
    pub limit: u32,
    /// How long the probes may take before the pass ends, in ms; 0 = the
    /// service's default. A server that has not answered by then is never
    /// counted — the pass is over, with or without it.
    pub deadline_ms: u64,
    /// Re-probe exactly these — a refresh of the rows in view. Empty = the
    /// masterlist's whole answer to the filter.
    pub ids: Vec<String>,
}

/// One read of an open query.
#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryBatch {
    /// The servers that answered since the cursor, in answer order.
    pub servers: Vec<GameServer>,
    /// What to pass back next.
    pub cursor: usize,
    /// How many of the scope have answered so far.
    pub answered: usize,
    /// The scope's size.
    pub total: usize,
    /// Everyone answered — or the deadline passed.
    pub done: bool,
}

/// The trait every host — the dev server, the Tauri shell, tomorrow the real
/// client — exposes. Errors are strings: they cross a wire to the UI.
pub trait Masterlist: Send + Sync {
    fn servers(&self) -> Result<Vec<GameServer>, String>;
    fn news(&self) -> Result<Vec<NewsItem>, String>;
    /// The record behind a player reference. None = unknown ('me' is local
    /// to the UI; it never asks for itself).
    fn player(&self, id: &str) -> Result<Option<Player>, String>;
    /// Who is where right now; ids it doesn't know are simply absent.
    fn presence(&self, ids: &[String]) -> Result<Vec<Presence>, String>;
    /// Open a query and return its id: read it with `poll_query` until
    /// `done`, then `close_query` (or earlier — the cancel).
    fn open_query(&self, q: ServerQuery) -> Result<u64, String>;
    /// What answered since the cursor.
    fn poll_query(&self, id: u64, cursor: usize) -> Result<QueryBatch, String>;
    /// Cancel: in-flight probes are dropped; a later read is an error.
    fn close_query(&self, id: u64) -> Result<(), String>;
    /// Measure one server's ping now (None = unknown id) — per server, on
    /// demand, not baked into the bulk read.
    fn ping_server(&self, id: &str) -> Result<Option<u16>, String>;
}

/// Deterministic 12-point player-count history derived from the server id.
/// Mirrors `historyFor()` in the TS mock so both sides agree without sharing
/// data files — change one, change both (noted in docs/DESIGN.md). The last
/// point IS the current count: a history ends at "now" from the first instant,
/// not from the first tick.
fn history_for(id: &str, players: u32, max_players: u32) -> Vec<u32> {
    let mut h: u32 = id
        .bytes()
        .fold(0u32, |a, b| a.wrapping_mul(31).wrapping_add(b as u32));
    let mut pts: Vec<u32> = (0..12)
        .map(|_| {
            h = h.wrapping_mul(1103515245).wrapping_add(12345);
            let w = (((h >> 16) & 0xff) as f32) / 255.0 - 0.5;
            (players as f32 + w * max_players as f32 * 0.18)
                .round()
                .clamp(0.0, max_players as f32) as u32
        })
        .collect();
    if let Some(last) = pts.last_mut() {
        *last = players;
    }
    pts
}

/// The same hash the TS side uses (h × 31 + byte, u32 wrapping) — owners,
/// palettes and attendees must agree across the wire.
fn hash(s: &str) -> u32 {
    s.bytes().fold(0u32, |a, b| a.wrapping_mul(31).wrapping_add(b as u32))
}

/// xorshift64* — seeded, so a run is reproducible. Replaces Math.random.
pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64) -> Self {
        Rng(seed | 1) // zero is a fixed point
    }
    /// Uniform in [0, 1).
    pub fn next_f32(&mut self) -> f32 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        ((x.wrapping_mul(0x2545_F491_4F6C_DD1D) >> 11) as f32) / ((1u64 << 53) as f32)
    }
}

struct Surge {
    /// players gained per tick while the surge is live
    rate: u32,
    /// ticks remaining
    ticks_left: u32,
    /// a LIVE event's surge: it ends when the event does, even if the clock
    /// slid past the event's end before its ticks ran out
    live: bool,
}

/// One event seed as the generator dumps it (mock/events.json).
#[derive(Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct EventSeed {
    id: String,
    server_id: String,
    title: String,
    blurb: Option<String>,
    tag: EventTag,
    /// minutes from now; negative = already started
    at: i64,
    /// how long it runs, in minutes
    run: i64,
    going: u32,
}

/// One post seed as the generator dumps it (mock/posts.json) — a server
/// owner's post, days back from this start.
#[derive(Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PostSeed {
    server_id: String,
    id: String,
    tag: String,
    title: String,
    deck: String,
    body: Vec<String>,
    days_ago: f64,
}

/// A flattened event — the events checks' shape (`GET /v1/dev/events`).
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FlatEvent {
    pub id: String,
    pub server_id: String,
    pub title: String,
    pub tag: EventTag,
    pub starts_at: String,
    pub ends_at: Option<String>,
    pub going: Option<u32>,
    pub going_players: Option<Vec<PlayerRef>>,
}

/// A server's live population read (`GET /v1/dev/events/players/:id`).
#[derive(Clone, serde::Serialize)]
pub struct Population {
    pub players: u32,
    pub history: Vec<u32>,
}

#[derive(Clone)]
struct PresenceEntry {
    server_id: String,
    since: String,
}

/// One open query on the mock's network: its scope as a schedule — each
/// server with the ms after the open it answers at, sorted by answer time —
/// so a read is a pure function of the elapsed time.
struct Query {
    scope: Vec<(String, i64)>,
    opened_ms: i64,
    deadline_ms: u64,
}

#[derive(Default)]
struct Queries {
    next: u64,
    open: HashMap<u64, Query>,
}

pub struct MasterlistService {
    /// the seed the service was started with — `reset()` starts over from it
    seed: u64,
    rng: Rng,
    servers: Vec<GameServer>,
    news: Vec<NewsItem>,
    /// the owners' posts per server id, stamped at the start, newest first
    posts: HashMap<String, Vec<ServerPost>>,
    events: Vec<EventSeed>,
    roster: Vec<Player>,
    /// the seed's population — the steady state each server eases back to
    steady: HashMap<String, u32>,
    /// the level the population reverts toward when idle: the steady state
    /// lifted by what a surge left behind, walked ±1, eased back every tick
    base: HashMap<String, f32>,
    /// live surges, by server id
    surges: HashMap<String, Surge>,
    /// seeded bump windows per bumpable server — the sim reverts toward them
    bump_seed: HashMap<String, (u32, u32)>,
    /// per-tick chance the crowd vouches for a server
    bump_rate: HashMap<String, f32>,
    /// live going counts per event — seeded once, crept up by the tick to
    /// the cap
    going: HashMap<String, u32>,
    going_cap: HashMap<String, u32>,
    /// dev/check clock slide in ms: the next poll re-stamps every event
    /// around it
    now_offset_ms: i64,
    /// who is on which server right now
    presence: HashMap<String, PresenceEntry>,
    /// ids the drift must not touch until their timestamp (set_presence pins)
    pinned: HashMap<String, u64>,
    /// the open queries (the request-object lifecycle) — their own lock, taken
    /// alone, so the trait's `&self` reads can hold one
    queries: Mutex<Queries>,
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// ISO-8601 from a Unix-ms instant, without a date crate: the civil-from-days
/// algorithm (Howard Hinnant). Millisecond precision, UTC, "Z" — the form
/// the TS mock emitted and the UI's `Date.parse` reads.
pub(crate) fn iso(ms: i64) -> String {
    let secs = ms.div_euclid(1000);
    let millis = ms.rem_euclid(1000);
    let days = secs.div_euclid(86_400);
    let sod = secs.rem_euclid(86_400);
    let (y, m, d) = civil_from_days(days);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{millis:03}Z",
        sod / 3600,
        (sod % 3600) / 60,
        sod % 60
    )
}

fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = if m > 2 { m - 3 } else { m + 9 } as i64;
    let doy = (153 * mp + 2) / 5 + d as i64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// ISO → Unix ms. Reads the fixed layout `iso()` writes ("…T13:42:42.465Z").
fn parse_iso(s: &str) -> i64 {
    let num = |a: usize, z: usize| s.get(a..z).and_then(|x| x.parse::<i64>().ok()).unwrap_or(0);
    let y = num(0, 4);
    let mo = num(5, 7) as u32;
    let d = num(8, 10) as u32;
    let h = num(11, 13);
    let mi = num(14, 16);
    let se = num(17, 19);
    let ms = num(20, 23);
    (days_from_civil(y, mo, d) * 86_400 + h * 3600 + mi * 60 + se) * 1000 + ms
}

impl MasterlistService {
    pub fn new(seed: u64) -> Self {
        let mut servers: Vec<GameServer> =
            serde_json::from_str(include_str!("mock/servers.json")).expect("mock/servers.json must stay valid");
        for s in &mut servers {
            s.player_history = history_for(&s.id, s.players, s.max_players);
        }
        let news: Vec<NewsItem> =
            serde_json::from_str(include_str!("mock/news.json")).expect("mock/news.json must stay valid");
        let events: Vec<EventSeed> =
            serde_json::from_str(include_str!("mock/events.json")).expect("mock/events.json must stay valid");
        let mut roster: Vec<Player> =
            serde_json::from_str(include_str!("mock/players.json")).expect("mock/players.json must stay valid");
        // the roster's posts are seeds relative to this start ("3 days ago"),
        // never frozen dates — stamped here, newest first
        let started = now_ms();
        for p in &mut roster {
            if let Some(posts) = &mut p.posts {
                for post in posts.iter_mut() {
                    let days = post.days_ago.unwrap_or(0.0);
                    post.at = Some(iso(started - (days * DAY_MS as f64) as i64));
                    post.days_ago = None;
                }
                posts.sort_by(|a, b| b.at.cmp(&a.at));
            }
        }
        // the creators' posts are seeds relative to this start too — stamped
        // here, newest first per server (the News page's Creators section)
        let post_seeds: Vec<PostSeed> =
            serde_json::from_str(include_str!("mock/posts.json")).expect("mock/posts.json must stay valid");
        let mut posts: HashMap<String, Vec<ServerPost>> = HashMap::new();
        for p in post_seeds {
            posts.entry(p.server_id).or_default().push(ServerPost {
                id: p.id,
                tag: p.tag,
                title: p.title,
                deck: p.deck,
                body: p.body,
                at: iso(started - (p.days_ago * DAY_MS as f64) as i64),
            });
        }
        for list in posts.values_mut() {
            list.sort_by(|a, b| b.at.cmp(&a.at));
        }
        let seed_presence: Vec<(String, String)> =
            serde_json::from_str(include_str!("mock/presence.json")).expect("mock/presence.json must stay valid");

        let mut steady = HashMap::new();
        let mut base = HashMap::new();
        let mut bump_seed = HashMap::new();
        let mut bump_rate = HashMap::new();
        for s in &servers {
            steady.insert(s.id.clone(), s.players);
            base.insert(s.id.clone(), s.players as f32);
            if let Some(b) = &s.bumps {
                bump_seed.insert(s.id.clone(), (b.last_24h, b.last_7d));
                // the loved get loved: a better grade means a livelier crowd
                let loved = matches!(s.rating.as_ref().map(|r| r.label.as_str()), Some("excellent" | "legendary"));
                bump_rate.insert(s.id.clone(), if loved { 0.035 } else { 0.02 });
            }
        }
        let going: HashMap<String, u32> = events.iter().map(|e| (e.id.clone(), e.going)).collect();
        let going_cap: HashMap<String, u32> = events.iter().map(|e| (e.id.clone(), e.going.saturating_mul(GOING_CAP))).collect();

        // presence at load: the seeded friends, and every third roster player
        // on a regular of theirs, so a stranger's card can honestly say Online
        let mut presence = HashMap::new();
        let since = iso(now_ms() - 20 * 60_000);
        for (id, server) in &seed_presence {
            presence.insert(id.clone(), PresenceEntry { server_id: server.clone(), since: since.clone() });
        }
        let mut svc = Self {
            seed,
            rng: Rng::new(seed),
            servers,
            news,
            posts,
            events,
            roster,
            steady,
            base,
            surges: HashMap::new(),
            bump_seed,
            bump_rate,
            going,
            going_cap,
            now_offset_ms: 0,
            presence,
            pinned: HashMap::new(),
            queries: Mutex::new(Queries { next: 1, open: HashMap::new() }),
        };
        let roster = svc.roster.clone();
        for (i, p) in roster.iter().enumerate() {
            if i % 3 == 0 && !svc.presence.contains_key(&p.id) {
                if let Some(server) = svc.pick_server_for(p) {
                    svc.presence.insert(p.id.clone(), PresenceEntry { server_id: server, since: iso(now_ms()) });
                }
            }
        }
        svc
    }

    /// The activity simulation — a port of the UI's TS mock, tick for tick,
    /// with one addition the page-living mock never needed: the level eases
    /// back to the seed (BASE_EASE), so a session-long brain keeps breathing.
    ///
    /// Baseline: populations do a mean-reverting walk around their steady
    /// state (±1 per tick, slight upward bias). On top of that a server
    /// occasionally CATCHES FIRE: for 6–20 ticks it gains 4–14 players a tick;
    /// when the surge ends a quarter of the crowd stays, and thins over the
    /// following minutes. A LIVE event is a surge without the dice, for
    /// exactly as long as the event runs.
    pub fn tick(&mut self) {
        let now = now_ms() + self.now_offset_ms;
        let real = now_ms();
        let ids: Vec<String> = self.servers.iter().map(|s| s.id.clone()).collect();
        let stamps = self.build_events(now);
        for id in ids {
            let i = self.servers.iter().position(|s| s.id == id).expect("server exists");
            let max = self.servers[i].max_players;
            let events = stamps.get(&id).cloned().unwrap_or_default();
            // events breathe: the going counts creep up as events near
            for e in &events {
                let soon = parse_iso(&e.starts_at) - real < 6 * HOUR_MS;
                if self.rng.next_f32() < if soon { 0.5 } else { 0.15 } {
                    if let Some(g) = self.going.get_mut(&e.id) {
                        *g = (*g + 1).min(self.going_cap.get(&e.id).copied().unwrap_or(u32::MAX));
                    }
                }
            }
            // liveness on the REAL clock — the one the UI reads
            let live = events
                .iter()
                .find(|e| parse_iso(&e.starts_at) <= real && parse_iso(e.ends_at.as_deref().unwrap_or(&e.starts_at)) > real)
                .cloned();

            let mut next = self.servers[i].players;
            if let Some(surge) = self.surges.get_mut(&id) {
                next = next.saturating_add(surge.rate).min(max);
                surge.ticks_left = surge.ticks_left.saturating_sub(1);
            }
            // a surge is over when its ticks run out — or when a live event's
            // surge outlives the event (the clock slid past its end): the
            // crowd arrives for exactly as long as the event runs
            let over = match self.surges.get(&id) {
                Some(s) => s.ticks_left == 0 || (s.live && live.is_none()),
                None => false,
            };
            if over {
                self.surges.remove(&id);
                // retention: part of the surge crowd discovered the server
                // — the level lifts, and the ease below thins it
                let b = *self.base.get(&id).unwrap_or(&(next as f32));
                let kept = (b + (next as f32 - b) * RETENTION).clamp(0.0, max as f32);
                self.base.insert(id.clone(), kept);
            } else if self.surges.contains_key(&id) {
                // mid-surge: nothing else this tick
            } else if let Some(live) = live {
                // the crowd arrives for the event: rate scales with the going
                // count, lasts exactly as long as the event
                let going = *self.going.get(&live.id).unwrap_or(&0);
                let rate = (3 + going / 8).min(10);
                let ticks = ((parse_iso(live.ends_at.as_deref().unwrap_or(&live.starts_at)) - now) as f64 / TICK_MS as f64).ceil().max(1.0) as u32;
                self.surges.insert(id.clone(), Surge { rate, ticks_left: ticks, live: true });
                next = next.saturating_add(rate).min(max);
            } else if self.rng.next_f32() < SURGE_CHANCE {
                let rate = 4 + (self.rng.next_f32() * 11.0) as u32;
                let ticks = 6 + (self.rng.next_f32() * 15.0) as u32;
                self.surges.insert(id.clone(), Surge { rate, ticks_left: ticks, live: false });
                next = next.saturating_add(rate).min(max);
            } else {
                // idle: walk the level ±1 (slight upward bias) around the
                // steady state — a mean-reverting walk, so the crowd a surge
                // left behind thins and the server finds its level again
                let steady = *self.steady.get(&id).unwrap_or(&0) as f32;
                let b = *self.base.get(&id).unwrap_or(&steady);
                let b = b + (steady - b) * BASE_EASE;
                self.base.insert(id.clone(), b);
                let nb = (b + (self.rng.next_f32() - 0.52) * 2.0).round().clamp(0.0, max as f32) as i64;
                let step = (nb - next as i64).abs().min(2);
                next = (next as i64 + (nb - next as i64).signum() * step).clamp(0, max as i64) as u32;
            }
            self.servers[i].players = next;
            let hist = &mut self.servers[i].player_history;
            if !hist.is_empty() {
                hist.remove(0);
            }
            hist.push(next);
            let ping = self.servers[i].ping as i64 + ((self.rng.next_f32() - 0.5) * 8.0).round() as i64;
            self.servers[i].ping = ping.clamp(8, 220) as u16;

            // bumps breathe too: a vouch lands (+1 on both windows) or the
            // count eases back toward its seed
            if let Some(seed) = self.bump_seed.get(&id).copied() {
                let rate = *self.bump_rate.get(&id).unwrap_or(&0.02);
                let land = self.rng.next_f32() < rate;
                let ease = self.rng.next_f32() < 0.3;
                let b = self.servers[i].bumps.get_or_insert_with(|| BumpStats { last_24h: 0, last_7d: 0 });
                if land {
                    b.last_24h += 1;
                    b.last_7d += 1;
                } else if ease {
                    if b.last_24h > seed.0 {
                        b.last_24h -= 1;
                    }
                    if b.last_7d > seed.1 {
                        b.last_7d -= 1;
                    }
                }
            }
        }
        self.tick_presence();
    }

    /// One presence-drift pass over the roster; pinned ids are left alone
    /// until their timestamp. Landing on the same server again is no change.
    fn tick_presence(&mut self) {
        let ids: Vec<String> = self.roster.iter().map(|p| p.id.clone()).collect();
        for id in ids {
            if let Some(until) = self.pinned.get(&id).copied() {
                if until > now_ms() as u64 {
                    continue;
                }
                self.pinned.remove(&id);
            }
            let r = self.rng.next_f32();
            let cur = self.presence.get(&id).cloned();
            match cur {
                Some(entry) => {
                    if r < PRESENCE_OFFLINE {
                        self.presence.remove(&id);
                    } else if r < PRESENCE_OFFLINE + PRESENCE_MOVE {
                        let player = self.roster.iter().find(|p| p.id == id).cloned();
                        if let Some(to) = player.and_then(|p| self.pick_server_for(&p)) {
                            if to != entry.server_id {
                                self.presence.insert(id.clone(), PresenceEntry { server_id: to, since: iso(now_ms()) });
                            }
                        }
                    }
                }
                None => {
                    if r < PRESENCE_ONLINE {
                        let player = self.roster.iter().find(|p| p.id == id).cloned();
                        if let Some(to) = player.and_then(|p| self.pick_server_for(&p)) {
                            self.presence.insert(id.clone(), PresenceEntry { server_id: to, since: iso(now_ms()) });
                        }
                    }
                }
            }
        }
    }

    /// Where a player lands next: one of their regulars 70 % of the time —
    /// presence follows taste, the way the roster's history does — else any.
    fn pick_server_for(&mut self, p: &Player) -> Option<String> {
        if !p.regulars.is_empty() && self.rng.next_f32() < 0.7 {
            let i = (self.rng.next_f32() * p.regulars.len() as f32) as usize % p.regulars.len();
            return Some(p.regulars[i].clone());
        }
        let i = (self.rng.next_f32() * self.servers.len() as f32) as usize % self.servers.len();
        Some(self.servers[i].id.clone())
    }

    // ---- dev/check operations (the handle over the wire) ----

    /// The brain as a fresh page load had it: every record back to its seed,
    /// the clock at zero, presence re-seeded, the dice from the start. The
    /// check handle's equivalent of the reload the page-living mock's checks
    /// leaned on — a session-long brain otherwise remembers every forced
    /// bump, every slid clock, every drift.
    pub fn reset(&mut self) {
        *self = Self::new(self.seed);
    }

    /// Run the drift n times now — a check can't wait minutes. Returns how
    /// many passes changed anyone's server.
    pub fn drift_presence(&mut self, times: usize) -> usize {
        let mut changed = 0;
        for _ in 0..times {
            let before: HashMap<String, String> = self.presence.iter().map(|(k, v)| (k.clone(), v.server_id.clone())).collect();
            self.tick_presence();
            let after: HashMap<String, String> = self.presence.iter().map(|(k, v)| (k.clone(), v.server_id.clone())).collect();
            if before != after {
                changed += 1;
            }
        }
        changed
    }

    /// Slide the GENERATION clock (ms) and return the new offset. Events are
    /// stamped around (now + offset), so a negative offset ages them — −110 min
    /// puts the "in 2h" event 10 minutes away, −8 days ends them all.
    pub fn slide_clock(&mut self, offset_ms: i64) -> i64 {
        self.now_offset_ms = offset_ms;
        offset_ms
    }

    /// Force a surge so a check can watch a ranking move.
    pub fn force_surge(&mut self, id: &str, rate: u32, ticks: u32) -> Result<(), String> {
        let s = self.servers.iter().find(|x| x.id == id).ok_or_else(|| format!("no mock server {id}"))?;
        let headroom = s.max_players - s.players;
        self.surges.insert(id.to_string(), Surge { rate: rate.min(headroom), ticks_left: ticks, live: false });
        Ok(())
    }

    /// Add n community bumps straight into the record.
    pub fn add_bumps(&mut self, id: &str, n: u32) -> Result<(), String> {
        let s = self.servers.iter_mut().find(|x| x.id == id).ok_or_else(|| format!("no mock server {id}"))?;
        let b = s.bumps.get_or_insert_with(|| BumpStats { last_24h: 0, last_7d: 0 });
        b.last_24h += n;
        b.last_7d += n;
        Ok(())
    }

    /// Force a player's presence (None = offline); pinned against the drift
    /// for a minute so a check can assert surfaces against it.
    pub fn set_presence(&mut self, id: &str, server_id: Option<String>) {
        match server_id {
            None => {
                self.presence.remove(id);
            }
            Some(server) => {
                self.presence.insert(id.to_string(), PresenceEntry { server_id: server, since: iso(now_ms()) });
            }
        }
        self.pinned.insert(id.to_string(), now_ms() as u64 + PIN_MS);
    }

    pub fn roster(&self) -> &[Player] {
        &self.roster
    }

    /// Every event flattened with its server (the events checks).
    pub fn list_events_sync(&self) -> Vec<FlatEvent> {
        let stamps = self.build_events(now_ms() + self.now_offset_ms);
        let mut out = Vec::new();
        for s in &self.servers {
            for e in stamps.get(&s.id).into_iter().flatten() {
                out.push(FlatEvent {
                    id: e.id.clone(),
                    server_id: s.id.clone(),
                    title: e.title.clone(),
                    tag: e.tag,
                    starts_at: e.starts_at.clone(),
                    ends_at: e.ends_at.clone(),
                    going: e.going,
                    going_players: e.going_players.clone(),
                });
            }
        }
        out
    }

    /// A server's live population read (the heat check).
    pub fn players_of(&self, id: &str) -> Option<Population> {
        self.servers.iter().find(|s| s.id == id).map(|s| Population { players: s.players, history: s.player_history.clone() })
    }

    /// The level the population reverts toward (the retention test reads it).
    pub fn base_of(&self, id: &str) -> f32 {
        *self.base.get(id).unwrap_or(&0.0)
    }

    /// One owner per server by id hash — a few players own two, some none.
    fn owner_ref_of(&self, server_id: &str) -> PlayerRef {
        let p = &self.roster[hash(&format!("owner:{server_id}")) as usize % self.roster.len()];
        PlayerRef { id: p.id.clone(), handle: p.handle.clone() }
    }

    /// 2–4 attendees per event by id hash — never you, no repeats (the stride
    /// 7 is coprime with 24, so the picks never collide).
    fn attendee_refs_of(&self, event_id: &str) -> Vec<PlayerRef> {
        let h = hash(&format!("going:{event_id}")) as usize;
        (0..2 + h % 3)
            .map(|k| {
                let p = &self.roster[(h + k * 7) % self.roster.len()];
                PlayerRef { id: p.id.clone(), handle: p.handle.clone() }
            })
            .collect()
    }

    /// Events per server id around `now`, soonest first — the going counts
    /// override the seeds so the sim can move them.
    fn build_events(&self, now: i64) -> HashMap<String, Vec<ServerEvent>> {
        let mut out: HashMap<String, Vec<ServerEvent>> = HashMap::new();
        for seed in &self.events {
            let starts = now + seed.at * 60_000;
            out.entry(seed.server_id.clone()).or_default().push(ServerEvent {
                id: seed.id.clone(),
                title: seed.title.clone(),
                blurb: seed.blurb.clone(),
                starts_at: iso(starts),
                ends_at: Some(iso(starts + seed.run * 60_000)),
                tag: seed.tag,
                going: Some(*self.going.get(&seed.id).unwrap_or(&seed.going)),
                going_players: Some(self.attendee_refs_of(&seed.id)),
            });
        }
        for list in out.values_mut() {
            list.sort_by(|a, b| a.starts_at.cmp(&b.starts_at));
        }
        out
    }

    /// A flat event is live on the real clock (the tests use it).
    pub fn event_is_live(e: &FlatEvent, real: i64) -> bool {
        parse_iso(&e.starts_at) <= real && parse_iso(e.ends_at.as_deref().unwrap_or(&e.starts_at)) > real
    }

    /// The record as the UI reads it: the seed plus the owner and the events
    /// stamped around the (slid) clock — the same stamp on every path.
    fn stamp(&self, s: &GameServer, stamps: &HashMap<String, Vec<ServerEvent>>) -> GameServer {
        let mut out = s.clone();
        out.owner = Some(self.owner_ref_of(&s.id));
        out.events = Some(stamps.get(&s.id).cloned().unwrap_or_default());
        out.posts = self.posts.get(&s.id).filter(|list| !list.is_empty()).cloned();
        out
    }

    /// One read of an open query `elapsed` ms after it opened — the pure core
    /// of `poll_query` (the tests pass their own clock; the trait reads the
    /// real one). Servers answer in the schedule's order; at the deadline the
    /// pass is over and whoever has not answered is not counted.
    pub fn batch_at(&self, id: u64, cursor: usize, elapsed: i64) -> Result<QueryBatch, String> {
        let reg = self.queries.lock().unwrap_or_else(|e| e.into_inner());
        let q = reg.open.get(&id).ok_or(format!("no such query {id}"))?;
        let answered = q.scope.iter().filter(|(_, at)| *at <= elapsed).count();
        let done = answered == q.scope.len() || elapsed >= q.deadline_ms as i64;
        let from = cursor.min(answered);
        let stamps = self.build_events(now_ms() + self.now_offset_ms);
        let servers = q.scope[from..answered]
            .iter()
            .map(|(sid, _)| self.stamp(self.servers.iter().find(|s| &s.id == sid).expect("a query's scope holds known servers"), &stamps))
            .collect();
        Ok(QueryBatch { servers, cursor: answered, answered, total: q.scope.len(), done })
    }

    /// Open a query: resolve the scope (the filter's answer, the ids' known
    /// part, the limit), lay each server's answer on the schedule, keep it.
    fn open(&self, q: ServerQuery) -> u64 {
        let mut reg = self.queries.lock().unwrap_or_else(|e| e.into_inner());
        let now = now_ms();
        // a tab that died never closed its query — drop the stale ones
        reg.open.retain(|_, q| now - q.opened_ms < QUERY_TTL_MS);
        let (min, spread) =
            if q.ids.is_empty() { (PROBE_MIN_MS, PROBE_SPREAD_MS) } else { (REPROBE_MIN_MS, REPROBE_SPREAD_MS) };
        let needle = q.filter.trim().to_lowercase();
        let matches = |s: &GameServer| needle.is_empty() || format!("{} {} {}", s.name, s.host, s.tags.join(" ")).to_lowercase().contains(&needle);
        let mut scope: Vec<String> = if q.ids.is_empty() {
            self.servers.iter().filter(|s| matches(s)).map(|s| s.id.clone()).collect()
        } else {
            // unknown ids are not in scope; a repeated id is probed once
            let mut seen = HashSet::new();
            q.ids.iter().filter(|id| self.servers.iter().any(|s| &s.id == *id) && seen.insert((*id).clone())).cloned().collect()
        };
        if q.limit > 0 {
            scope.truncate(q.limit as usize);
        }
        let mut scope: Vec<(String, i64)> =
            scope.into_iter().map(|id| { let at = min + (hash(&format!("probe:{id}")) as i64) % spread; (id, at) }).collect();
        scope.sort_by_key(|(_, at)| *at);
        let id = reg.next;
        reg.next += 1;
        reg.open.insert(id, Query { scope, opened_ms: now, deadline_ms: if q.deadline_ms == 0 { QUERY_DEADLINE_MS } else { q.deadline_ms } });
        id
    }
}

impl Masterlist for MasterlistService {
    fn servers(&self) -> Result<Vec<GameServer>, String> {
        let stamps = self.build_events(now_ms() + self.now_offset_ms);
        Ok(self.servers.iter().map(|s| self.stamp(s, &stamps)).collect())
    }

    fn news(&self) -> Result<Vec<NewsItem>, String> {
        Ok(self.news.clone())
    }

    fn player(&self, id: &str) -> Result<Option<Player>, String> {
        Ok(self.roster.iter().find(|p| p.id == id).cloned())
    }

    fn presence(&self, ids: &[String]) -> Result<Vec<Presence>, String> {
        Ok(ids
            .iter()
            .filter_map(|id| {
                self.presence.get(id).map(|e| Presence {
                    id: id.clone(),
                    server_id: Some(e.server_id.clone()),
                    since: e.since.clone(),
                    in_game: false,
                })
            })
            .collect())
    }

    fn open_query(&self, q: ServerQuery) -> Result<u64, String> {
        Ok(self.open(q))
    }

    fn poll_query(&self, id: u64, cursor: usize) -> Result<QueryBatch, String> {
        let elapsed = {
            let reg = self.queries.lock().unwrap_or_else(|e| e.into_inner());
            let q = reg.open.get(&id).ok_or(format!("no such query {id}"))?;
            now_ms() - q.opened_ms
        };
        self.batch_at(id, cursor, elapsed)
    }

    fn close_query(&self, id: u64) -> Result<(), String> {
        let mut reg = self.queries.lock().unwrap_or_else(|e| e.into_inner());
        reg.open.remove(&id).map(|_| ()).ok_or_else(|| format!("no such query {id}"))
    }

    fn ping_server(&self, id: &str) -> Result<Option<u16>, String> {
        // the mock's measurement: the record's ping within ±3 ms (a read of
        // the clock stands in for the dice — the tick owns those)
        let jitter = (now_ms() % 7) as i64 - 3;
        Ok(self.servers.iter().find(|s| s.id == id).map(|s| (s.ping as i64 + jitter).clamp(8, 220) as u16))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Player;

    fn service() -> MasterlistService {
        MasterlistService::new(7)
    }

    #[test]
    fn the_generated_seed_matches_the_ts_side() {
        // the generator (scripts/gen-mock.py) writes these from the TS seeds;
        // these counts are what BOTH sides assert — change one, change both
        let servers: Vec<GameServer> =
            serde_json::from_str(include_str!("mock/servers.json")).expect("mock/servers.json must parse");
        assert_eq!(servers.len(), 20, "twenty servers");
        assert_eq!(servers.iter().filter(|s| s.achievements.is_some()).count(), 7, "seven servers publish achievements");
        assert!(servers.iter().all(|s| s.highlights.is_some()), "every server has highlights");
        assert!(servers.iter().all(|s| s.events.is_none() && s.owner.is_none()), "events and owner are stamped per poll, never seeded");
        let events: Vec<serde_json::Value> =
            serde_json::from_str(include_str!("mock/events.json")).expect("mock/events.json must parse");
        assert_eq!(events.len(), 9, "nine event seeds");
        assert_eq!(events[0]["id"], "ocean-drive-cruise");
        let players: Vec<Player> =
            serde_json::from_str(include_str!("mock/players.json")).expect("mock/players.json must parse");
        assert_eq!(players.len(), 24, "twenty-four roster players");
        assert!(players.iter().all(|p| p.earned.is_some()), "every roster player carries earned ids");
        let news: Vec<NewsItem> =
            serde_json::from_str(include_str!("mock/news.json")).expect("mock/news.json must parse");
        assert!(news.len() >= 3, "the news seeds");
        // and the service reads the same files
        let s = service();
        assert_eq!(s.list_events_sync().len(), 9);
        assert_eq!(s.roster().len(), 24);
        let fresh = s.servers().unwrap();
        assert!(fresh.iter().all(|x| x.player_history.last() == Some(&x.players)), "a fresh history ends at the seed count — before the first tick");
    }

    #[test]
    fn creator_posts_land_on_their_servers_newest_first() {
        let seeds: Vec<serde_json::Value> =
            serde_json::from_str(include_str!("mock/posts.json")).expect("mock/posts.json must parse");
        assert_eq!(seeds.len(), 60, "sixty post seeds — three for each of the twenty servers");
        let servers = service().servers().expect("servers");
        assert_eq!(servers.len(), 20);
        for s in &servers {
            let posts = s.posts.as_ref().unwrap_or_else(|| panic!("{} has no posts", s.id));
            assert_eq!(posts.len(), 3, "{} carries three posts", s.id);
            assert!(posts.windows(2).all(|w| w[0].at >= w[1].at), "{} is not newest first", s.id);
            assert!(posts.iter().all(|p| ["patch", "event", "news"].contains(&p.tag.as_str())), "{} has an unknown tag", s.id);
            assert!(posts.iter().all(|p| p.at.ends_with('Z') && !p.body.is_empty() && !p.deck.is_empty()), "{} has a whole post", s.id);
        }
        // and a reset is a fresh start: the stamps move with it
        let mut again = service();
        again.reset();
        assert!(again.servers().unwrap().iter().all(|s| s.posts.is_some()));
    }

    #[test]
    fn staff_news_keeps_its_long_text() {
        let news = service().news().expect("news");
        let bumps = news.iter().find(|n| n.id == "bumps").expect("the bumps post");
        assert!(bumps.long.as_ref().is_some_and(|l| l.len() >= 4), "the long text crosses the wire");
        assert!(bumps.deck.is_some() && bumps.author.is_some(), "the deck and the byline too");
    }

    #[test]
    fn servers_are_stamped_with_owner_events_and_attendees() {
        let s = service();
        let list = s.servers().unwrap();
        let keys = list.iter().find(|x| x.id == "keys-racing").unwrap();
        let owner = keys.owner.as_ref().expect("owner stamped");
        assert!(s.roster().iter().any(|p| p.id == owner.id && p.handle == owner.handle), "the owner is a roster player ({})", owner.handle);
        let events = keys.events.as_ref().expect("events stamped");
        assert_eq!(events.len(), 2, "Keys Racing carries two events");
        for e in events {
            let n = e.going_players.as_ref().map(|v| v.len()).unwrap_or(0);
            assert!((2..=4).contains(&n), "2–4 attendees ({n})");
            assert!(e.going.unwrap() > 0, "a going count");
            assert!(e.starts_at.ends_with('Z') && e.ends_at.is_some(), "ISO stamps");
        }
        assert_eq!(keys.achievements.as_ref().map(|a| a.len()), Some(4), "four achievements on the record");
        assert!(list.iter().all(|x| x.player_history.len() == 12), "history is derived on the Rust side too");
    }

    #[test]
    fn populations_stay_in_bounds_and_breathe() {
        let mut s = service();
        let before: Vec<(String, u32)> = s.servers().unwrap().iter().map(|x| (x.id.clone(), x.players)).collect();
        for _ in 0..40 {
            s.tick();
        }
        let after = s.servers().unwrap();
        for x in &after {
            assert!(x.players <= x.max_players, "{} within max", x.id);
            assert_eq!(x.player_history.len(), 12, "{} keeps twelve points", x.id);
            assert_eq!(x.player_history.last().copied(), Some(x.players), "{} history ends at now", x.id);
        }
        assert!(after.iter().zip(before.iter()).any(|(x, (id, b))| x.id == *id && x.players != *b), "the list is alive");
    }

    #[test]
    fn a_forced_surge_moves_the_server_and_retains_a_quarter() {
        let mut s = service();
        let id = "ocean-drive";
        let start = s.players_of(id).unwrap().players;
        let base_before = s.base_of(id);
        s.force_surge(id, 12, 2).unwrap();
        s.tick();
        s.tick();
        let peak = s.players_of(id).unwrap().players;
        assert!(peak > start, "the surge moved it ({start} → {peak})");
        // the surge ended on the second tick: the base keeps a quarter of
        // what the crowd added (capped by headroom, so ≥ the old base)
        assert!(s.base_of(id) >= base_before, "retention keeps part of the crowd (base {} ≥ {base_before})", s.base_of(id));
    }

    #[test]
    fn the_clock_offset_ages_events_but_liveness_uses_the_real_clock() {
        let mut s = service();
        let real = now_ms();
        let live_now = s.list_events_sync().iter().filter(|e| MasterlistService::event_is_live(e, real)).count();
        assert_eq!(live_now, 1, "one live event at rest (the cruise)");
        s.slide_clock(-8 * DAY_MS);
        assert!(s.list_events_sync().iter().all(|e| !MasterlistService::event_is_live(e, real)), "eight days later nothing is live");
        assert!(s.list_events_sync().iter().all(|e| parse_iso(e.ends_at.as_deref().unwrap()) < real), "and every event has ended");
        s.slide_clock(0);
        assert_eq!(s.list_events_sync().iter().filter(|e| MasterlistService::event_is_live(e, real)).count(), 1, "back at rest");
    }

    #[test]
    fn presence_seeds_pins_and_drift() {
        let mut s = service();
        let p = s.presence(&["vacay_mike".to_string(), "sofiar".to_string(), "nobody".to_string()]).unwrap();
        assert_eq!(p.len(), 1, "vacay_mike seeded online, SofiaR offline, nobody absent");
        assert_eq!(p[0].server_id.as_deref(), Some("kelly-cnr"));
        s.set_presence("sofiar", Some("vice-nights".to_string()));
        assert_eq!(s.presence(&["sofiar".to_string()]).unwrap()[0].server_id.as_deref(), Some("vice-nights"));
        s.drift_presence(100);
        assert_eq!(s.presence(&["sofiar".to_string()]).unwrap()[0].server_id.as_deref(), Some("vice-nights"), "pins hold");
        let changed = s.drift_presence(400);
        assert!(changed > 0, "unpinned players drift ({changed} passes changed someone)");
    }

    #[test]
    fn going_counts_only_ever_creep_up() {
        let mut s = service();
        let before: HashMap<String, u32> = s.list_events_sync().into_iter().map(|e| (e.id.clone(), e.going.unwrap_or(0))).collect();
        for _ in 0..50 {
            s.tick();
        }
        for e in s.list_events_sync() {
            assert!(e.going.unwrap_or(0) >= before[&e.id], "{} never loses count", e.id);
        }
    }

    #[test]
    fn a_long_session_keeps_the_list_breathing() {
        // the TS mock died with the page; the brain lives for a session. Three
        // hours in, an unanchored walk would have sagged some servers and a
        // ratchet pinned the rest at their caps — the ease keeps every level
        // within a surge's quarter of its seed, and most servers with room
        let mut s = service();
        let steady: HashMap<String, u32> = s.servers().unwrap().into_iter().map(|x| (x.id.clone(), x.players)).collect();
        for _ in 0..2700 {
            s.tick();
        }
        let list = s.servers().unwrap();
        let off = list.iter().filter(|x| (s.base_of(&x.id) - steady[&x.id] as f32).abs() > 30.0).count();
        assert_eq!(off, 0, "every level eases back to its seed ({off} more than a surge's quarter away)");
        let roomy = list.iter().filter(|x| x.max_players - x.players >= 10).count();
        assert!(roomy >= 8, "eight servers or more still have headroom ({roomy})");
    }

    #[test]
    fn going_counts_creep_up_to_a_ceiling() {
        // events are stamped around now forever, so the soon ones would creep
        // all session — three times the seed is the sign-up story's ceiling
        let mut s = service();
        for _ in 0..2000 {
            s.tick();
        }
        for e in s.list_events_sync() {
            let seed = s.events.iter().find(|x| x.id == e.id).unwrap().going;
            assert!(e.going.unwrap() <= seed * 3, "{} caps at three times its seed ({} > {})", e.id, e.going.unwrap(), seed * 3);
        }
    }

    #[test]
    fn a_live_surge_ends_when_the_event_stops_being_live() {
        // "for exactly as long as the event runs" must hold under the clock
        // too: the checks slide an event live, then past its end — the crowd
        // stops arriving at once, it does not run out the original duration
        let mut s = service();
        s.slide_clock(-(30 * 60 + 1) * 60_000); // the heist started a minute ago
        let a = s.players_of("kelly-cnr").unwrap().players;
        s.tick();
        assert!(s.players_of("kelly-cnr").unwrap().players > a, "the live event pulls the crowd ({a} → {})", s.players_of("kelly-cnr").unwrap().players);
        assert!(s.surges.get("kelly-cnr").is_some(), "a live surge is running");
        s.slide_clock(-(30 * 60 + 130) * 60_000); // the heist ended ten minutes ago
        s.tick();
        assert!(s.surges.get("kelly-cnr").is_none(), "no live event, no live surge");
    }

    #[test]
    fn reset_is_a_fresh_page_load() {
        let mut s = service();
        s.force_surge("ocean-drive", 12, 3).unwrap();
        s.add_bumps("fight-club", 50).unwrap();
        s.slide_clock(-8 * DAY_MS);
        s.set_presence("sofiar", Some("vice-nights".to_string()));
        s.tick();
        s.reset();
        let list = s.servers().unwrap();
        let seed: Vec<GameServer> =
            serde_json::from_str(include_str!("mock/servers.json")).expect("mock/servers.json must parse");
        let bumps = |x: &GameServer| x.bumps.as_ref().map(|b| (b.last_24h, b.last_7d));
        assert!(list.iter().zip(seed.iter()).all(|(a, b)| a.players == b.players && bumps(a) == bumps(b)), "populations and bumps back to the seed");
        let live = s.list_events_sync().iter().filter(|e| MasterlistService::event_is_live(e, now_ms())).count();
        assert_eq!(live, 1, "the cruise is live again — the clock is at zero");
        assert!(s.presence(&["sofiar".to_string()]).unwrap().is_empty(), "SofiaR offline again");
    }

    #[test]
    fn iso_round_trips_through_parse() {
        let ms = 1_764_400_000_123_i64; // some instant in 2025
        assert_eq!(parse_iso(&iso(ms)), ms, "iso → parse is the identity");
        assert!(iso(ms).ends_with(".123Z"));
    }

    // ---- the query lifecycle

    #[test]
    fn a_query_streams_in_answer_order_and_ends_done() {
        let svc = service();
        let id = svc.open_query(ServerQuery::default()).unwrap();
        let first = svc.batch_at(id, 0, 0).unwrap();
        assert!(first.servers.is_empty() && first.total == 20 && !first.done, "nothing has answered at the open");
        let mid = svc.batch_at(id, 0, 500).unwrap();
        assert!(mid.servers.len() > 0 && mid.servers.len() < 20 && !mid.done, "some, not all, at half a second: {}", mid.servers.len());
        let rest = svc.batch_at(id, mid.cursor, 100_000).unwrap();
        assert!(rest.done && rest.answered == 20, "everyone answered by any late read: {rest:?}");
        let mut ids: Vec<String> = mid.servers.iter().map(|s| s.id.clone()).collect();
        ids.extend(rest.servers.iter().map(|s| s.id.clone()));
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), 20, "every server exactly once across the reads");
        let again = svc.batch_at(id, rest.cursor, 100_000).unwrap();
        assert!(again.servers.is_empty() && again.done && again.cursor == rest.cursor, "a past-the-end read is empty and stable");
    }

    #[test]
    fn a_deadline_ends_the_pass_with_stragglers_uncounted() {
        let svc = service();
        let id = svc.open_query(ServerQuery { deadline_ms: 1, ..Default::default() }).unwrap();
        let b = svc.batch_at(id, 0, 5).unwrap();
        assert!(b.done && b.answered < 20 && b.servers.len() == b.answered, "{b:?}");
    }

    #[test]
    fn a_filter_narrows_the_scope_and_a_limit_caps_it() {
        let svc = service();
        let id = svc.open_query(ServerQuery { filter: "vice".into(), ..Default::default() }).unwrap();
        let b = svc.batch_at(id, 0, 100_000).unwrap();
        let matches = |s: &GameServer| format!("{} {} {}", s.name, s.host, s.tags.join(" ")).to_lowercase().contains("vice");
        assert!(b.total < 20 && b.total > 0 && b.servers.iter().all(matches), "the scope is the filter's answer: {}", b.total);
        let id = svc.open_query(ServerQuery { limit: 3, ..Default::default() }).unwrap();
        assert_eq!(svc.batch_at(id, 0, 100_000).unwrap().total, 3, "the limit caps the scope");
    }

    #[test]
    fn an_ids_query_reprobes_exactly_the_known_ids() {
        let svc = service();
        let id = svc.open_query(ServerQuery { ids: vec!["keys-racing".to_string(), "nobody-xyz".to_string()], ..Default::default() }).unwrap();
        let early = svc.batch_at(id, 0, 5).unwrap();
        assert_eq!(early.total, 1, "an unknown id is not in scope");
        assert!(!early.done, "a re-probe is a round trip, not instant");
        let b = svc.batch_at(id, 0, 100_000).unwrap();
        assert!(b.done && b.servers.len() == 1 && b.servers[0].id == "keys-racing", "{b:?}");
        assert!(b.servers[0].owner.is_some() && b.servers[0].events.is_some(), "a re-probed record is stamped like any other");
    }

    #[test]
    fn a_closed_query_is_gone() {
        let svc = service();
        let id = svc.open_query(ServerQuery::default()).unwrap();
        svc.close_query(id).unwrap();
        assert!(svc.poll_query(id, 0).is_err());
        assert!(svc.close_query(id).is_err(), "twice is not a success");
        let next = svc.open_query(ServerQuery::default()).unwrap();
        assert!(next > id, "ids never repeat");
    }

    #[test]
    fn a_ping_is_measured_in_the_record_s_neighbourhood() {
        let svc = service();
        let before = svc.servers().unwrap().into_iter().find(|s| s.id == "kelly-cnr").unwrap().ping;
        let ping = svc.ping_server("kelly-cnr").unwrap().unwrap();
        assert!(ping.abs_diff(before) <= 3, "{before} → {ping}");
        assert!(svc.ping_server("nobody-xyz").unwrap().is_none());
    }
}
