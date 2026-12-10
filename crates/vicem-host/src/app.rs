//! The routes. `/v1/*` is the UI's seam — the calls the `DataSource` makes
//! (masterlist, presence, runtime, sessions), reached over TCP by the browser
//! loop or through `Host::call` by the window; one table for both. `/v1/dev/*`
//! is the check handle, served only when the host runs with dev on; without it
//! those routes do not exist (a check that forgets fails loudly, not silently).
//! camelCase JSON throughout — the records are the UI's types (lib.rs).

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, post, put},
    Json, Router,
};
use serde_json::{json, Value};
use vicem_core::masterlist::{Masterlist, MasterlistService, QueryBatch, ServerQuery};
use vicem_core::partner::{PartnerSession, PartnerSessions};
use vicem_core::session::{Hello, Session, SessionService, BEAT_TIMEOUT_MS};
use vicem_core::store::Store;
use vicem_core::{GameServer, NewsItem, Player, Presence};
use vicem_runtime::home::AgilityRecord;
use vicem_runtime::preflight::Preflight;
use vicem_runtime::service::{RuntimeService, RuntimeStatus, SessionSummary, SessionView};

use crate::Wire;

/// The router's state: the one brain, the runtime manager, the session server's
/// own book, and whether the dev routes exist.
pub struct AppState {
    pub service: Arc<Mutex<MasterlistService>>,
    pub runtime: Arc<RuntimeService>,
    /// What the session server has been TOLD over the wire — every ViceM's
    /// transport writes here (`/v1/session/*`). A second brain beside the
    /// manager's: in the one-process dev loop this process plays both roles,
    /// so the pipe writes the manager's and the transport writes this one — never
    /// the same one twice. Across two machines they live in two processes and
    /// this is all the server has.
    pub session_server: Arc<Mutex<SessionService>>,
    pub dev: bool,
    pub addr: String,
    /// The pipe this instance hosts (`None` with `--no-pipe`).
    pub pipe: Option<String>,
    /// The SixM session server ViceM's transport talks to, in words for the
    /// log (`None` = nobody). Set by `start` once the router exists.
    #[allow(dead_code)]
    pub session_server_addr: Mutex<Option<String>>,
    /// The wire a fake peer — and the manager's own transport — speaks on
    /// (`None` = nobody). Set by `start` once the router exists (an in-process
    /// wire needs the router).
    pub peer: Mutex<Option<Wire>>,
    /// The personal stores (config layering): the UI's keys in one map, saved
    /// whole to `store_path` after every write — `<home>\store.json`.
    pub store: Arc<Mutex<Store>>,
    pub store_path: std::path::PathBuf,
    /// The partner hand-off (join by code): its one record and the folder the
    /// files live in. Swept on the runtime tick (lib.rs).
    pub partner: Arc<Mutex<PartnerSessions>>,
    pub partner_dir: std::path::PathBuf,
}

/// Error shape (vicem-world's): `{ "error": … }` with the status the call deserves.
struct ApiError(StatusCode, String);

impl From<String> for ApiError {
    fn from(e: String) -> Self {
        bad(e)
    }
}

/// A bad ask.
fn bad(message: String) -> ApiError {
    ApiError(StatusCode::BAD_REQUEST, message)
}

/// "a session is already running", "nothing is running" — the state, not the ask.
fn conflict(message: String) -> ApiError {
    ApiError(StatusCode::CONFLICT, message)
}

/// A query id nobody holds (closed, or its tab died) — the core's words
/// for it are the 404's, anything else it says is a 400.
fn gone(e: String) -> ApiError {
    if e.starts_with("no such query") {
        ApiError(StatusCode::NOT_FOUND, e)
    } else {
        bad(e)
    }
}

impl axum::response::IntoResponse for ApiError {
    fn into_response(self) -> axum::response::Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

fn lock(state: &AppState) -> Result<std::sync::MutexGuard<'_, MasterlistService>, ApiError> {
    state.service.lock().map_err(|_| bad("service lock poisoned".into()))
}

/// The runtime manager's calls block (a probe, a graceful stop, a folder walk) —
/// they run off the async workers.
async fn blocking<T, F>(f: F) -> Result<Json<T>, ApiError>
where
    T: serde::Serialize + Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    let out = tokio::task::spawn_blocking(f).await.map_err(|e| bad(format!("the runtime task died: {e}")))?;
    Ok(Json(out?))
}

