//! vicem-sixm — ViceM's plugin inside the game process (the online seam, phase A).
//!
//! Loaded by the stock compat layer from its mods folder as a plain DLL (no export is
//! asked for). `DllMain` only starts a thread: the thread connects to ViceM's loopback
//! pipe, says HELLO, reports the mapped title once it appears, and beats at 1 Hz until
//! the pipe breaks. NO network, NO hooks, NO game memory, NO thread in the game's
//! script context (phase B). Every failure is silent — a plugin must never cost the
//! game a frame. Part of the open client.

#![cfg(windows)]

pub use vicem_core::session::{Hello, TitleInfo, ToPlugin, ToVicem, PROTO};

mod state;
pub mod pipe;
pub mod partner;
pub mod thread;

pub use state::{Out, Plugin, State};

/// The DLL entry point. Starts the thread on load and nothing else — the loader
/// lock is held here, so nothing that can wait belongs in this body.
#[no_mangle]
pub extern "system" fn DllMain(_inst: *mut u8, reason: u32, _reserved: *mut u8) -> i32 {
    const DLL_PROCESS_ATTACH: u32 = 1;
    const DLL_PROCESS_DETACH: u32 = 0;
    if reason == DLL_PROCESS_ATTACH {
        std::thread::spawn(|| {
            // a panic must never unwind into the host: catch it and leave one line
            if std::panic::catch_unwind(|| thread::run(&pipe::default_name())).is_err() {
                thread::log_panic();
            }
        });
    } else if reason == DLL_PROCESS_DETACH {
        state::SHUTTING_DOWN.store(true, std::sync::atomic::Ordering::Relaxed);
    }
    1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_state_machine_says_hello_then_beats_and_stops_on_deny() {
        let mut sm = Plugin::new(Hello { proto: PROTO, plugin: "test".into(), pid: 7, exe: "victory.exe".into(), exe_sha256: "00".repeat(32) });
        assert_eq!(sm.connected(), r#"{"t":"hello","proto":1,"plugin":"test","pid":7,"exe":"victory.exe","exeSha256":"0000000000000000000000000000000000000000000000000000000000000000"}"#);
        assert_eq!(sm.state, State::AwaitingWelcome);
        assert!(sm.on_tick(0).is_empty(), "no beats before the welcome");
        sm.on_line(r#"{"t":"welcome","proto":1,"beatMs":1000}"#, 0);
        assert_eq!(sm.state, State::Beating);
        assert_eq!(sm.on_tick(1000), vec![Out::Line(r#"{"t":"beat","seq":1}"#.to_string())]);
        assert_eq!(sm.on_tick(1500), vec![], "one beat per period");
        assert_eq!(sm.on_tick(2000), vec![Out::Line(r#"{"t":"beat","seq":2}"#.to_string())]);
        sm.on_line(r#"{"t":"deny","reason":"x"}"#, 2500);
        assert_eq!(sm.state, State::Stopped);
        assert_eq!(sm.on_tick(3000), vec![]);
        let mut sm = Plugin::new(Hello { proto: PROTO, plugin: "t".into(), pid: 1, exe: "e".into(), exe_sha256: "0".repeat(64) });
        sm.on_line(r#"{"t":"welcome","proto":2,"beatMs":1}"#, 0);
        assert_eq!(sm.state, State::Stopped, "an old protocol is refused");
        sm.on_eof();
        assert_eq!(sm.state, State::Stopped);
    }

    #[test]
    fn the_beat_clock_starts_at_the_welcome() {
        // the machine's clock is its uptime — hours in; a welcome that did not
        // stamp it would let a long period beat at once
        let mut sm = Plugin::new(Hello { proto: PROTO, plugin: "t".into(), pid: 1, exe: "e".into(), exe_sha256: "0".repeat(64) });
        sm.connected();
        sm.on_line(r#"{"t":"welcome","proto":1,"beatMs":1000}"#, 7_200_000);
        sm.set_beat_ms(3_600_000); // the fake's silent ask
        assert!(sm.on_tick(7_200_050).is_empty(), "no beat at once");
        assert!(sm.on_tick(10_799_999).is_empty());
        assert_eq!(sm.on_tick(10_800_000), vec![Out::Line(r#"{"t":"beat","seq":1}"#.to_string())], "one period after the welcome");
    }

    #[test]
    fn the_title_is_sent_once_it_is_mapped() {
        let mut sm = Plugin::new(Hello { proto: PROTO, plugin: "t".into(), pid: 1, exe: "e".into(), exe_sha256: "0".repeat(64) });
        sm.on_line(r#"{"t":"welcome","proto":1,"beatMs":1000}"#, 0);
        assert_eq!(
            sm.title_found(TitleInfo { image: "victory-image-b99f876b.dll".into(), base: "0x7ffa8d100000".into(), size: 1 }),
            Some(r#"{"t":"title","image":"victory-image-b99f876b.dll","base":"0x7ffa8d100000","size":1}"#.to_string())
        );
        assert_eq!(sm.title_found(TitleInfo { image: "again".into(), base: "0x".into(), size: 2 }), None, "once");
    }

    #[test]
    fn the_title_is_the_largest_image_module_not_the_first() {
        // a real launch: the layer maps FIVE victory-image-*.dll modules —
        // the title (the game's executable image, 120 MB) and four title DLLs (≤ 1 MB),
        // and `prepare` sets IMAGE_FILE_DLL on all of them — the largest is the title
        let pick = |c: Vec<(&str, usize, u64)>| thread::pick_title(c.into_iter().map(|(n, b, s)| (n.to_string(), b, s)).collect());
        let c = vec![("victory-image-2d3fbea0ca5034e7.dll", 0x7ffad8a40000usize, 900_000u64), ("victory-image-b99f876b74d4a77f-p2f9ea84c.dll", 0x7ffaa93d0000, 126_000_000), ("victory-image-45d7eba75627fecc.dll", 0x7ffab79e0000, 1_000_000)];
        let t = pick(c.clone()).expect("a title");
        assert_eq!(t.0, "victory-image-b99f876b74d4a77f-p2f9ea84c.dll");
        assert_eq!((t.1, t.2), (0x7ffaa93d0000usize, 126_000_000u64));
        assert!(pick(vec![]).is_none(), "nothing mapped yet");
        // in this test process no such module exists — the lookup is quiet
        assert!(thread::title_mapped().is_none());
    }

    #[test]
    fn a_host_process_can_load_the_dll() {
        // The unit form: DllMain spawns its thread and returns; the thread finds no
        // pipe, logs one line, and keeps retrying quietly until the host exits.
        let dll = std::env::var("VICEM_SIXM_DLL").unwrap_or_else(|_| {
            let p = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../target/debug/vicem_sixm.dll");
            p.to_string_lossy().into_owned()
        });
        if !std::path::Path::new(&dll).is_file() {
            eprintln!("no DLL at {dll} — run cargo build -p vicem-sixm first");
            return;
        }
        let home = tempfile::tempdir().unwrap();
        std::env::set_var("VICEM_HOME", home.path());
        // a pipe that does not exist: this test never talks to a running ViceM's
        std::env::set_var("VICEM_PIPE", format!("vicem-sixm-test-none-{}", std::process::id()));
        use windows_sys::Win32::System::LibraryLoader::LoadLibraryW;
        let wide: Vec<u16> = dll.encode_utf16().chain([0]).collect();
        let h = unsafe { LoadLibraryW(wide.as_ptr()) };
        assert!(!h.is_null(), "the DLL loads");
        let log = home.path().join("plugin").join("vicem-sixm.log");
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        while !log.is_file() && std::time::Instant::now() < deadline {
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        let text = std::fs::read_to_string(&log).unwrap_or_default();
        eprintln!("{text}");
        assert!(text.contains("loaded"), "the thread ran and wrote its line");
    }
}
