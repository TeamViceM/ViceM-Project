//! vicem-masterlist — the launcher's service over HTTP (the first
//! transport; the Tauri shell is the second, in-process over the same router).
//! The service itself is `vicem-host`; this binary parses arguments, starts the
//! host and serves its router on a socket.
//!
//! ```text
//! vicem-masterlist                      # 127.0.0.1:8901, no dev routes
//! vicem-masterlist --dev                # the check handle over the wire
//! vicem-masterlist --addr 127.0.0.1:8901 --seed 7
//! vicem-masterlist --dev --home D:\vicem-home --game-dir F:\game
//! vicem-masterlist --dev --addr 0.0.0.0:8901 --home … --game-dir …   # two machines
//! ```
//!
//! With `--dev` the manager's transport is told to post to this very server
//! ("ViceM ⇄ the local dev server"): one process in both roles, two session
//! brains — the manager's, written by the pipe, and the session server's,
//! written by the transports. The browser dev loop talks to it from
//! http://localhost:1420 (CORS below); the Vite plugin spawns it so `pnpm dev`
//! stays one command.

use std::path::PathBuf;

use vicem_host::{Options, SessionServer, DEFAULT_PIPE, DEFAULT_PLAYER, DEFAULT_SEED};
use vicem_runtime::home::Home;

const DEFAULT_ADDR: &str = "127.0.0.1:8901";

struct Args {
    dev: bool,
    addr: String,
    seed: u64,
    home: Option<String>,
    game_dir: Option<String>,
    pipe: Option<String>,
    no_pipe: bool,
    player: String,
    session_server: Option<String>,
}

fn parse_args() -> Result<Args, String> {
    let (mut addr, mut seed) = (None, None);
    let mut a = Args {
        dev: false,
        addr: String::new(),
        seed: 0,
        home: None,
        game_dir: None,
        pipe: None,
        no_pipe: false,
        player: DEFAULT_PLAYER.into(),
        session_server: None,
    };
    let mut it = std::env::args().skip(1);
    while let Some(arg) = it.next() {
        match arg.as_str() {
            "--dev" => a.dev = true,
            "--addr" => addr = Some(it.next().ok_or("--addr needs host:port")?),
            "--seed" => seed = Some(it.next().ok_or("--seed needs a number")?.parse().map_err(|_| "--seed needs a number")?),
            "--home" => a.home = Some(it.next().ok_or("--home needs a folder")?),
            "--game-dir" => a.game_dir = Some(it.next().ok_or("--game-dir needs a folder")?),
            "--pipe" => a.pipe = Some(it.next().ok_or("--pipe needs a name")?),
            "--no-pipe" => a.no_pipe = true,
            "--player" => a.player = it.next().ok_or("--player needs an id")?,
            "--session-server" => a.session_server = Some(it.next().ok_or("--session-server needs host:port")?),
            "--help" | "-h" => {
                print_help();
                std::process::exit(0);
            }
            other => return Err(format!("unknown argument {other:?} (see --help)")),
        }
    }
    a.addr = addr.unwrap_or_else(|| DEFAULT_ADDR.into());
    a.seed = seed.unwrap_or(DEFAULT_SEED);
    Ok(a)
}

fn print_help() {
    println!("vicem-masterlist — the masterlist service over HTTP, hosting the runtime manager");
    println!("  --dev                      serve /v1/dev/* (the check handle)");
    println!("  --addr <a>                 bind address (default {DEFAULT_ADDR})");
    println!("  --seed <n>                 the simulation's seed (default {DEFAULT_SEED})");
    println!("  --home <dir>               ViceM's home (default %LOCALAPPDATA%\\ViceM)");
    println!("  --game-dir <dir>           the game folder (Settings → Game otherwise)");
    println!("  --pipe <name>              the plugin pipe's name (default {DEFAULT_PIPE})");
    println!("  --no-pipe                  never host the pipe (a second ViceM on the box)");
    println!("  --player <id>              whose game this ViceM launches (default {DEFAULT_PLAYER})");
    println!("  --session-server <h:p>     the SixM session server (default: this one with --dev)");
    println!("  --help");
}

#[tokio::main]
async fn main() {
    let args = match parse_args() {
        Ok(a) => a,
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(2);
        }
    };
    let home = match &args.home {
        Some(h) => Home::new(PathBuf::from(h)),
        None => match Home::default_location() {
            Ok(h) => Home::new(h),
            Err(e) => {
                eprintln!("error: {e}");
                std::process::exit(2);
            }
        },
    };
    // Who ViceM tells about the plugin: `--session-server`, or with `--dev` this very
    // server ("ViceM ⇄ the local dev server"); nobody without either.
    let session_server = match (args.session_server.clone(), args.dev) {
        (Some(a), _) => SessionServer::Http(a),
        (None, true) => SessionServer::Http(args.addr.clone()),
        (None, false) => SessionServer::None,
    };
    let host = match vicem_host::start(Options {
        dev: args.dev,
        seed: args.seed,
        home: home.root,
        game_dir: args.game_dir.as_deref().map(PathBuf::from),
        pipe: if args.no_pipe { None } else { Some(args.pipe.clone().unwrap_or_else(|| DEFAULT_PIPE.into())) },
        player: args.player.clone(),
        session_server,
        addr: args.addr.clone(),
        partner_dir: None,
    })
    .await
    {
        Ok(h) => h,
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(2);
        }
    };
    let listener = match tokio::net::TcpListener::bind(&args.addr).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("error: cannot bind {}: {e}", args.addr);
            std::process::exit(2);
        }
    };
    println!(
        "  listening on http://{} — GET / for the endpoint list",
        listener.local_addr().map(|a| a.to_string()).unwrap_or_else(|_| args.addr.clone())
    );
    // the browser dev loop is a different origin (localhost:1420); the window
    // talks to the service in-process, never over this port
    let cors = tower_http::cors::CorsLayer::new()
        .allow_origin(tower_http::cors::Any)
        .allow_methods(tower_http::cors::Any)
        .allow_headers(tower_http::cors::Any);
    let app = host.router.layer(cors);
    if let Err(e) = axum::serve(listener, app).await {
        eprintln!("error: {e}");
        std::process::exit(1);
    }
}