pub fn router(state: Arc<AppState>) -> Router {
    let seam = Router::new()
        .route("/", get(index))
        .route("/health", get(health))
        .route("/v1/status", get(status))
        .route("/v1/servers", get(servers))
        // the request-object lifecycle: open a query, read it as servers
        // answer (the cursor in the query string), cancel it; ping one server
        .route("/v1/servers/query", post(servers_query))
        .route("/v1/servers/query/{id}", get(servers_query_read).delete(servers_query_close))
        .route("/v1/servers/ping", post(servers_ping))
        .route("/v1/news", get(news))
        .route("/v1/players/{id}", get(player))
        .route("/v1/presence", post(presence))
        .route("/v1/runtime", get(runtime_status))
        .route("/v1/runtime/game-dir", post(runtime_game_dir))
        .route("/v1/runtime/install", post(runtime_install))
        .route("/v1/runtime/agility", post(runtime_agility))
        .route("/v1/runtime/preflight", post(runtime_preflight))
        .route("/v1/runtime/profile", post(runtime_profile))
        .route("/v1/runtime/launch", post(runtime_launch))
        .route("/v1/runtime/stop", post(runtime_stop))
        .route("/v1/runtime/build", post(runtime_build))
        .route("/v1/runtime/build/stop", post(runtime_build_stop))
        .route("/v1/runtime/prewarm", post(runtime_prewarm))
        .route("/v1/runtime/prewarm/stop", post(runtime_prewarm_stop))
        .route("/v1/session/handshake", post(session_handshake))
        .route("/v1/session/beat", post(session_beat))
        .route("/v1/session/leave", post(session_leave))
        .route("/v1/sessions", get(sessions))
        // a connect by code for someone else's in-game client: the hand-off
        .route("/v1/partner/session", get(partner_session))
        .route("/v1/partner/join", post(partner_join))
        .route("/v1/partner/leave", post(partner_leave))
        // the personal stores (config layering): the whole map at boot, one key
        // written or removed, a merge for the migration — saved on every write
        .route("/v1/store", get(store_all).post(store_merge))
        .route("/v1/store/{key}", put(store_put).delete(store_delete));
    // the dev routes only exist with --dev: without it a request is a plain
    // 404, the same as a route that was never there
    let dev = Router::new()
        .route("/v1/dev/events", get(dev_events))
        .route("/v1/dev/events/players/{id}", get(dev_population))
        .route("/v1/dev/clock", post(dev_clock))
        .route("/v1/dev/surge", post(dev_surge))
        .route("/v1/dev/bumps", post(dev_bumps))
        .route("/v1/dev/presence", post(dev_presence))
        .route("/v1/dev/presence/drift", post(dev_drift))
        .route("/v1/dev/roster", get(dev_roster))
        .route("/v1/dev/reset", post(dev_reset))
        .route("/v1/dev/launch-fake", post(dev_launch_fake))
        .route("/v1/dev/partner-fake", post(dev_partner_fake))
        .route("/v1/dev/fake-peer", post(dev_fake_peer))
        .route("/v1/dev/expire", post(dev_expire));
    let router = if state.dev { seam.merge(dev) } else { seam };
    router.with_state(state)
}

async fn health() -> Json<Value> {
    Json(json!({ "ok": true }))
}

async fn index(State(state): State<Arc<AppState>>) -> Json<Value> {
    let mut endpoints = vec![
        "/health",
        "/v1/status",
        "/v1/servers",
        "/v1/servers/query",
        "/v1/servers/query/{id}",
        "/v1/servers/ping",
        "/v1/news",
        "/v1/players/{id}",
        "/v1/presence",
        "/v1/runtime",
        "/v1/runtime/*",
        "/v1/session/*",
        "/v1/sessions",
        "/v1/partner/*",
    ];
    if state.dev {
        endpoints.push("/v1/dev/*");
    }
    Json(json!({ "service": "vicem-masterlist", "endpoints": endpoints }))
}

async fn status(State(state): State<Arc<AppState>>) -> Json<Value> {
    Json(json!({ "status": vicem_core::status(), "addr": state.addr, "dev": state.dev, "pipe": state.pipe }))
}

