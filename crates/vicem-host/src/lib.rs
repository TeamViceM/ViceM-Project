//! vicem-host — the launcher's whole service, hosted: the brain, the runtime
//! manager, the session book, the plugin's pipe, the two ticks and the router
//! with every route — everything the dev server did except binding a socket.
//! Two transports drive the SAME router: `vicem-masterlist` serves it over TCP
//! (`axum::serve`), the Tauri shell pushes requests through it in-process
//! (`Host::call`, behind one command). The rule — one brain, two
//! transports — holds down to the route table: a route added once is reachable
//! from both by existing.

pub mod app;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::{http::StatusCode, Router};
use serde_json::{json, Value};
use tower::ServiceExt;
use vicem_core::masterlist::MasterlistService;
use vicem_core::partner::PartnerSessions;
use vicem_core::session::SessionService;
use vicem_core::store::Store;
use vicem_runtime::home::Home;
use vicem_runtime::pipe::PipeServer;
use vicem_runtime::service::RuntimeService;
use vicem_runtime::transport::{HttpTransport, SessionTransport};

pub const DEFAULT_SEED: u64 = 7;
pub const DEFAULT_PIPE: &str = "vicem-sixm";
pub const DEFAULT_PLAYER: &str = "me";
/// `TICK_MS` in vicem-core.
const TICK: Duration = Duration::from_millis(4000);
/// The runtime manager's rhythm (the plugin beats at 1 Hz; the log is read at it).
const RUNTIME_TICK: Duration = Duration::from_millis(1000);

/// Who this ViceM's own plugin session — and a fake peer — speaks to.
#[derive(Debug, Clone)]
pub enum SessionServer {
    /// Nobody (a ViceM that launches no game for a platform yet).
    None,
    /// This process's own router (the window): no socket at all.
    InProcess,
    /// An HTTP session server, `host:port` — the dev server: `--session-server`,
    /// or with `--dev` itself (a `0.0.0.0` bind read as 127.0.0.1).
    Http(String),
}

pub struct Options {
    pub dev: bool,
    pub seed: u64,
    pub home: PathBuf,
    pub game_dir: Option<PathBuf>,
    /// The pipe's name; `None` never hosts one (a second ViceM on the box).
    pub pipe: Option<String>,
    pub player: String,
    pub session_server: SessionServer,
    /// What `/v1/status` says this host is reached as (the bind address, or
    /// "in-process").
    pub addr: String,
    /// Where the partner hand-off lives; `None` = the fixed public folder
    /// (`vicem_runtime::partner::dir`). The tests name their own.
    pub partner_dir: Option<PathBuf>,
}

/// How ViceM speaks to a session server — `SessionTransport` with two carriers:
/// HTTP to an address, or through the router in-process (the window). The
/// router's handle is captured inside the runtime at `start`; the tick and peer
/// threads block on it — they have no runtime of their own.
#[derive(Clone)]
pub enum Wire {
    Http(HttpTransport),
    Router { router: Router, handle: tokio::runtime::Handle },
}

impl SessionTransport for Wire {
    fn handshake(&self, player: &str, runtime: &str, profile: &str, hello: &vicem_core::session::Hello, server: Option<&str>) -> Result<(), String> {
        let mut body = json!({ "playerId": player, "runtime": runtime, "profile": profile, "hello": hello });
        if let Some(s) = server {
            body["serverId"] = Value::String(s.to_string());
        }
        self.post("/v1/session/handshake", body).map(|_| ())
    }
    fn beat(&self, session: &str) -> Result<(), String> {
        self.post("/v1/session/beat", json!({ "session": session })).map(|_| ())
    }
    fn leave(&self, session: &str) -> Result<(), String> {
        self.post("/v1/session/leave", json!({ "session": session })).map(|_| ())
    }
}

impl Wire {
    /// One POST; a refusal is the route's own words.
    pub fn post(&self, path: &str, body: Value) -> Result<Value, String> {
        let (status, value) = match self {
            Wire::Http(t) => {
                let value = t.post(path, body)?;
                (StatusCode::OK, value)
            }
            Wire::Router { router, handle } => handle.block_on(send(router.clone(), "POST", path, Some(body)))?,
        };
        if status.is_client_error() || status.is_server_error() {
            return Err(words(status, &value, path));
        }
        Ok(value)
    }
}

