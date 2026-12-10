//! vicem-core — the game-agnostic heart of the ViceM launcher.
//!
//! Everything here is UI-free and Tauri-free: plain data + provider traits.
//! The launcher shell (`apps/launcher`) calls into this crate; when GTA VI
//! reaches PC, real implementations replace the mocks behind the same traits
//! and the UI cannot tell the difference. See `docs/DESIGN.md`.
//!
//! The wire contract is camelCase JSON; the TS side mirrors these types
//! field-for-field in `apps/launcher/src/types/server.ts`.

pub mod masterlist;
pub mod partner;
pub mod session;
pub mod store;
pub mod world;

use serde::{Deserialize, Serialize};

/// A server entry as served by the masterlist. This struct **is** the API
/// contract between vicem-core and the UI.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameServer {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub players: u32,
    pub max_players: u32,
    pub ping: u16,
    pub gamemode: Gamemode,
    pub language: String,
    pub tags: Vec<String>,
    pub description: String,
    #[serde(default)]
    pub player_history: Vec<u32>,
    pub download_mb: u32,
    /// ISO timestamp of the local player's last session; absent = never.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_played: Option<String>,

    // --- the Steam-pattern surfaces: rating, trust, engagement ---
    /// Two-window session-vote rating. Absent = not yet rated (floor hit).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rating: Option<ServerRating>,
    /// Community bumps, two windows. Absent = no live bumps.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bumps: Option<BumpStats>,
    /// Hours played across all players, last 30d — the honest ranking signal.
    pub hours_played_30d: u64,
    /// Uptime percentage over 30d.
    pub uptime_30d: f64,
    /// Region code from the baked region manifest (client-side table).
    pub region: String,
    /// Owner-set version/epoch — drives "recently changed" surfacing.
    pub version: String,
    pub updated_at: String,
    /// First appearance on the masterlist; absent = established (pre-tracking).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    /// Banner/showcase media. Absent → generated gradient fallback.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub showcase: Option<Showcase>,
    /// Owner-written feature bullets — the server card's "What's inside" list.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub highlights: Option<Vec<String>>,
    /// Owner-published achievements, each with the rule that earns it
    /// (mirrors TS `achievements?`, types/server.ts). Absent = none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub achievements: Option<Vec<Achievement>>,
    /// Owner-published upcoming events, soonest first. Absent = none
    /// (mirrors TS `ServerEvent`, types/server.ts).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub events: Option<Vec<ServerEvent>>,
    /// The owner's posts, newest first. Absent = none (mirrors TS
    /// `posts?`; the News page's Creators section).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub posts: Option<Vec<ServerPost>>,
    /// Who runs it. Absent = no owner on record (mirrors TS `owner?`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub owner: Option<PlayerRef>,
    /// Structured facts, separate from free tags (filters vs similarity).
    pub facts: ServerFacts,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Gamemode {
    Roleplay,
    Freeroam,
    Racing,
    Deathmatch,
    Milsim,
    Creative,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RatingWindow {
    pub pct_positive: u32,
    pub count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerRating {
    pub recent: RatingWindow,
    pub all: RatingWindow,
    pub label: String,
}

/// Community bumps — two windows (mirrors TS `BumpStats`, data/bumps.ts).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BumpStats {
    pub last_24h: u32,
    pub last_7d: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerFacts {
    pub whitelist: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub modpack: Option<String>,
    pub mic_required: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub age_rating: Option<String>,
}

/// Owner-uploaded showcase media (Steam capsule behavior: static until hover).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Showcase {
    pub images: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub videos: Option<Vec<String>>,
}

/// What kind of event a server published — drives the microlabel colour.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EventTag {
    Race,
    Rp,
    Meetup,
    Tournament,
    Update,
}