async fn servers(State(state): State<Arc<AppState>>) -> Result<Json<Vec<GameServer>>, ApiError> {
    Ok(Json(lock(&state)?.servers()?))
}

/// Open a query — the request-object lifecycle. `{}` is the whole masterlist;
/// `{ ids }` re-probes exactly those (the page's refresh of its rows). The
/// answer carries the first read so the page needn't ask twice.
async fn servers_query(State(state): State<Arc<AppState>>, Json(q): Json<ServerQuery>) -> Result<Json<Value>, ApiError> {
    let svc = lock(&state)?;
    let id = svc.open_query(q)?;
    let batch = svc.poll_query(id, 0)?;
    Ok(Json(json!({ "queryId": id, "batch": batch })))
}

#[derive(serde::Deserialize, Default)]
struct Cursor {
    #[serde(default)]
    cursor: usize,
}

/// One read: the servers that answered since the cursor.
async fn servers_query_read(
    State(state): State<Arc<AppState>>,
    Path(id): Path<u64>,
    Query(c): Query<Cursor>,
) -> Result<Json<QueryBatch>, ApiError> {
    Ok(Json(lock(&state)?.poll_query(id, c.cursor).map_err(gone)?))
}

/// Cancel — the page's unmount. A finished query is closed too: nothing
/// outlives the pass that asked for it.
async fn servers_query_close(State(state): State<Arc<AppState>>, Path(id): Path<u64>) -> Result<Json<Value>, ApiError> {
    lock(&state)?.close_query(id).map_err(gone)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(serde::Deserialize)]
struct PingBody {
    id: String,
}

/// One server's ping, measured now (`null` for an unknown id — like `player`).
async fn servers_ping(State(state): State<Arc<AppState>>, Json(body): Json<PingBody>) -> Result<Json<Value>, ApiError> {
    let ping = lock(&state)?.ping_server(&body.id)?;
    Ok(Json(json!({ "ping": ping })))
}

async fn news(State(state): State<Arc<AppState>>) -> Result<Json<Vec<NewsItem>>, ApiError> {
    Ok(Json(lock(&state)?.news()?))
}

/// An unknown id is `null` — the UI shows a stub built from the ref; 404 is
/// for routes.
async fn player(State(state): State<Arc<AppState>>, Path(id): Path<String>) -> Result<Json<Option<Player>>, ApiError> {
    Ok(Json(lock(&state)?.player(&id)?))
}

#[derive(serde::Deserialize)]
struct PresenceBody {
    ids: Vec<String>,
}

/// The brain's presence, stamped with the sessions' truth (an in-game player's
/// presence IS their session): the manager's own book first — what this ViceM's
/// pipe sees, a moment earlier — then the session server's, what it has been
/// told, which wins where both know the player. Brain lock first, sessions
/// locks second — the order everywhere.
async fn presence(State(state): State<Arc<AppState>>, Json(body): Json<PresenceBody>) -> Result<Json<Vec<Presence>>, ApiError> {
    let mut p = lock(&state)?.presence(&body.ids)?;
    {
        let local = state.runtime.sessions.lock().map_err(|_| bad("sessions lock poisoned".into()))?;
        let told = state.session_server.lock().map_err(|_| bad("session server lock poisoned".into()))?;
        vicem_core::session::merge_presence(&mut p, &local);
        vicem_core::session::merge_presence(&mut p, &told);
    }
    Ok(Json(p))
}

// ---- the runtime manager over the wire

