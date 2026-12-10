//! Tauri shell for ViceM — the spine's second transport. The window hosts the
//! SAME service the dev server hosts (`vicem-host`): the brain, the runtime
//! manager, the session book, the pipe, the ticks and the router — in-process,
//! no socket. ONE command drives that router: the UI's `tauriTransport` sends
//! `{ method, path, body }` and gets `{ status, body }` back — the route's own
//! words on a refusal, exactly as over TCP. The window is the app while it is
//! open (it hosts the pipe): the dev loop's own service must not run beside it.

use std::path::PathBuf;

use serde_json::{json, Value};
use vicem_host::{Host, Options, SessionServer, DEFAULT_PIPE, DEFAULT_PLAYER, DEFAULT_SEED};
use vicem_runtime::home::Home;

/// One request through the host's router, in-process. The status travels with
/// the body: the UI's transport throws on a refusal (the words), the check
/// handle reads both.
#[tauri::command]
async fn vicem(host: tauri::State<'_, Host>, method: String, path: String, body: Option<Value>) -> Result<Value, String> {
    let (status, body) = host.call(&method, &path, body).await?;
    Ok(json!({ "status": status.as_u16(), "body": body }))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // the home: VICEM_HOME (the dev loop's `.env.local`, read by scripts/tauri-dev.mjs),
    // else the real one under %LOCALAPPDATA%
    let home = match std::env::var("VICEM_HOME") {
        Ok(h) => Home::new(PathBuf::from(h)),
        Err(_) => match Home::default_location() {
            Ok(h) => Home::new(h),
            Err(e) => {
                eprintln!("error: {e}");
                std::process::exit(2);
            }
        },
    };
    let options = Options {
        dev: cfg!(debug_assertions), // the check handle exists in a dev build, never in a release
        seed: DEFAULT_SEED,
        home: home.root,
        game_dir: std::env::var("VICEM_GAME_DIR").ok().map(PathBuf::from),
        pipe: Some(DEFAULT_PIPE.into()),
        player: DEFAULT_PLAYER.into(),
        session_server: SessionServer::InProcess,
        addr: "in-process".into(),
        partner_dir: None,
    };
    let host = match tauri::async_runtime::block_on(vicem_host::start(options)) {
        Ok(h) => h,
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(2);
        }
    };
    tauri::Builder::default()
        .manage(host)
        .invoke_handler(tauri::generate_handler![vicem])
        .run(tauri::generate_context!())
        .expect("error while running ViceM");
}
