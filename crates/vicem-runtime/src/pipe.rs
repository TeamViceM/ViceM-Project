//! The plugin's loopback pipe — `\\.\pipe\vicem-sixm`, JSON lines, pid-gated: the only
//! door between a running game and ViceM. One accept thread, one reader thread per
//! client, blocking I/O — two threads in practice. The gate is the pid the manager
//! recorded at launch: only that process is welcomed; a stranger gets DENY and its
//! connection closes. The user's default DACL keeps the pipe to the user's own
//! processes and PIPE_REJECT_REMOTE_CLIENTS keeps it on this machine; it never carries
//! a secret. The brain is not written here — every event goes to the sink, which is
//! the manager's `plugin_event`.

use std::{
    io::{BufRead, BufReader, Write},
    os::windows::io::FromRawHandle,
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};

use vicem_core::session::{ToPlugin, ToVicem, PROTO};

/// What the pipe saw, for the manager.
#[derive(Debug, Clone)]
pub enum PluginEvent {
    Hello(vicem_core::session::Hello),
    Title(vicem_core::session::TitleInfo),
    Beat,
    Bye,
    Left,
}

pub type Sink = Box<dyn Fn(PluginEvent) + Send + Sync>;

pub struct PipeServer {
    name: String,
    stop: Arc<Mutex<bool>>,
}

impl PipeServer {
    /// Serves `\\.\pipe\{name}` on its own thread until `stop`. `expected` is read per
    /// connection (the manager sets it at launch); `sink` receives every event.
    pub fn start(name: &str, expected: Arc<Mutex<Option<u32>>>, sink: Sink) -> Self {
        let stop = Arc::new(Mutex::new(false));
        let (n, s, k) = (name.to_string(), stop.clone(), Arc::new(sink));
        thread::spawn(move || accept_loop(&n, s, expected, k));
        Self { name: name.to_string(), stop }
    }