async fn runtime_status(State(state): State<Arc<AppState>>) -> Result<Json<RuntimeStatus>, ApiError> {
    Ok(Json(state.runtime.status()?))
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct GameDirBody {
    path: String,
}

async fn runtime_game_dir(State(state): State<Arc<AppState>>, Json(body): Json<GameDirBody>) -> Result<Json<Value>, ApiError> {
    state.runtime.set_game_dir(body.path.into())?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(serde::Deserialize)]
struct InstallBody {
    from: String,
}

async fn runtime_install(State(state): State<Arc<AppState>>, Json(body): Json<InstallBody>) -> Result<Json<Value>, ApiError> {
    let svc = state.runtime.clone();
    blocking(move || serde_json::to_value(svc.install(body.from.as_ref())?).map_err(|e| e.to_string())).await
}

#[derive(serde::Deserialize)]
struct AgilityBody {
    from: Option<String>,
}

async fn runtime_agility(State(state): State<Arc<AppState>>, Json(body): Json<AgilityBody>) -> Result<Json<AgilityRecord>, ApiError> {
    let svc = state.runtime.clone();
    blocking(move || svc.install_agility(body.from.as_deref().map(std::path::Path::new))).await
}

async fn runtime_preflight(State(state): State<Arc<AppState>>) -> Result<Json<Preflight>, ApiError> {
    let svc = state.runtime.clone();
    blocking(move || svc.run_preflight()).await
}

#[derive(serde::Deserialize)]
struct ProfileBody {
    id: String,
}

async fn runtime_profile(State(state): State<Arc<AppState>>, Json(body): Json<ProfileBody>) -> Result<Json<Value>, ApiError> {
    state.runtime.set_profile(&body.id)?;
    Ok(Json(json!({ "ok": true })))
}

/// The real game — never called by a check (`launch-fake` is the checks' path).
async fn runtime_launch(State(state): State<Arc<AppState>>) -> Result<Json<SessionView>, ApiError> {
    let svc = state.runtime.clone();
    blocking(move || svc.launch()).await.map_err(|e| if e.1.starts_with("a session is already running") { conflict(e.1) } else { e })
}

async fn runtime_stop(State(state): State<Arc<AppState>>) -> Result<Json<SessionSummary>, ApiError> {
    let svc = state.runtime.clone();
    blocking(move || svc.stop()).await.map_err(|e| if e.1 == "nothing is running" { conflict(e.1) } else { e })
}

// ---- the build from source and the pre-warm: minutes, on their own
// threads; the status's progress tells how they go. Never a check's call.

async fn runtime_build(State(state): State<Arc<AppState>>) -> Result<Json<Value>, ApiError> {
    state.runtime.build_from_source()?;
    Ok(Json(json!({ "ok": true })))
}

async fn runtime_build_stop(State(state): State<Arc<AppState>>) -> Result<Json<Value>, ApiError> {
    state.runtime.stop_build()?;
    Ok(Json(json!({ "ok": true })))
}

async fn runtime_prewarm(State(state): State<Arc<AppState>>) -> Result<Json<Value>, ApiError> {
    state.runtime.prewarm()?;
    Ok(Json(json!({ "ok": true })))
}

async fn runtime_prewarm_stop(State(state): State<Arc<AppState>>) -> Result<Json<Value>, ApiError> {
    state.runtime.stop_prewarm()?;
    Ok(Json(json!({ "ok": true })))
}

// ---- the session server side: what every ViceM's transport tells it over HTTP
// (phase A: the handshake; the pipe on the ViceM side is vicem-runtime::pipe)

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct HandshakeBody {
    player_id: String,
    runtime: String,
    profile: String,
    hello: Hello,
    /// The SixM server the player is on — absent in the menus (phase A).
    #[serde(default)]
    server_id: Option<String>,
}

/// The session server's book. (The manager's own brain is written by its pipe,
/// never here — see `AppState::session_server`.)
fn told(state: &AppState) -> Result<std::sync::MutexGuard<'_, SessionService>, ApiError> {
    state.session_server.lock().map_err(|_| bad("session server lock poisoned".into()))
}

async fn session_handshake(State(state): State<Arc<AppState>>, Json(body): Json<HandshakeBody>) -> Result<Json<Value>, ApiError> {
    if body.hello.proto != vicem_core::session::PROTO {
        return Err(bad(format!("proto {} is not {}", body.hello.proto, vicem_core::session::PROTO)));
    }
    let mut book = told(&state)?;
    book.hello(&body.player_id, &body.runtime, &body.profile, body.hello, vicem_runtime::home::now_ms());
    if let Some(server) = body.server_id {
        book.set_server(&body.player_id, Some(server));
    }
    Ok(Json(json!({ "session": body.player_id, "beatMs": 1000 })))
}

#[derive(serde::Deserialize)]
struct SessionBody {
    session: String,
}

