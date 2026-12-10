//! The plugin's thread: the pipe, ViceM's lines, the beats, the title — ONE thread
//! in the host process, nothing ever blocked but the poll's own sleep (see
//! `pipe::available` for why nothing is left pending). One body for the DLL (`run`:
//! the hello is this process's own) and the fake (`run_as`: a supplied hello, a
//! deadline, an optional fake title). Every failure is quiet — one line in the log
//! under ViceM's home, never a cost to the host.

use std::{
    fs::OpenOptions,
    io::Write,
    path::{Path, PathBuf},
    sync::atomic::Ordering,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use vicem_core::session::{Hello, TitleInfo, PROTO};

use crate::{
    pipe,
    state::{Out, Plugin, State, SHUTTING_DOWN},
};

const CONNECT_EVERY: Duration = Duration::from_millis(500);
/// ViceM has the pipe ready before the launch, in practice; a minute is plenty.
const CONNECT_FOR: Duration = Duration::from_secs(60);
const TICK_EVERY: Duration = Duration::from_millis(50);
/// The title is mapped a few seconds into the process; looked for this often.
const TITLE_EVERY: Duration = Duration::from_millis(250);
/// Exit codes of the fake (the DLL ignores them).
pub const EXIT_OK: i32 = 0;
pub const EXIT_NO_PIPE: i32 = 2;
pub const EXIT_WRITE_FAILED: i32 = 3;

/// `%VICEM_HOME%` (the tests) or `%LOCALAPPDATA%\ViceM`, then `plugin\vicem-sixm.log`,
/// appended. Nothing anywhere to write → nothing.
fn log_line(text: &str) {
    let home = std::env::var("VICEM_HOME")
        .or_else(|_| std::env::var("LOCALAPPDATA").map(|la| format!(r"{la}\ViceM")))
        .unwrap_or_default();
    if home.is_empty() {
        return;
    }
    let dir = PathBuf::from(home).join("plugin");
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let ms = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(dir.join("vicem-sixm.log")) {
        let _ = writeln!(f, "{ms} {text}");
    }
}

fn now_ms() -> u64 {
    use windows_sys::Win32::System::SystemInformation::GetTickCount64;
    unsafe { GetTickCount64() }
}

/// `DllMain`'s thread caught a panic: one line, never a word to the host.
pub fn log_panic() {
    log_line("the thread panicked — stopped");
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn sha256_file(path: &Path) -> Option<String> {
    use sha2::{Digest, Sha256};
    let bytes = std::fs::read(path).ok()?;
    Some(hex(&Sha256::digest(&bytes)))
}

/// The hash of the running exe — the fake's `exeSha256`.
pub fn sha256_of_self() -> String {
    std::env::current_exe().ok().and_then(|p| sha256_file(&p)).unwrap_or_default()
}

/// The hello of the process we find ourselves in: its pid, its exe's name and hash.
fn own_hello() -> Option<Hello> {
    use windows_sys::Win32::System::LibraryLoader::GetModuleFileNameW;
    use windows_sys::Win32::System::Threading::GetCurrentProcessId;
    let mut buf = [0u16; 1024];
    let n = unsafe { GetModuleFileNameW(std::ptr::null_mut(), buf.as_mut_ptr(), buf.len() as u32) } as usize;
    let exe_path = String::from_utf16_lossy(&buf[..n]);
    Some(Hello {
        proto: PROTO,
        plugin: format!("sixm-{}", env!("CARGO_PKG_VERSION")),
        pid: unsafe { GetCurrentProcessId() },
        exe: Path::new(&exe_path).file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "unknown".into()),
        exe_sha256: sha256_file(Path::new(&exe_path))?,
    })
}

/// The title among the layer's `victory-image-*.dll` modules: the game's executable
/// image, by far the largest (the real launch maps the 120 MB title and four title
/// DLLs of ≤ 1 MB — and `prepare` sets IMAGE_FILE_DLL on all five, so the flag tells
/// nothing). Candidates are `(name, base, size)`; the largest wins.
pub fn pick_title(candidates: Vec<(String, usize, u64)>) -> Option<(String, usize, u64)> {
    candidates.into_iter().max_by_key(|(_, _, size)| *size)
}

/// The mapped title, once the layer has mapped it: `victory-image-<blake3>-<hash>.dll`
/// with its base and size (`pick_title` says which module is the title). Read from the
/// module list — no handle to the game, no game memory.
pub(crate) fn title_mapped() -> Option<TitleInfo> {
    use windows_sys::Win32::System::ProcessStatus::{EnumProcessModules, GetModuleBaseNameW, GetModuleInformation, MODULEINFO};
    use windows_sys::Win32::System::Threading::GetCurrentProcess;
    use windows_sys::Win32::Foundation::HMODULE;
    let proc = unsafe { GetCurrentProcess() };
    // the module list of a game process is long but bounded; grow once if it overflows
    let mut mods: Vec<HMODULE> = vec![std::ptr::null_mut(); 1024];
    let mut needed = 0u32;
    if unsafe { EnumProcessModules(proc, mods.as_mut_ptr(), (mods.len() * std::mem::size_of::<HMODULE>()) as u32, &mut needed) } == 0 {
        return None;
    }
    if needed as usize / std::mem::size_of::<HMODULE>() > mods.len() {
        mods.resize(needed as usize / std::mem::size_of::<HMODULE>() + 16, std::ptr::null_mut());
        if unsafe { EnumProcessModules(proc, mods.as_mut_ptr(), (mods.len() * std::mem::size_of::<HMODULE>()) as u32, &mut needed) } == 0 {
            return None;
        }
    }
    let count = (needed as usize / std::mem::size_of::<HMODULE>()).min(mods.len());
    let mut name = [0u16; 260];
    let mut candidates = Vec::new();
    for m in &mods[..count] {
        let n = unsafe { GetModuleBaseNameW(proc, *m, name.as_mut_ptr(), name.len() as u32) } as usize;
        let name = String::from_utf16_lossy(&name[..n]);
        if !name.starts_with("victory-image-") || !name.to_ascii_lowercase().ends_with(".dll") {
            continue;
        }
        let mut info: MODULEINFO = unsafe { std::mem::zeroed() };
        if unsafe { GetModuleInformation(proc, *m, &mut info, std::mem::size_of_val(&info) as u32) } != 0 {
            candidates.push((name, info.lpBaseOfDll as usize, info.SizeOfImage as u64));
        }
    }
    pick_title(candidates).map(|(image, base, size)| TitleInfo { image, base: format!("0x{base:x}"), size })
}

/// The DLL's thread body: this process's hello, no deadline, the real title.
pub fn run(name: &str) {
    if let Some(hello) = own_hello() {
        run_as(name, hello, None, None, false);
    }
}

/// The loop. `for_ms` ends it with a BYE (the fake); `beat_ms` overrides the period
/// ViceM's welcome set once beating (the fake, for a check); `fake_title` sends a
/// made-up TITLE once welcomed (the fake). Returns the fake's exit code.
pub fn run_as(name: &str, hello: Hello, for_ms: Option<u64>, beat_ms: Option<u64>, fake_title: bool) -> i32 {
    let start = Instant::now();
    let deadline = for_ms.map(Duration::from_millis);
    log_line(&format!("loaded · pid {} · {}", hello.pid, hello.exe));

    // 1 the pipe, waited for
    let until = CONNECT_FOR.min(deadline.unwrap_or(CONNECT_FOR));
    let mut file = loop {
        match pipe::connect(name) {
            Some(f) => break f,
            None if SHUTTING_DOWN.load(Ordering::Relaxed) || start.elapsed() >= until => {
                log_line("no pipe — leaving");
                return EXIT_NO_PIPE;
            }
            None => std::thread::sleep(CONNECT_EVERY.min(until.saturating_sub(start.elapsed()))),
        }
    };

    // 2 the hello, then a reader feeding ViceM's lines to the loop
    let mut sm = Plugin::new(hello);
    if pipe::write_line(&mut file, &sm.connected()).is_err() {
        log_line("the hello would not write");
        return EXIT_WRITE_FAILED;
    }
    log_line("the pipe is open · hello sent");
    // 2 the loop: ViceM's lines (polled — see pipe::available), the title, the beats —
    //   until ViceM stops us, the pipe ends, a write fails, or the deadline says bye
    let mut pending: Vec<u8> = Vec::new();
    let mut last_title = Instant::now();
    let mut title_tried = false;
    let mut beat_set = false;
    let mut welcomed = false;
    let mut code = EXIT_OK;
    loop {
        std::thread::sleep(TICK_EVERY);
        // what ViceM wrote, if anything; a missing pipe is the end
        match pipe::available(&file) {
            Ok(0) => {}
            Ok(n) => {
                if pipe::take(&mut file, n, &mut pending).is_err() {
                    code = EXIT_WRITE_FAILED;
                    log_line("the pipe would not read");
                    break;
                }
                while let Some(i) = pending.iter().position(|&b| b == b'\n') {
                    let line = String::from_utf8_lossy(&pending[..i]).into_owned();
                    pending.drain(..=i);
                    sm.on_line(line.trim(), now_ms());
                }
            }
            Err(_) => {
                sm.on_eof();
                log_line("the pipe ended");
                break;
            }
        }
        if sm.state == State::Stopped {
            log_line("stopped by ViceM");
            break;
        }
        if let (Some(ms), State::Beating, false) = (beat_ms, sm.state, beat_set) {
            sm.set_beat_ms(ms);
            beat_set = true;
        }
        if sm.state == State::Beating && !welcomed {
            welcomed = true;
            log_line(&format!("welcome · beating every {} ms", sm.beat_ms()));
        }
        if sm.state == State::Beating && !title_tried && last_title.elapsed() >= TITLE_EVERY {
            last_title = Instant::now();
            let t = if fake_title { Some(TitleInfo { image: "victory-image-fake.dll".into(), base: "0x10000000".into(), size: 4096 }) } else { title_mapped() };
            if let Some(t) = t {
                title_tried = true;
                if let Some(l) = sm.title_found(t.clone()) {
                    if pipe::write_line(&mut file, &l).is_err() {
                        code = EXIT_WRITE_FAILED;
                        break;
                    }
                    log_line(&format!("title {} at {} ({} bytes)", t.image, t.base, t.size));
                }
            }
        }
        let mut broke = false;
        for Out::Line(l) in sm.on_tick(now_ms()) {
            if pipe::write_line(&mut file, &l).is_err() {
                code = EXIT_WRITE_FAILED;
                broke = true;
            }
        }
        if broke {
            log_line("a beat would not write");
            break;
        }
        if deadline.is_some_and(|d| start.elapsed() >= d) {
            if pipe::write_line(&mut file, &sm.bye()).is_err() {
                code = EXIT_WRITE_FAILED;
            }
            log_line("bye — the deadline");
            break;
        }
    }
    code
}