/// A community event published by the server's owner (race night, story arc,
/// meetup). `going` is the backend's count; a player's own RSVP is local
/// state on the client, never on the wire.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerEvent {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blurb: Option<String>,
    pub starts_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ends_at: Option<String>,
    pub tag: EventTag,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub going: Option<u32>,
    /// The first few attendees by id — the "who's going" list. A player's
    /// own RSVP is local state on the client, never on the wire.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub going_players: Option<Vec<PlayerRef>>,
}

/// A light reference to a player, carried wherever one is mentioned on the
/// wire (a server's owner, an event's attendees). The record behind it is a
/// lookup, not a field (mirrors TS `PlayerRef`, types/player.ts).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerRef {
    pub id: String,
    pub handle: String,
}

/// One of their reviews (mirrors TS `PlayerReview`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerReview {
    pub server_id: String,
    pub comment_id: String,
    pub up: bool,
    pub text: String,
    pub when: String,
    pub hours: u32,
}

/// The record behind a `PlayerRef` (mirrors TS `Player`). Hours are Option:
/// unknown is unknown, never invented.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Player {
    pub id: String,
    pub handle: String,
    pub avatar: u8,
    pub member_since: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hours_total: Option<u32>,
    pub regulars: Vec<String>,
    pub owns: Vec<String>,
    pub reviews: Vec<PlayerReview>,
    /// Achievements earned, as qualified ids (`launcher:x`, `<serverId>:x`).
    /// Yours is derived by the UI; the backend will send them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub earned: Option<Vec<String>>,
    /// Roles the platform granted (`staff`). Creator is derived by the UI
    /// from owning a server, never sent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub roles: Option<Vec<String>>,
    /// Their posts, newest first. Absent = none on record.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub posts: Option<Vec<PlayerPost>>,
}

/// A profile post. The seed carries `daysAgo` (the brain stamps it back from
/// its own start, so a demo never reads stale); the wire carries `at`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerPost {
    pub id: String,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub days_ago: Option<f64>,
}

/// What earns an achievement (mirrors TS `AchievementRule`,
/// types/achievement.ts): the mock evaluates these against the player's
/// local record; the backend replaces the evaluation with the server's
/// event stream.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum AchievementRule {
    Sessions { n: u32 },
    Review,
    Bumps { n: u32 },
    Events { n: u32 },
    Servers { n: u32 },
    Friends { n: u32 },
}

/// A server-published achievement (mirrors TS `Achievement`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Achievement {
    pub id: String,
    pub name: String,
    pub description: String,
    pub icon: String,
    pub palette: u8,
    pub rule: AchievementRule,
}

/// Where a player is right now (mirrors TS `Presence`, types/presence.ts):
/// the live slice behind the seam, never a field on `Player`. No server =
/// offline.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Presence {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub server_id: Option<String>,
    pub since: String,
    /// ViceM's plugin is alive inside their game process — a presence signal
    /// that comes from inside the game (the sessions brain owns it). Absent
    /// on the wire when false, so every existing reader is untouched.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub in_game: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsItem {
    pub id: String,
    pub tag: String,
    pub title: String,
    pub date: String,
    pub body: String,
    /// one line under the title
    #[serde(default)]
    pub deck: Option<String>,
    #[serde(default)]
    pub author: Option<String>,
    /// the post, paragraph by paragraph
    #[serde(default)]
    pub long: Option<Vec<String>>,
}

/// A post by a server's owner — patch notes, an event call, news.
/// Owner-published like the server's events; `at` is stamped by the brain
/// (the News page's Creators section).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerPost {
    pub id: String,
    /// patch | event | news
    pub tag: String,
    pub title: String,
    pub deck: String,
    pub body: Vec<String>,
    pub at: String,
}

/// High-level launcher state surfaced to the UI.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherStatus {
    pub game_detected: bool,
    pub core_version: String,
    pub notes: String,
}

pub fn status() -> LauncherStatus {
    LauncherStatus {
        game_detected: false, // real detection lands with the GTA VI PC port
        core_version: env!("CARGO_PKG_VERSION").to_string(),
        notes: "pre-alpha: all data is mocked".into(),
    }
}