async fn session_beat(State(state): State<Arc<AppState>>, Json(body): Json<SessionBody>) -> Result<Json<Value>, ApiError> {
    match told(&state)?.beat(&body.session, vicem_runtime::home::now_ms()) {
        Some(beats) => Ok(Json(json!({ "beats": beats, "beatMs": 1000, "timeoutMs": BEAT_TIMEOUT_MS }))),
        None => Err(conflict("no such session".into())),
    }
}

async fn session_leave(State(state): State<Arc<AppState>>, Json(body): Json<SessionBody>) -> Result<Json<Option<Session>>, ApiError> {
    Ok(Json(told(&state)?.leave(&body.session)))
}

async fn sessions(State(state): State<Arc<AppState>>) -> Result<Json<Vec<Session>>, ApiError> {
    Ok(Json(told(&state)?.list().into_iter().cloned().collect()))
}

// ---- the partner hand-off: a connect by code for someone else's in-game client
// (the rules are vicem-core's, the files vicem-runtime's)

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PartnerJoinBody {
    /// Empty for an address-only connect.
    #[serde(default)]
    code: String,
    server: String,
    #[serde(default)]
    name: String,
    /// Dev only: a short life, so a check can watch a hand-off expire.
    #[serde(default)]
    ttl_ms: Option<i64>,
}

async fn partner_session(State(state): State<Arc<AppState>>) -> Result<Json<Option<PartnerSession>>, ApiError> {
    let book = state.partner.clone();
    blocking(move || -> Result<Option<PartnerSession>, String> {
        Ok(book.lock().map_err(|_| "partner lock poisoned")?.get().cloned())
    })
    .await
}

/// The player connected: the hand-off is written (the shipped service always gives
/// it ten minutes; under dev a shorter life may be asked for).
async fn partner_join(State(state): State<Arc<AppState>>, Json(body): Json<PartnerJoinBody>) -> Result<Json<PartnerSession>, ApiError> {
    let ttl = if state.dev { body.ttl_ms.filter(|t| *t > 0).unwrap_or(vicem_core::partner::TTL_MS) } else { vicem_core::partner::TTL_MS };
    let (book, dir) = (state.partner.clone(), state.partner_dir.clone());
    blocking(move || {
        vicem_runtime::partner::connect(&book, &dir, &body.code, &body.server, &body.name, ttl, vicem_runtime::home::now_ms())
    })
    .await
}

async fn partner_leave(State(state): State<Arc<AppState>>) -> Result<Json<Option<PartnerSession>>, ApiError> {
    let (book, dir) = (state.partner.clone(), state.partner_dir.clone());
    blocking(move || vicem_runtime::partner::leave(&book, &dir)).await
}

/// The fake partner client — a stand-in for theirs: it waits for the hand-off,
/// reports `connecting`, then `in_session` with `players`, and leaves at `forMs`.
/// `fail` makes it report a failure instead; `silent` stops its reports once in
/// the session. `--dev` only; it never occupies the launch slot (it is not a game).
#[derive(serde::Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct PartnerFakeBody {
    for_ms: Option<u64>,
    players: Option<u32>,
    fail: Option<String>,
    silent: Option<bool>,
}

async fn dev_partner_fake(State(state): State<Arc<AppState>>, body: Option<Json<PartnerFakeBody>>) -> Result<Json<Value>, ApiError> {
    let PartnerFakeBody { for_ms, players, fail, silent } = body.map(|Json(b)| b).unwrap_or_default();
    let svc = state.runtime.clone();
    let dir = state.partner_dir.clone();
    let opts = vicem_runtime::partner::FakeOptions { for_ms: for_ms.unwrap_or(8_000), players: players.unwrap_or(2), fail, silent: silent.unwrap_or(false) };
    blocking(move || svc.launch_partner_fake(&dir, &opts)).await
}

// ---- the personal stores: one file under the home, the UI's own keys

fn store(state: &AppState) -> Result<std::sync::MutexGuard<'_, Store>, ApiError> {
    state.store.lock().map_err(|_| bad("store lock poisoned".into()))
}

/// A write that could not be saved is a 500 — the cache moved, the file did not.
fn unsaved(e: String) -> ApiError {
    ApiError(StatusCode::INTERNAL_SERVER_ERROR, e)
}

/// The whole map — the boot read.
async fn store_all(State(state): State<Arc<AppState>>) -> Result<Json<Value>, ApiError> {
    let store = store(&state)?;
    Ok(Json(serde_json::to_value(&*store).map_err(|e| bad(e.to_string()))?))
}