    /// Stops accepting: the flag, then a throwaway connection to wake a blocked
    /// accept. A reader blocked on a live client dies with its client.
    pub fn stop(&self) {
        use windows_sys::Win32::Foundation::{CloseHandle, GENERIC_READ, GENERIC_WRITE, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::Storage::FileSystem::{CreateFileW, OPEN_EXISTING};
        *self.stop.lock().unwrap() = true;
        let wide: Vec<u16> = format!(r"\\.\pipe\{}", self.name).encode_utf16().chain([0]).collect();
        let h = unsafe { CreateFileW(wide.as_ptr(), GENERIC_READ | GENERIC_WRITE, 0, std::ptr::null(), OPEN_EXISTING, 0, std::ptr::null_mut()) };
        if h != INVALID_HANDLE_VALUE {
            unsafe { CloseHandle(h) };
        }
    }
}

fn accept_loop(name: &str, stop: Arc<Mutex<bool>>, expected: Arc<Mutex<Option<u32>>>, sink: Arc<Sink>) {
    use windows_sys::Win32::Foundation::{CloseHandle, ERROR_PIPE_CONNECTED, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::Storage::FileSystem::PIPE_ACCESS_DUPLEX;
    use windows_sys::Win32::System::Pipes::{
        ConnectNamedPipe, CreateNamedPipeW, PIPE_READMODE_BYTE, PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_BYTE, PIPE_UNLIMITED_INSTANCES, PIPE_WAIT,
    };
    let pipe_name = format!(r"\\.\pipe\{name}");
    while !*stop.lock().unwrap() {
        let h = unsafe {
            CreateNamedPipeW(
                wide(&pipe_name).as_ptr(),
                PIPE_ACCESS_DUPLEX,
                PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                PIPE_UNLIMITED_INSTANCES,
                64 * 1024,
                64 * 1024,
                0,
                std::ptr::null(),
            )
        };
        if h == INVALID_HANDLE_VALUE {
            thread::sleep(Duration::from_millis(500));
            continue;
        }
        if unsafe { ConnectNamedPipe(h, std::ptr::null_mut()) } == 0 {
            // ERROR_PIPE_CONNECTED: a client arrived between the create and the connect — fine
            if unsafe { windows_sys::Win32::Foundation::GetLastError() } != ERROR_PIPE_CONNECTED {
                unsafe { CloseHandle(h) };
                continue;
            }
        }
        if *stop.lock().unwrap() {
            unsafe { CloseHandle(h) };
            break;
        }
        let (expected, sink, h) = (expected.clone(), sink.clone(), SendHandle(h));
        thread::spawn(move || serve(h, expected, sink));
    }
}

/// A pipe handle on its way to the client's thread (a raw pointer is not `Send`).
struct SendHandle(windows_sys::Win32::Foundation::HANDLE);
unsafe impl Send for SendHandle {}

/// One client: the pid gate, the welcome, then its lines until the pipe breaks.
fn serve(h: SendHandle, expected: Arc<Mutex<Option<u32>>>, sink: Arc<Sink>) {
    use windows_sys::Win32::System::Pipes::GetNamedPipeClientProcessId;
    let h = h.0;
    let mut pid = 0u32;
    let got = unsafe { GetNamedPipeClientProcessId(h, &mut pid) };
    // The manager records the pid the instant the process exists; a client faster than
    // that one instruction gets a moment to be judged before it is called a stranger.
    let expected = {
        let deadline = std::time::Instant::now() + Duration::from_secs(1);
        loop {
            let e = *expected.lock().unwrap();
            if e.is_some() || std::time::Instant::now() >= deadline {
                break e;
            }
            thread::sleep(Duration::from_millis(20));
        }
    };
    // From here the File owns the handle: it closes it on every path below.
    let mut writer = unsafe { std::fs::File::from_raw_handle(h as _) };
    if got == 0 || expected != Some(pid) {
        let _ = writeln!(writer, "{}", serde_json::to_string(&ToPlugin::Deny { reason: "not the process ViceM launched".into() }).unwrap());
        let _ = writer.flush();
        return;
    }
    let _ = writeln!(writer, "{}", serde_json::to_string(&ToPlugin::Welcome { proto: PROTO, beat_ms: 1000 }).unwrap());
    let _ = writer.flush();
    let mut reader = BufReader::new(writer.try_clone().expect("a pipe handle clones"));
    let mut line = String::new();
    let mut byed = false;
    loop {
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
        match serde_json::from_str(line.trim()) {
            Ok(ToVicem::Hello(hello)) => sink(PluginEvent::Hello(hello)),
            Ok(ToVicem::Title(t)) => sink(PluginEvent::Title(t)),
            Ok(ToVicem::Beat { .. }) => sink(PluginEvent::Beat),
            Ok(ToVicem::Bye) => {
                byed = true;
                sink(PluginEvent::Bye);
                break;
            }
            Err(_) => continue, // a bad line costs nothing
        }
    }
    if !byed {
        sink(PluginEvent::Left);
    }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use vicem_core::session::{Hello, PROTO, ToVicem};
    use crate::{home::Home, service::RuntimeService};

    fn hello(pid: u32) -> Hello {
        Hello { proto: PROTO, plugin: "test".into(), pid, exe: "victory.exe".into(), exe_sha256: "ab".repeat(32) }
    }

    /// A service whose pipe expects `expected`, a pipe server on a private name, and
    /// every event it saw. The sink IS the manager's `plugin_event` — the brain is
    /// written there, never in the pipe.
    struct Bed {
        _d: tempfile::TempDir,
        name: String,
        svc: Arc<RuntimeService>,
        events: Arc<Mutex<Vec<PluginEvent>>>,
        server: PipeServer,
    }

    fn bed(tag: &str, expected: u32) -> Bed {
        let d = tempfile::tempdir().unwrap();
        let svc = Arc::new(RuntimeService::open(Home::new(d.path().join("ViceM")), "me").unwrap());
        *svc.pipe_expected.lock().unwrap() = Some(expected);
        let events = Arc::new(Mutex::new(Vec::new()));
        let (s, e) = (svc.clone(), events.clone());
        let name = format!("vicem-sixm-test-{}-{tag}", std::process::id());
        let server = PipeServer::start(&name, svc.pipe_expected.clone(), Box::new(move |ev| {
            e.lock().unwrap().push(ev.clone());
            s.plugin_event(ev);
        }));
        Bed { _d: d, name, svc, events, server }
    }

    fn wait(what: impl Fn() -> bool) -> bool {
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(4);
        while std::time::Instant::now() < deadline {
            if what() {
                return true;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        what()
    }

    /// A raw client: connect, send lines, read one line.
    fn connect(name: &str) -> windows_sys::Win32::Foundation::HANDLE {
        use windows_sys::Win32::Foundation::{GENERIC_READ, GENERIC_WRITE, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::Storage::FileSystem::{CreateFileW, OPEN_EXISTING};
        let wide: Vec<u16> = format!(r"\\.\pipe\{name}").encode_utf16().chain([0]).collect();
        for _ in 0..100 {
            let h = unsafe { CreateFileW(wide.as_ptr(), GENERIC_READ | GENERIC_WRITE, 0, std::ptr::null(), OPEN_EXISTING, 0, std::ptr::null_mut()) };
            if h != INVALID_HANDLE_VALUE {
                return h;
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        panic!("the pipe never appeared");
    }

    fn send(h: windows_sys::Win32::Foundation::HANDLE, line: &str) {
        use windows_sys::Win32::Storage::FileSystem::WriteFile;
        let bytes = format!("{line}\n").into_bytes();
        let mut written = 0;
        unsafe { WriteFile(h, bytes.as_ptr(), bytes.len() as u32, &mut written, std::ptr::null_mut()) };
    }

    fn recv(h: windows_sys::Win32::Foundation::HANDLE) -> String {
        use windows_sys::Win32::Storage::FileSystem::ReadFile;
        let mut buf = [0u8; 4096];
        let mut n = 0;
        unsafe { ReadFile(h, buf.as_mut_ptr(), buf.len() as u32, &mut n, std::ptr::null_mut()) };
        String::from_utf8_lossy(&buf[..n as usize]).trim().to_string()
    }

    fn close(h: windows_sys::Win32::Foundation::HANDLE) {
        unsafe { windows_sys::Win32::Foundation::CloseHandle(h) };
    }

    #[test]
    fn the_launched_pid_is_welcomed_and_its_beats_counted() {
        let b = bed("a", std::process::id());
        let h = connect(&b.name);
        send(h, &serde_json::to_string(&ToVicem::Hello(hello(std::process::id()))).unwrap());
        let line = recv(h);
        assert!(line.starts_with(r#"{"t":"welcome","proto":1,"beatMs":"#), "{line}");
        assert!(wait(|| b.svc.sessions.lock().unwrap().in_game("me")), "the hello reached the brain as the local player");
        send(h, r#"{"t":"beat","seq":1}"#);
        assert!(wait(|| b.svc.sessions.lock().unwrap().get("me").is_some_and(|s| s.beats == 1)));
        let plugin = b.svc.status().unwrap().session.plugin.unwrap_or_default();
        assert!(plugin.connected && plugin.beats == 1, "the view follows: {plugin:?}");
        let evs = b.events.lock().unwrap().clone();
        assert!(matches!(&evs[0], PluginEvent::Hello(Hello { pid, .. }) if *pid == std::process::id()), "{evs:?}");
        assert!(matches!(&evs[1], PluginEvent::Beat), "{evs:?}");
        close(h);
        assert!(wait(|| !b.svc.sessions.lock().unwrap().in_game("me")), "the close ends the session");
        assert!(!b.svc.status().unwrap().session.plugin.unwrap_or_default().connected);
        assert!(b.events.lock().unwrap().iter().any(|e| matches!(e, PluginEvent::Left)), "the close is a Left");
        b.server.stop();
    }

    #[test]
    fn a_stranger_is_denied_and_nothing_reaches_the_brain() {
        let b = bed("b", 1); // pid 1 is not us
        let h = connect(&b.name);
        send(h, &serde_json::to_string(&ToVicem::Hello(hello(std::process::id()))).unwrap());
        let line = recv(h);
        assert!(line.starts_with(r#"{"t":"deny""#), "{line}");
        std::thread::sleep(std::time::Duration::from_millis(200));
        assert!(!b.svc.sessions.lock().unwrap().in_game("me"));
        assert!(b.events.lock().unwrap().is_empty(), "{}", b.events.lock().unwrap().len());
        close(h);
        b.server.stop();
    }

    #[test]
    fn a_bad_line_costs_nothing() {
        let b = bed("c", std::process::id());
        let h = connect(&b.name);
        send(h, "this is not json");
        send(h, &serde_json::to_string(&ToVicem::Hello(hello(std::process::id()))).unwrap());
        assert!(recv(h).starts_with(r#"{"t":"welcome""#), "the welcome is there");
        assert!(wait(|| b.svc.sessions.lock().unwrap().in_game("me")), "the good line after the bad one still reached the brain");
        close(h);
        b.server.stop();
    }
}