pub struct Host {
    pub state: Arc<app::AppState>,
    pub router: Router,
    /// The pipe's accept thread runs until the process ends; this keeps it.
    _pipe_server: Option<PipeServer>,
}

impl Host {
    /// The wire a fake peer speaks on (the checks' two-machine stand-in).
    pub fn peer(&self) -> Option<Wire> {
        self.state.peer.lock().ok().and_then(|p| p.clone())
    }

    /// One request through the router, in-process — the Tauri command's body.
    /// The status and the JSON come back together; the caller decides what a
    /// refusal is (the transport throws, the check handle reads both).
    pub async fn call(&self, method: &str, path: &str, body: Option<Value>) -> Result<(StatusCode, Value), String> {
        send(self.router.clone(), method, path, body).await
    }
}

/// The route's own words for a refusal — the `{ "error": … }` body, or the path.
fn words(status: StatusCode, body: &Value, path: &str) -> String {
    body.get("error").and_then(Value::as_str).map(str::to_string).unwrap_or_else(|| format!("{path} → {status}"))
}

async fn send(router: Router, method: &str, path: &str, body: Option<Value>) -> Result<(StatusCode, Value), String> {
    let body = body.unwrap_or_else(|| json!({})).to_string(); // the browser's `body ?? {}`
    let req = axum::http::Request::builder()
        .method(method)
        .uri(path)
        .header("content-type", "application/json")
        .body(axum::body::Body::from(body))
        .map_err(|e| e.to_string())?;
    // a Router's error type is Infallible — there is nothing to map
    let res = match router.oneshot(req).await {
        Ok(res) => res,
        Err(e) => match e {},
    };
    let status = res.status();
    let bytes = axum::body::to_bytes(res.into_body(), usize::MAX).await.map_err(|e| e.to_string())?;
    let value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    Ok((status, value))
}