async fn store_put(State(state): State<Arc<AppState>>, Path(key): Path<String>, Json(value): Json<Value>) -> Result<Json<Value>, ApiError> {
    let mut store = store(&state)?;
    store.put(&key, value);
    store.save(&state.store_path).map_err(unsaved)?;
    Ok(Json(json!({ "ok": true })))
}

async fn store_delete(State(state): State<Arc<AppState>>, Path(key): Path<String>) -> Result<Json<Value>, ApiError> {
    let mut store = store(&state)?;
    store.remove(&key);
    store.save(&state.store_path).map_err(unsaved)?;
    Ok(Json(json!({ "ok": true })))
}

/// The migration's bulk upsert: every entry lands, the ones present included.
async fn store_merge(State(state): State<Arc<AppState>>, Json(entries): Json<BTreeMap<String, Value>>) -> Result<Json<Value>, ApiError> {
    let mut store = store(&state)?;
    store.merge(entries);
    store.save(&state.store_path).map_err(unsaved)?;
    Ok(Json(json!({ "ok": true, "keys": store.data.len() })))
}

// ---- the check handle over the wire

async fn dev_events(State(state): State<Arc<AppState>>) -> Result<Json<Value>, ApiError> {
    let svc = lock(&state)?;
    Ok(Json(serde_json::to_value(svc.list_events_sync()).map_err(|e| bad(e.to_string()))?))
}

async fn dev_population(State(state): State<Arc<AppState>>, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let svc = lock(&state)?;
    Ok(Json(serde_json::to_value(svc.players_of(&id)).map_err(|e| bad(e.to_string()))?))
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ClockBody {
    offset_ms: i64,
}

async fn dev_clock(State(state): State<Arc<AppState>>, Json(body): Json<ClockBody>) -> Result<Json<Value>, ApiError> {
    let offset = lock(&state)?.slide_clock(body.offset_ms);
    Ok(Json(json!({ "offsetMs": offset })))
}

#[derive(serde::Deserialize)]
struct SurgeBody {
    id: String,
    rate: u32,
    ticks: u32,
}

async fn dev_surge(State(state): State<Arc<AppState>>, Json(body): Json<SurgeBody>) -> Result<Json<Value>, ApiError> {
    lock(&state)?.force_surge(&body.id, body.rate, body.ticks).map_err(bad)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(serde::Deserialize)]
struct BumpsBody {
    id: String,
    n: u32,
}

async fn dev_bumps(State(state): State<Arc<AppState>>, Json(body): Json<BumpsBody>) -> Result<Json<Value>, ApiError> {
    lock(&state)?.add_bumps(&body.id, body.n).map_err(bad)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PresenceSetBody {
    id: String,
    server_id: Option<String>,
}

async fn dev_presence(State(state): State<Arc<AppState>>, Json(body): Json<PresenceSetBody>) -> Result<Json<Value>, ApiError> {
    lock(&state)?.set_presence(&body.id, body.server_id);
    Ok(Json(json!({ "ok": true })))
}

#[derive(serde::Deserialize)]
struct DriftBody {
    times: usize,
}

async fn dev_drift(State(state): State<Arc<AppState>>, Json(body): Json<DriftBody>) -> Result<Json<Value>, ApiError> {
    let changed = lock(&state)?.drift_presence(body.times);
    Ok(Json(json!({ "changed": changed })))
}

async fn dev_roster(State(state): State<Arc<AppState>>) -> Result<Json<Vec<Player>>, ApiError> {
    Ok(Json(lock(&state)?.roster().to_vec()))
}

/// The brain as a fresh page load had it — the reload the page-living mock's
/// checks leaned on.
async fn dev_reset(State(state): State<Arc<AppState>>) -> Result<Json<Value>, ApiError> {
    lock(&state)?.reset();
    Ok(Json(json!({ "ok": true })))
}

/// The fake plugin through the REAL launch path (spawn, log, job, tick, summary)
/// — the checks' stand-in for the game, which no check ever launches. `forMs` is
/// its life; `beatMs` overrides its 1 Hz (a check asks for a silent plugin).
#[derive(serde::Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct FakeBody {
    for_ms: Option<u64>,
    beat_ms: Option<u64>,
}

async fn dev_launch_fake(State(state): State<Arc<AppState>>, body: Option<Json<FakeBody>>) -> Result<Json<SessionView>, ApiError> {
    let FakeBody { for_ms, beat_ms } = body.map(|Json(b)| b).unwrap_or_default();
    let svc = state.runtime.clone();
    blocking(move || svc.launch_fake(for_ms.unwrap_or(4000), beat_ms)).await.map_err(|e| if e.1.starts_with("a session is already running") { conflict(e.1) } else { e })
}

/// A fake SECOND client: a peer that speaks to the session server through
/// the REAL wire — a handshake naming the server the player is on, a beat every
/// second, a leave at `forMs` — standing in for another ViceM's plugin, on this
/// machine, in this process (the window), or on another machine
/// (`--session-server` is the LAN address). The thread owns the wire and reports
/// to this process's stderr; the check reads the effects — the sessions list,
/// presence — never the thread.
#[derive(serde::Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct PeerBody {
    player_id: Option<String>,
    server_id: Option<String>,
    for_ms: Option<u64>,
}

