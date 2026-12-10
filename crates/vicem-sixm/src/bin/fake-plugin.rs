//! vicem-fake-plugin — the real protocol as a client, no game. Run through ViceM's
//! launch path by `POST /v1/dev/launch-fake`, so the pid gate, the pipe, the brain
//! and the presence all run unmodified; the suite never launches the game.
//!
//!   --pipe <name>   the pipe to look for (default vicem-sixm)
//!   --for <ms>      say BYE and exit after this long (default 10 s)
//!   --beat-ms <ms>  the beat period, instead of ViceM's welcome's (a check's clock)
//!   --title         send a made-up TITLE line once welcomed

use vicem_core::session::{Hello, PROTO};
use vicem_sixm::thread;

fn main() {
    let mut pipe = "vicem-sixm".to_string();
    let mut for_ms: u64 = 10_000;
    let mut beat_ms: Option<u64> = None;
    let mut title = false;
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "--pipe" => pipe = args.next().unwrap_or_default(),
            "--for" => for_ms = args.next().and_then(|v| v.parse().ok()).unwrap_or(for_ms),
            "--beat-ms" => beat_ms = args.next().and_then(|v| v.parse().ok()),
            "--title" => title = true,
            _ => {}
        }
    }
    let hello = Hello {
        proto: PROTO,
        plugin: format!("fake-{}", env!("CARGO_PKG_VERSION")),
        pid: std::process::id(),
        exe: "vicem-fake-plugin.exe".into(),
        exe_sha256: thread::sha256_of_self(),
    };
    std::process::exit(thread::run_as(&pipe, hello, Some(for_ms), beat_ms, title));
}