/// Builds the whole service: the brain, the runtime manager (its home, its game
/// folder), the pipe, the session book, the router, the wire to a session
/// server, and the two ticks (the simulation every 4 s on a tokio task, the
/// manager at 1 Hz on its own thread). Must run inside a tokio runtime — the
/// brain's task is spawned on it and an in-process wire keeps its handle.
pub async fn start(o: Options) -> Result<Host, String> {
    let service = Arc::new(Mutex::new(MasterlistService::new(o.seed)));
    let home = Home::new(o.home);
    // the personal stores' file, beside state.json — the UI's keys, owned here
    let store_path = home.store_path();
    let store = Arc::new(Mutex::new(Store::open(&store_path)?));
    let runtime = Arc::new(RuntimeService::open(home, &o.player)?);
    if let Some(dir) = &o.game_dir {
        runtime.set_game_dir(dir.clone())?;
    }
    // The pipe the game's plugin will knock on: hosted from here on, before any
    // launch — the accept thread runs until the process ends. Every event goes
    // to the manager; the manager writes the brain.
    let pipe_server = o.pipe.as_deref().map(|name| {
        runtime.set_pipe_name(name);
        let sink_for = runtime.clone();
        PipeServer::start(name, runtime.pipe_expected.clone(), Box::new(move |ev| sink_for.plugin_event(ev)))
    });
    // the session server's own book — written by every ViceM's transport; swept
    // on the runtime tick like the manager's
    let session_book = Arc::new(Mutex::new(SessionService::default()));
    // the partner hand-off: one record, and a folder that is the same in the dev
    // loop and in the shipped app (the tests name their own)
    let partner_dir = o.partner_dir.clone().unwrap_or_else(vicem_runtime::partner::dir);
    let partner_book = Arc::new(Mutex::new(PartnerSessions::default()));
    let state = Arc::new(app::AppState {
        service: service.clone(),
        runtime: runtime.clone(),
        session_server: session_book.clone(),
        dev: o.dev,
        addr: o.addr.clone(),
        pipe: o.pipe.clone(),
        session_server_addr: Mutex::new(None),
        peer: Mutex::new(None),
        store: store.clone(),
        store_path: store_path.clone(),
        partner: partner_book.clone(),
        partner_dir: partner_dir.clone(),
    });
    let router = app::router(state.clone());
    // a hand-off still in its time when ViceM starts is honoured; an old one goes
    vicem_runtime::partner::adopt(&partner_book, &partner_dir, vicem_runtime::home::now_ms())?;
    // Who ViceM tells about the plugin
    let (addr, wire) = match o.session_server {
        SessionServer::None => (None, None),
        SessionServer::InProcess => (Some("in-process".to_string()), Some(Wire::Router { router: router.clone(), handle: tokio::runtime::Handle::current() })),
        SessionServer::Http(a) => {
            // a server listening on EVERY interface is reached at loopback — 0.0.0.0
            // is a bind address, not one to connect to
            let a = match a.rsplit_once(':') {
                Some(("0.0.0.0", port)) => format!("127.0.0.1:{port}"),
                _ => a,
            };
            let (host, port) = a
                .rsplit_once(':')
                .and_then(|(h, p)| p.parse::<u16>().ok().map(|p| (h.to_string(), p)))
                .ok_or_else(|| format!("the session server {a} is not host:port"))?;
            (Some(a), Some(Wire::Http(HttpTransport { host, port })))
        }
    };
    *state.peer.lock().map_err(|_| "peer lock poisoned".to_string())? = wire.clone();
    runtime.set_transport(wire.map(|w| Box::new(w) as Box<dyn SessionTransport>));
    *state.session_server_addr.lock().map_err(|_| "session server lock poisoned".to_string())? = addr.clone();
    println!("vicem-host: seed {}{}", o.seed, if o.dev { " · dev routes on" } else { "" });
    println!(
        "  home {} · pipe {} · session server {}",
        runtime.home.root.display(),
        o.pipe.as_deref().map(|n| format!("{n} (hosted)")).unwrap_or_else(|| "off".into()),
        addr.as_deref().unwrap_or("none")
    );
    // the simulation breathes on its own clock
    let ticker = service.clone();
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(TICK);
        loop {
            interval.tick().await;
            if let Ok(mut svc) = ticker.lock() {
                svc.tick();
            }
        }
    });
    // the runtime manager reads the log and ends sessions on its own thread: the
    // marker scan at the end of a run walks the game folder. The session server's
    // book is swept on the same beat.
    let ticker = runtime.clone();
    let book = session_book.clone();
    let partner = partner_book.clone();
    let partner_dir = partner_dir.clone();
    std::thread::Builder::new()
        .name("runtime-tick".into())
        .spawn(move || loop {
            if let Err(e) = ticker.tick() {
                eprintln!("runtime tick: {e}");
            }
            if let Ok(mut b) = book.lock() {
                b.expire(vicem_runtime::home::now_ms());
            }
            // the partner's word, its silence, the hand-off's end
            if let Err(e) = vicem_runtime::partner::sweep(&partner, &partner_dir, vicem_runtime::home::now_ms()) {
                eprintln!("partner sweep: {e}");
            }
            std::thread::sleep(RUNTIME_TICK);
        })
        .map_err(|e| e.to_string())?;
    Ok(Host { state, router, _pipe_server: pipe_server })
}

#[cfg(test)]
mod tests {
    use super::*;
    use vicem_core::session::{Hello, PROTO};

    /// A host nobody listens to: a scratch home, no pipe, speaking to itself.
    async fn host(dev: bool) -> (tempfile::TempDir, Host) {
        let d = tempfile::tempdir().unwrap();
        let h = start(Options {
            dev,
            seed: 7,
            home: d.path().join("ViceM"),
            game_dir: None,
            pipe: None,
            player: "me".into(),
            session_server: SessionServer::InProcess,
            addr: "in-process".into(),
            partner_dir: Some(d.path().join("partner")),
        })
        .await
        .unwrap();
        (d, h)
    }

    async fn status_of(r: Result<(StatusCode, Value), String>) -> u16 {
        r.unwrap().0.as_u16()
    }

