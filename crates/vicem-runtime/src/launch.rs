//! The launch and the stop. `std::process::Command` builds the environment
//! and the inheritable handles; the job object is raw windows-sys with
//! KILL_ON_JOB_CLOSE, so a ViceM that dies takes the game with it. The game's stdout
//! and stderr go to a FILE and stdin is NUL — never a pipe (a pipe killed the game
//! within seconds). The marker and the scan prove the game folder stayed read-only.

use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    time::{Duration, Instant, SystemTime},
};

use crate::home::{Home, now_ms};

/// A process ViceM started, inside a job that dies with ViceM.
pub struct Launched {
    pub child: Child,
    pub pid: u32,
    pub log: PathBuf,
    pub started_ms: i64,
    pub in_job: bool,
    job: Option<Job>,
}

struct Job(windows_sys::Win32::Foundation::HANDLE);

// a handle is a number; the job travels with the Launched into the service's mutex
unsafe impl Send for Job {}

impl Job {
    fn kill_on_close() -> Result<Self, String> {
        use windows_sys::Win32::System::JobObjects::{
            CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
            SetInformationJobObject,
        };
        let h = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        if h.is_null() {
            return Err("CreateJobObjectW failed".into());
        }
        let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let ok = unsafe {
            SetInformationJobObject(h, JobObjectExtendedLimitInformation, &info as *const _ as *const _, std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32)
        };
        if ok == 0 {
            return Err("SetInformationJobObject failed".into());
        }
        Ok(Job(h))
    }

    fn assign(&self, child: &Child) -> Result<(), String> {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::System::JobObjects::AssignProcessToJobObject;
        let ok = unsafe { AssignProcessToJobObject(self.0, child.as_raw_handle() as _) };
        if ok == 0 {
            return Err("AssignProcessToJobObject failed".into());
        }
        Ok(())
    }

    fn terminate(&self) -> Result<(), String> {
        use windows_sys::Win32::System::JobObjects::TerminateJobObject;
        if unsafe { TerminateJobObject(self.0, 1) } == 0 {
            return Err(format!("TerminateJobObject failed: {}", std::io::Error::last_os_error()));
        }
        Ok(())
    }
}

impl Drop for Job {
    fn drop(&mut self) {
        use windows_sys::Win32::Foundation::CloseHandle;
        unsafe { CloseHandle(self.0) }; // KILL_ON_JOB_CLOSE fires here
    }
}

/// Starts `program` with `args`; the environment is the parent's with `env` over it;
/// stdout and stderr → `log` (created, truncated), stdin → NUL. Then the job.
///
/// The child runs for a few milliseconds before the job assignment (std's `Command`
/// offers no suspended start) — the game's first milliseconds are the Rust runtime's
/// start and the CLI parse; nothing is spawned in them. Noted, accepted.
pub fn spawn(program: &str, args: &[&str], env: &BTreeMap<String, String>, log: &Path) -> Result<Launched, String> {
    spawn_in(program, args, env, log, None)
}

/// `spawn` with a working folder — a build runs in its source folder (rustup reads
/// the repo's `rust-toolchain.toml` from there).
pub fn spawn_in(program: &str, args: &[&str], env: &BTreeMap<String, String>, log: &Path, cwd: Option<&Path>) -> Result<Launched, String> {
    if let Some(parent) = log.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    // append, not truncate: a build's log already carries ViceM's own lines by the
    // time the command runs (a session's log is a fresh path, so the same thing)
    let out = fs::OpenOptions::new().create(true).append(true).open(log).map_err(|e| format!("{}: {e}", log.display()))?;
    let err = out.try_clone().map_err(|e| e.to_string())?;
    let mut command = Command::new(program);
    command.args(args).envs(env).stdin(Stdio::null()).stdout(Stdio::from(out)).stderr(Stdio::from(err));
    if let Some(dir) = cwd {
        command.current_dir(dir);
    }
    let child = command.spawn().map_err(|e| format!("{program}: {e}"))?;
    let pid = child.id();
    let started_ms = now_ms();
    let job = Job::kill_on_close()?;
    job.assign(&child)?;
    Ok(Launched { child, pid, log: log.to_path_buf(), started_ms, in_job: true, job: Some(job) })
}

