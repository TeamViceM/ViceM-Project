//! vicem-fake-partner — a stand-in for a partner's in-game client: it waits for
//! the hand-off ViceM wrote, reports a status once a second, and leaves. Started
//! by `POST /v1/dev/partner-fake` with the folder ViceM uses; never shipped.
//!
//!   --dir <path>    the partner folder (ViceM names it)
//!   --for <ms>      how long it stays in the session (default 8 s)
//!   --players <n>   what it reports (default 2)
//!   --fail <text>   report a failure with these words instead
//!   --silent        stop reporting once in the session

use std::time::{Duration, Instant};

use vicem_sixm::partner::{FakePartner, Options, Step};

fn main() {
    let mut dir = None;
    let mut for_ms = 8_000;
    let mut players = 2;
    let mut fail = None;
    let mut silent = false;
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "--dir" => dir = args.next(),
            "--for" => for_ms = args.next().and_then(|v| v.parse().ok()).unwrap_or(for_ms),
            "--players" => players = args.next().and_then(|v| v.parse().ok()).unwrap_or(players),
            "--fail" => fail = args.next(),
            "--silent" => silent = true,
            _ => {}
        }
    }
    let Some(dir) = dir else {
        eprintln!("--dir <path> is required");
        std::process::exit(2);
    };
    let path = std::path::PathBuf::from(dir);
    let mut fake = FakePartner::new(Options { for_ms, players, fail, silent, ..Options::default() });
    let started = Instant::now();
    // said once: `Connecting` also covers the beats between the read and the session
    let mut said = false;
    loop {
        let step = match fake.tick(&path, Instant::now(), started.elapsed()) {
            Ok(step) => step,
            Err(e) => {
                eprintln!("[fake-partner] {e}");
                std::process::exit(1);
            }
        };
        if let Step::Connecting = step {
            if !said {
                let h = fake.handoff().expect("it just read one");
                println!("[fake-partner] read the hand-off: code={} server={} name={}", h.code, h.server, h.name);
                said = true;
            }
        }
        if step.done() {
            break;
        }
        // a second per report once it has the hand-off; a quick look until then
        std::thread::sleep(if fake.handoff().is_some() { Duration::from_millis(1_000) } else { Duration::from_millis(100) });
    }
}