async fn dev_fake_peer(State(state): State<Arc<AppState>>, body: Option<Json<PeerBody>>) -> Result<Json<Value>, ApiError> {
    let PeerBody { player_id, server_id, for_ms } = body.map(|Json(b)| b).unwrap_or_default();
    let player = player_id.unwrap_or_else(|| "vacay_mike".into());
    let for_ms = for_ms.unwrap_or(8000);
    let wire = state
        .peer
        .lock()
        .map_err(|_| bad("peer lock poisoned".into()))?
        .clone()
        .ok_or_else(|| bad("this ViceM has no session server to speak to (--session-server, or dev)".into()))?;
    let via = state.session_server_addr.lock().map_err(|_| bad("session server lock poisoned".into()))?.clone().unwrap_or_default();
    let reply = json!({ "ok": true, "playerId": player, "serverId": server_id, "forMs": for_ms, "via": via });
    std::thread::spawn(move || run_peer(wire, player, server_id, for_ms));
    Ok(Json(reply))
}

/// The peer's life: handshake, a beat a second until `for_ms`, a leave. A failed
/// call ends it — the server's sweep ends what the thread could not.
fn run_peer(t: Wire, player: String, server: Option<String>, for_ms: u64) {
    use vicem_runtime::transport::SessionTransport;
    let hello = Hello { proto: vicem_core::session::PROTO, plugin: "fake-peer-0.1.0".into(), pid: 0, exe: "victory.exe".into(), exe_sha256: "peer".repeat(16) };
    if let Err(e) = t.handshake(&player, "victory-nvidia", "4gb-menus", &hello, server.as_deref()) {
        eprintln!("[fake-peer] {player}: the handshake failed: {e}");
        return;
    }
    let started = std::time::Instant::now();
    while (started.elapsed().as_millis() as u64) < for_ms {
        std::thread::sleep(std::time::Duration::from_millis(1000));
        if let Err(e) = t.beat(&player) {
            eprintln!("[fake-peer] {player}: a beat failed: {e}");
            return;
        }
    }
    if let Err(e) = t.leave(&player) {
        eprintln!("[fake-peer] {player}: the leave failed: {e}");
    }
}

/// Ends every session silent for the timeout — the checks' deterministic end,
/// in both books (the sweep each runs on its own tick; this is the same sweep
/// now). `afterMs` moves the clock forward for the test (5001 ends a fresh
/// session). Returns what the session server's book ended.
#[derive(serde::Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ExpireBody {
    after_ms: Option<i64>,
}

async fn dev_expire(State(state): State<Arc<AppState>>, body: Option<Json<ExpireBody>>) -> Result<Json<Value>, ApiError> {
    let after = body.and_then(|Json(b)| b.after_ms).unwrap_or(0);
    let now = vicem_runtime::home::now_ms() + after;
    let local = state.runtime.sessions.lock().map_err(|_| bad("sessions lock poisoned".into()))?.expire(now);
    let ended = told(&state)?.expire(now);
    let mut all = local;
    let only_told: Vec<String> = ended.into_iter().filter(|p| !all.contains(p)).collect();
    all.extend(only_told);
    Ok(Json(json!({ "ended": all })))
}
