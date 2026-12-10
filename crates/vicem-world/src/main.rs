//! vicem-world — the read-only map-query service.
//!
//! Runs the world model of `vicem_core::world` behind HTTP so ViceM's
//! server browser talks to a real service instead of a mock. This is the
//! first SixM *server* component; the masterlist service will be a sibling.
//!
//! ```text
//! vicem-world                        # the embedded fixture world
//! vicem-world --feed <dir>           # a SixNG export feed (see world.rs)
//! vicem-world --addr 127.0.0.1:8900  # default: 127.0.0.1:8900
//! ```

mod app;

use std::path::PathBuf;

use vicem_core::world::{FixtureWorld, SixNgWorld, WorldStats, WorldSource};

const DEFAULT_ADDR: &str = "127.0.0.1:8900";

struct Args {
    feed: Option<PathBuf>,
    addr: String,
}

fn parse_args() -> Result<Args, String> {
    let mut feed = None;
    let mut addr = None;
    let mut it = std::env::args().skip(1);
    while let Some(arg) = it.next() {
        match arg.as_str() {
            "--feed" => feed = Some(PathBuf::from(it.next().ok_or("--feed needs a path")?)),
            "--addr" => addr = Some(it.next().ok_or("--addr needs host:port")?),
            "--help" | "-h" => {
                print_help();
                std::process::exit(0);
            }
            other => return Err(format!("unknown argument {other:?} (see --help)")),
        }
    }
    Ok(Args { feed, addr: addr.unwrap_or_else(|| DEFAULT_ADDR.into()) })
}

fn print_help() {
    println!("vicem-world — read-only map-query service");
    println!("  --feed <dir>   load a SixNG export feed (placements/, roads/, lights.jsonl, interiors.jsonl)");
    println!("  --addr <a>     bind address (default {DEFAULT_ADDR})");
    println!("  --help");
}

fn load(args: &Args) -> Result<(Box<dyn WorldSource>, String, WorldStats), String> {
    match &args.feed {
        Some(dir) => {
            let world = SixNgWorld::from_dir(dir)?;
            let stats = world.stats();
            Ok((Box::new(world), format!("feed {}", dir.display()), stats))
        }
        None => {
            let world = FixtureWorld::build();
            let stats = world.stats();
            Ok((Box::new(world), "embedded fixture (synthetic)".into(), stats))
        }
    }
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
    let (world, source, stats) = match load(&args) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(2);
        }
    };
    println!("vicem-world: {source}");
    println!(
        "  placements {} ({} resolved) · map files {} · nodes {} · links {} · junctions {} ({} signalised) · lights {} · interiors {}",
        stats.placements,
        stats.resolved_placements,
        stats.map_files,
        stats.road_nodes,
        stats.road_links,
        stats.junctions,
        stats.signalised_junctions,
        stats.lights,
        stats.interiors,
    );

    let state = app::AppState { world, source };
    let listener = match tokio::net::TcpListener::bind(&args.addr).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("error: cannot bind {}: {e}", args.addr);
            std::process::exit(2);
        }
    };
    println!("  listening on http://{} — GET / for the endpoint list", listener.local_addr().map(|a| a.to_string()).unwrap_or_else(|_| args.addr.clone()));
    if let Err(e) = axum::serve(listener, app::router(state)).await {
        eprintln!("error: {e}");
        std::process::exit(1);
    }
}