    #[tokio::test]
    async fn the_router_answers_in_process() {
        let (_d, h) = host(true).await;
        let servers = h.call("GET", "/v1/servers", None).await.unwrap().1;
        assert_eq!(servers.as_array().unwrap().len(), 20);
        let presence = h.call("POST", "/v1/presence", Some(json!({ "ids": ["vacay_mike"] }))).await.unwrap().1;
        assert_eq!(presence[0]["id"], "vacay_mike");
        assert_eq!(status_of(h.call("GET", "/v1/dev/events", None).await).await, 200);
        let (status, body) = h.call("POST", "/v1/runtime/build/stop", None).await.unwrap();
        assert_eq!(status.as_u16(), 400);
        assert_eq!(body["error"], "no build is running", "a refusal is the route's own words");
        let (_d, h) = host(false).await;
        assert_eq!(status_of(h.call("GET", "/v1/dev/events", None).await).await, 404, "no dev routes without dev");
    }

    /// The window's wire: a session reaches the book through the router, from a
    /// thread with no runtime of its own (the tick thread's situation).
    #[tokio::test]
    async fn a_session_reaches_the_book_through_the_router() {
        let (_d, h) = host(true).await;
        let wire = h.peer().expect("this host speaks in-process");
        let hello = Hello { proto: PROTO, plugin: "test".into(), pid: 1, exe: "victory.exe".into(), exe_sha256: "ab".repeat(32) };
        std::thread::spawn(move || wire.handshake("vacay_mike", "victory-nvidia", "4gb-menus", &hello, Some("kelly-cnr")).unwrap())
            .join()
            .unwrap();
        let list = h.call("GET", "/v1/sessions", None).await.unwrap().1;
        assert_eq!(list[0]["playerId"], "vacay_mike");
        assert_eq!(list[0]["serverId"], "kelly-cnr");
        assert!(matches!(h.peer(), Some(Wire::Router { .. })));
    }

    /// The personal stores: every write lands in the file under the home, every
    /// read comes from the same map — the browser loop and the window share it.
    #[tokio::test]
    async fn the_store_round_trips_through_the_router_and_lands_in_the_file() {
        let (d, h) = host(true).await;
        assert_eq!(h.call("GET", "/v1/store", None).await.unwrap().1, json!({}), "a fresh home is an empty store");
        h.call("PUT", "/v1/store/vicem.friends", Some(json!(["a", "b"]))).await.unwrap();
        assert_eq!(h.call("GET", "/v1/store", None).await.unwrap().1["vicem.friends"], json!(["a", "b"]));
        h.call("POST", "/v1/store", Some(json!({ "vicem.x": 1, "vicem.onboarded": true }))).await.unwrap();
        assert_eq!(h.call("GET", "/v1/store/vicem.profile", None).await.unwrap().0.as_u16(), 405, "one key is written or removed, never read alone — the boot reads the whole map");
        assert_eq!(h.call("DELETE", "/v1/store/vicem.x", None).await.unwrap().1["ok"], true);
        let on_disk = Store::open(&d.path().join("ViceM").join("store.json")).unwrap();
        assert_eq!(on_disk.get("vicem.friends"), Some(&json!(["a", "b"])));
        assert_eq!(on_disk.get("vicem.onboarded"), Some(&json!(true)));
        assert!(on_disk.get("vicem.x").is_none());
    }