/// The environment block `CreateProcessW` takes — only used by the raw path and the
/// test; kept here so the shape is written once: `K=V\0` entries, sorted, `\0` at the end.
pub fn env_block(overlay: &BTreeMap<String, String>) -> Vec<u16> {
    let mut keys: BTreeMap<String, String> = std::env::vars().collect();
    for (k, v) in overlay {
        keys.insert(k.clone(), v.clone());
    }
    let mut block: Vec<u16> = Vec::new();
    for (k, v) in keys {
        block.extend(format!("{k}={v}\0").encode_utf16());
    }
    block.push(0);
    block
}

impl Launched {
    pub fn alive(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }

    pub fn terminate_job(&mut self) -> Result<(), String> {
        match &self.job {
            Some(job) => job.terminate(),
            None => Ok(()),
        }
    }

    /// `Some(code)` once the process has ended.
    pub fn exit_code(&mut self) -> Option<i32> {
        self.child.try_wait().ok().flatten().and_then(|s| s.code())
    }
}

/// How a run ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum How {
    ClosedByUser,
    Ended,
    Terminated,
}

/// The graceful stop: `WM_CLOSE` to the window (what the user's close does → exit 0),
/// up to `grace`; then — never while the saves are being written — the job.
pub fn stop(l: &mut Launched, saves_dir: &Path, grace: Duration) -> Result<(Option<i32>, How), String> {
    close_window(l.pid);
    let deadline = Instant::now() + grace;
    while Instant::now() < deadline {
        if let Some(status) = l.child.try_wait().map_err(|e| e.to_string())? {
            return Ok((status.code(), if status.code() == Some(0) { How::ClosedByUser } else { How::Ended }));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    // the saves: never terminate while they move (up to 30 s more)
    let hard = Instant::now() + Duration::from_secs(30);
    while Instant::now() < hard && !saves_quiet(saves_dir, Duration::from_millis(1500)) {
        if let Some(status) = l.child.try_wait().map_err(|e| e.to_string())? {
            return Ok((status.code(), How::Ended));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    l.terminate_job()?;
    let status = l.child.wait().map_err(|e| e.to_string())?;
    Ok((status.code(), How::Terminated))
}

/// `WM_CLOSE` to every visible top-level window of `pid`.
pub fn close_window(pid: u32) -> bool {
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowThreadProcessId, IsWindowVisible, PostMessageW, WM_CLOSE};
    unsafe extern "system" fn cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let mut owner = 0u32;
        GetWindowThreadProcessId(hwnd, &mut owner);
        if owner as LPARAM == lparam && IsWindowVisible(hwnd) != 0 {
            PostMessageW(hwnd, WM_CLOSE, 0 as WPARAM, 0 as LPARAM);
        }
        1 // keep enumerating
    }
    let ok = unsafe { EnumWindows(Some(cb), pid as LPARAM) };
    ok != 0
}

/// The newest mtime under `dir` is older than `quiet_for` (or there is no dir).
pub fn saves_quiet(dir: &Path, quiet_for: Duration) -> bool {
    let mut newest: Option<SystemTime> = None;
    for entry in walkdir::WalkDir::new(dir).into_iter().flatten() {
        if let Ok(m) = entry.metadata() {
            if let Ok(t) = m.modified() {
                newest = Some(newest.map_or(t, |n| n.max(t)));
            }
        }
    }
    match newest {
        None => true,
        Some(n) => SystemTime::now().duration_since(n).map(|d| d >= quiet_for).unwrap_or(true),
    }
}

/// The reference file written BEFORE a launch; its mtime is what the scan compares to.
pub fn write_marker(home: &Home, id: &str) -> Result<PathBuf, String> {
    let marker = home.runtime_dir(id).join("marker-before");
    fs::write(&marker, b"").map_err(|e| format!("{}: {e}", marker.display()))?;
    Ok(marker)
}

/// Every file under `root` modified after the marker — the read-only proof. Metadata
/// only (the rule for game folders).
pub fn scan_newer_than(root: &Path, marker: &Path) -> Result<Vec<PathBuf>, String> {
    let after = fs::metadata(marker).and_then(|m| m.modified()).map_err(|e| format!("{}: {e}", marker.display()))?;
    let mut newer = Vec::new();
    for entry in walkdir::WalkDir::new(root).into_iter().flatten() {
        if let Ok(m) = entry.metadata() {
            if m.is_file() && m.modified().map(|t| t > after).unwrap_or(false) {
                newer.push(entry.path().to_path_buf());
            }
        }
    }
    Ok(newer)
}

pub fn read_only_after(root: &Path, marker: &Path) -> Result<bool, String> {
    Ok(scan_newer_than(root, marker)?.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::backup::backup_saves;
    use std::collections::BTreeMap;

    fn home() -> (tempfile::TempDir, Home) {
        let d = tempfile::tempdir().unwrap();
        let h = Home::new(d.path().join("ViceM"));
        h.ensure_runtime("t").unwrap();
        (d, h)
    }

    fn wait_for(mut f: impl FnMut() -> bool, ms: u64) -> bool {
        let deadline = Instant::now() + Duration::from_millis(ms);
        while Instant::now() < deadline {
            if f() {
                return true;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        f()
    }

    #[test]
    fn a_spawned_process_is_in_the_job_and_its_output_is_in_a_file() {
        let (_d, h) = home();
        let log = h.logs_dir("t").join("spawn.log");
        let mut launched = spawn("cmd.exe", &["/c", "echo vicem-spawn-test & ping -n 30 127.0.0.1 >nul"], &BTreeMap::new(), &log).unwrap();
        assert!(launched.pid > 0);
        assert!(launched.in_job, "assigned to the job object");
        assert!(wait_for(|| fs::read_to_string(&log).map(|s| s.contains("vicem-spawn-test")).unwrap_or(false), 10_000), "stdout landed in the file");
        assert!(launched.alive());
        launched.terminate_job().unwrap();
        assert!(wait_for(|| !launched.alive(), 5_000), "the job kill ends it");
        assert!(fs::read_to_string(&log).unwrap().contains("vicem-spawn-test"), "the log survives the kill");
    }

    #[test]
    fn the_env_is_overlaid_and_the_block_is_terminated() {
        let mut env = BTreeMap::new();
        env.insert("VICTORY_LOG".into(), "info".into());
        let block = env_block(&env);
        let s = String::from_utf16_lossy(&block);
        assert!(s.contains("VICTORY_LOG=info"));
        assert!(s.to_uppercase().contains("PATH="), "the parent environment is inherited");
        assert!(block.len() >= 2 && block[block.len() - 1] == 0 && block[block.len() - 2] == 0, "the block ends with two NULs");
    }

    #[test]
    fn the_marker_scan_finds_only_files_written_after_it() {
        let (_d, h) = home();
        let game = tempfile::tempdir().unwrap();
        fs::write(game.path().join("old.txt"), b"x").unwrap();
        fs::create_dir(game.path().join("sub")).unwrap();
        fs::write(game.path().join("sub").join("older.bin"), b"x").unwrap();
        std::thread::sleep(Duration::from_millis(30));
        let marker = write_marker(&h, "t").unwrap();
        std::thread::sleep(Duration::from_millis(30));
        fs::write(game.path().join("sub").join("new.txt"), b"y").unwrap();
        let newer = scan_newer_than(game.path(), &marker).unwrap();
        assert_eq!(newer.len(), 1, "{newer:?}");
        assert!(newer[0].ends_with("new.txt"));
        assert!(!read_only_after(game.path(), &marker).unwrap());
    }

    #[test]
    fn the_saves_backup_keeps_ten() {
        let (_d, h) = home();
        let saves = h.saves_dir("t");
        fs::create_dir_all(&saves).unwrap();
        fs::write(saves.join("profile.sav"), b"save").unwrap();
        for _ in 0..12 {
            std::thread::sleep(Duration::from_millis(5));
            backup_saves(&h, "t").unwrap().expect("a backup");
        }
        let mut kept: Vec<String> = fs::read_dir(h.backups_dir("t")).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| n.starts_with("saves-")).collect();
        kept.sort();
        assert_eq!(kept.len(), 10, "{kept:?}");
        assert_eq!(fs::read(h.backups_dir("t").join(kept.last().unwrap()).join("profile.sav")).unwrap(), b"save");
    }

    #[test]
    fn a_missing_saves_dir_backs_up_nothing() {
        let (_d, h) = home();
        assert!(backup_saves(&h, "t").unwrap().is_none());
    }

    #[test]
    fn the_saves_are_quiet_when_nothing_moves() {
        let (_d, h) = home();
        assert!(saves_quiet(&h.saves_dir("t"), Duration::from_millis(500)), "no dir: quiet");
        fs::create_dir_all(h.saves_dir("t")).unwrap();
        fs::write(h.saves_dir("t").join("a"), b"1").unwrap();
        assert!(!saves_quiet(&h.saves_dir("t"), Duration::from_millis(500)), "just written: not quiet");
    }
}