    #[tokio::test]
    async fn a_query_runs_through_the_router_to_done_and_an_unknown_one_is_404() {
        let (_d, h) = host(true).await;
        let (status, ticket) = h.call("POST", "/v1/servers/query", Some(json!({}))).await.unwrap();
        assert_eq!(status, StatusCode::OK, "{ticket}");
        let id = ticket["queryId"].as_u64().unwrap();
        assert!(ticket["batch"]["done"].as_bool() == Some(false) && ticket["batch"]["total"].as_u64() == Some(20), "the open returns its first read: {ticket}");
        let mut got = std::collections::BTreeSet::new();
        let mut cursor = 0usize;
        let mut reads = 0;
        let batch = loop {
            let (_, b) = h.call("GET", &format!("/v1/servers/query/{id}?cursor={cursor}"), None).await.unwrap();
            for s in b["servers"].as_array().unwrap() {
                got.insert(s["id"].as_str().unwrap().to_string());
            }
            cursor = b["cursor"].as_u64().unwrap() as usize;
            reads += 1;
            assert!(reads < 60, "the pass never ended: {b}");
            if b["done"].as_bool() == Some(true) {
                break b;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        };
        assert!(batch["answered"].as_u64() == Some(20) && got.len() == 20, "{batch}");
        let (status, gone) = h.call("GET", "/v1/servers/query/999999?cursor=0", None).await.unwrap();
        assert_eq!(status, StatusCode::NOT_FOUND, "{gone}");
        let (status, _) = h.call("DELETE", &format!("/v1/servers/query/{id}"), None).await.unwrap();
        assert_eq!(status, StatusCode::OK);
        let (status, gone) = h.call("GET", &format!("/v1/servers/query/{id}?cursor=0"), None).await.unwrap();
        assert_eq!(status, StatusCode::NOT_FOUND, "a closed query is gone: {gone}");
        let (_, ping) = h.call("POST", "/v1/servers/ping", Some(json!({ "id": "kelly-cnr" }))).await.unwrap();
        assert!((8..=220).contains(&ping["ping"].as_u64().unwrap()), "{ping}");
    }

    /// A connect by code, end to end through the router: the hand-off is written and
    /// read back from the folder, a refused one leaves it alone, a second connect
    /// replaces it, Leave takes it away, and the seam exists without dev.
    #[tokio::test]
    async fn a_partner_connect_writes_the_hand_off_and_leave_clears_it() {
        let (d, h) = host(true).await;
        let folder = d.path().join("partner");
        assert_eq!(h.call("GET", "/v1/partner/session", None).await.unwrap().1, Value::Null, "nothing is armed");
        let (status, s) = h.call("POST", "/v1/partner/join", Some(json!({ "code": "K7QM2X", "server": "their-vps", "name": "me" }))).await.unwrap();
        assert_eq!(status, StatusCode::OK);
        assert_eq!((s["state"].as_str(), s["server"].as_str()), (Some("waiting"), Some("their-vps:30120")));
        let text = std::fs::read_to_string(folder.join("session.txt")).unwrap();
        assert!(text.contains("code=K7QM2X") && text.contains("server=their-vps:30120"), "{text}");
        let (status, body) = h.call("POST", "/v1/partner/join", Some(json!({ "code": "bad code!", "server": "x", "name": "me" }))).await.unwrap();
        assert_eq!(status.as_u16(), 400, "a code is checked: {body}");
        assert!(folder.join("session.txt").is_file(), "a refused connect leaves the hand-off that was there");
        let (_, s) = h.call("POST", "/v1/partner/join", Some(json!({ "code": "", "server": "10.0.0.4:7777", "name": "me", "ttlMs": 5 }))).await.unwrap();
        assert_eq!((s["state"].as_str(), s["code"].as_str(), s["server"].as_str()), (Some("waiting"), Some(""), Some("10.0.0.4:7777")), "a second connect replaces the first");
        assert_eq!(s["expiresMs"].as_i64().unwrap() - s["sinceMs"].as_i64().unwrap(), 5, "under dev a check may shorten a life");
        let (_, s) = h.call("GET", "/v1/partner/session", None).await.unwrap();
        assert_eq!(s["server"], "10.0.0.4:7777");
        h.call("POST", "/v1/partner/leave", None).await.unwrap();
        assert!(!folder.join("session.txt").exists(), "Leave takes a waiting hand-off away");
        assert_eq!(h.call("GET", "/v1/partner/session", None).await.unwrap().1, Value::Null);
        let (_d, h) = host(false).await;
        assert_eq!(status_of(h.call("GET", "/v1/partner/session", None).await).await, 200, "the seam routes exist without dev");
        assert_eq!(status_of(h.call("POST", "/v1/dev/partner-fake", None).await).await, 404, "the fake is a dev route");
    }
}
