//! The runtime manager: one object the dev server and the Tauri shell both host.
//! Holds the home, the catalog, the state, the running process, its parser, the
//! sessions brain and the pipe's expected pid. `tick` is called at 1 Hz by the host.

use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use vicem_core::session::SessionService;

use crate::{
    agility, backup,
    build::{self, Tail},
    catalog::{Catalog, Entry, Profile, catalog},
    home::{self, AgilityRecord, Home, Install, RuntimeState},
    launch::{self, How, Launched},
    pipe::PluginEvent,
    posture::{self, Posture, ScanVerdict},
    preflight::{self, Preflight},
    prewarm::{self, PreWarmProgress, PreWarmRecord},
    telemetry::{Parser, Peaks, Telemetry},
    transport::SessionTransport,
};

pub const PIPE_NAME: &str = "vicem-sixm";
/// Our plugin's file name in the home's plugin folder and in the mods folder.
pub const PLUGIN_DLL: &str = "vicem-sixm.dll";

/// One point on the strip's sparkline: 1 Hz while running, the last three minutes kept.
const SAMPLES: usize = 180;
/// The graceful stop waits this long for the window to close before the job ends it.
const STOP_GRACE: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sample {
    pub at_ms: i64,
    pub fps: Option<f32>,
    pub vram_mb: Option<u32>,
    pub committed_mb: Option<u32>,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionView {
    /// `idle` | `running`
    pub phase: String,
    pub since_ms: Option<i64>,
    pub elapsed_ms: i64,
    pub fake: bool,
    pub telemetry: Telemetry,
    pub peaks: Peaks,
    pub notable: Vec<String>,
    pub samples: Vec<Sample>,
    /// The plugin's state (the pipe fills it).
    pub plugin: Option<PluginView>,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginView {
    pub connected: bool,
    pub beats: u64,
    pub title_image: Option<String>,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub started_ms: i64,
    pub ended_ms: i64,
    pub elapsed_ms: i64,
    pub how: String,
    pub exit_code: Option<i32>,
    pub warn: u32,
    pub error: u32,
    pub story_load: bool,
    pub files_opened: u32,
    pub peaks: Peaks,
    pub files_written: Vec<PathBuf>,
    pub backup: Option<PathBuf>,
    pub fake: bool,
    pub plugin: Option<PluginView>,
    /// The launch offered the plugin to the game (ours was in the mods folder).
    #[serde(default)]
    pub plugin_offered: bool,
    pub log: PathBuf,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryView {
    pub entry: Entry,
    pub install: Option<Install>,
    pub agility: Option<AgilityRecord>,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModsView {
    pub dir: PathBuf,
    /// Our plugin is built — `<home>\plugin\vicem-sixm.dll` exists (what the launch installs).
    pub built: bool,
    /// Our plugin is in the mods folder (the last launch put it there).
    pub installed: bool,
    /// The other DLLs the layer will load — names only, never touched.
    pub foreign: Vec<String>,
}

/// The last build from source, kept in the state: what it built, how it went,
/// where its log is. `exit` is the build command's; `error` is ViceM's own words when
/// the build did not get as far as a command (the fetch, the unpack, the install) or
/// was stopped.
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildRecord {
    pub stamp: String,
    pub started_ms: i64,
    pub finished_ms: i64,
    pub exit: Option<i32>,
    pub error: Option<String>,
    pub log: PathBuf,
}

/// The build while it runs: the phase in words and the log's last lines.
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildProgress {
    /// `fetching` | `unpacking` | `building` | `installing`
    pub phase: String,
    pub since_ms: i64,
    pub log_tail: Vec<String>,
}

/// One build in flight, owned by the service; the thread runs the steps.
struct BuildJob {
    phase: String,
    since_ms: i64,
    tail: Tail,
    log: PathBuf,
    stop: Arc<AtomicBool>,
}

/// One pre-warm in flight: the layer's `preload` child, its log fed to the parser
/// at 1 Hz; the tick finalizes it when it ends.
struct PreWarmJob {
    child: Launched,
    parser: Parser,
    tail: LogTail,
    started_ms: i64,
    /// The install's build stamp when it started — what its cache is keyed on.
    stamp: Option<String>,
    stopped: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeStatus {
    pub home: PathBuf,
    pub pipe: String,
    pub game_dir: Option<PathBuf>,
    pub entries: Vec<EntryView>,
    pub preflight: Option<Preflight>,
    pub profile: Option<String>,
    pub posture: Posture,
    pub mods: ModsView,
    pub session: SessionView,
    /// Every run that ended, newest first — the checks' stand-ins included (`fake`).
    pub sessions: Vec<SessionSummary>,
    pub build: Option<BuildRecord>,
    pub build_progress: Option<BuildProgress>,
    pub prewarm: Option<PreWarmRecord>,
    pub prewarm_progress: Option<PreWarmProgress>,
}

/// Reads the log file from where it stopped last time; keeps a partial line.
#[derive(Default)]
struct LogTail {
    offset: u64,
    partial: String,
}

/// How many runs the history keeps. At the cap the oldest CHECK RUN goes first — the
/// suite's stand-ins never push a real session out of the history.
const SESSIONS_KEPT: usize = 50;

fn is_check_run(v: &serde_json::Value) -> bool {
    v.get("fake").and_then(|f| f.as_bool()).unwrap_or(false)
}

/// The history's trim: newest first, at most `SESSIONS_KEPT` rows, a check run
/// leaving before any real run.
fn keep_newest(sessions: &mut Vec<serde_json::Value>) {
    while sessions.len() > SESSIONS_KEPT {
        let oldest_check_run = sessions.iter().rposition(is_check_run).unwrap_or(sessions.len() - 1);
        sessions.remove(oldest_check_run);
    }
}

impl LogTail {
    fn read(&mut self, path: &Path, parser: &mut Parser) {
        let Ok(mut f) = fs::File::open(path) else { return };
        use std::io::{Read, Seek, SeekFrom};
        if f.seek(SeekFrom::Start(self.offset)).is_err() {
            return;
        }
        let mut bytes = Vec::new();
        if f.read_to_end(&mut bytes).is_err() {
            return;
        }
        self.offset += bytes.len() as u64;
        self.partial.push_str(&String::from_utf8_lossy(&bytes));
        let mut rest = self.partial.as_str();
        while let Some(i) = rest.find('\n') {
            let (line, tail) = rest.split_at(i);
            parser.feed(line.trim_end_matches('\r'));
            rest = &tail[1..];
        }
        self.partial = rest.to_string();
    }
}

/// One run's reader state, reset at every launch.
#[derive(Default)]
struct Run {
    parser: Parser,
    tail: LogTail,
    samples: Vec<Sample>,
    last_sample_ms: i64,
    fake: bool,
    marker: Option<PathBuf>,
    backup: Option<PathBuf>,
    /// The marker scan's verdict of the LAST run that ended (survives the reset).
    last_scan: Option<ScanVerdict>,
    plugin: PluginView,
    /// A plugin said HELLO during this run (the view's `connected` is the live flag —
    /// false again once it leaves, which every run's plugin does at the game's exit).
    plugin_seen: bool,
    /// The launch put our plugin in the mods folder.
    plugin_offered: bool,
}

pub struct RuntimeService {
    pub home: Home,
    pub player: String,
    /// The layer's stock mods folder (`mods_dir()` at open) — ours goes there at a launch.
    pub mods_dir: PathBuf,
    /// The compiled-in catalog; behind a lock because a test bends an entry.
    catalog: Mutex<Catalog>,
    state: Mutex<RuntimeState>,
    /// Some while a process ViceM started is running. Locked BEFORE `run`, everywhere.
    launched: Mutex<Option<Launched>>,
    run: Mutex<Run>,
    pub sessions: Arc<Mutex<SessionService>>,
    /// The one pid the pipe accepts a hello from while a session runs.
    pub pipe_expected: Arc<Mutex<Option<u32>>>,
    /// The pipe's name: what the status reports and the fake is pointed at (`VICEM_PIPE`
    /// at open — a test's private pipe — else the one ViceM hosts; the host may set it).
    pipe_name: Mutex<String>,
    /// Who tells the session server what the plugin did (None: nobody — the brain alone).
    transport: Mutex<Option<Box<dyn SessionTransport>>>,
    /// A build from source in flight (the thread owns the cargo child).
    build: Mutex<Option<BuildJob>>,
    /// A pre-warm in flight (the layer's `preload`; the tick finalizes it).
    prewarm: Mutex<Option<PreWarmJob>>,
    /// The fake partner client (dev only) — in the job that dies with ViceM, one at a
    /// time: a second call ends the first. Never the launch slot: it is not a game.
    partner_fake: Mutex<Option<Launched>>,
}

impl RuntimeService {
    pub fn open(home: Home, player: &str) -> Result<Self, String> {
        home.ensure().map_err(|e| e.to_string())?;
        let state = home::load(&home)?;
        Ok(Self {
            home,
            player: player.to_string(),
            mods_dir: mods_dir().unwrap_or_default(),
            catalog: Mutex::new(catalog()?),
            state: Mutex::new(state),
            launched: Mutex::new(None),
            run: Mutex::new(Run::default()),
            sessions: Arc::new(Mutex::new(SessionService::default())),
            pipe_expected: Arc::new(Mutex::new(None)),
            pipe_name: Mutex::new(std::env::var("VICEM_PIPE").unwrap_or_else(|_| PIPE_NAME.to_string())),
            transport: Mutex::new(None),
            build: Mutex::new(None),
            prewarm: Mutex::new(None),
            partner_fake: Mutex::new(None),
        })
    }

    pub fn set_transport(&self, t: Option<Box<dyn SessionTransport>>) {
        *self.transport.lock().unwrap() = t;
    }

    /// The name of the pipe the host serves (the status says it; the fake connects to it).
    pub fn set_pipe_name(&self, name: &str) {
        *self.pipe_name.lock().unwrap() = name.to_string();
    }

    fn pipe_name(&self) -> String {
        self.pipe_name.lock().unwrap().clone()
    }

    /// What the pipe saw. The brain and the view are written first, under the locks
    /// (`run` before `sessions`, as everywhere); the session server is told after,
    /// with no run lock held.
    pub fn plugin_event(&self, ev: PluginEvent) {
        enum Wire {
            Handshake(vicem_core::session::Hello),
            Beat,
            Leave,
        }
        let now = home::now_ms();
        let entry = self.entry().ok();
        let runtime = entry.as_ref().map(|e| e.id.clone()).unwrap_or_default();
        let profile = self
            .state
            .lock()
            .ok()
            .and_then(|s| s.profile.clone())
            .or_else(|| entry.as_ref().and_then(|e| e.profiles.first().map(|p| p.id.clone())))
            .unwrap_or_default();
        let mut wire = None;
        {
            let mut run = self.run.lock().unwrap();
            let mut sessions = self.sessions.lock().unwrap();
            match ev {
                PluginEvent::Hello(h) => {
                    let s = sessions.hello(&self.player, &runtime, &profile, h, now);
                    run.plugin = PluginView { connected: true, beats: 0, title_image: None };
                    run.plugin_seen = true;
                    wire = Some(Wire::Handshake(s.hello));
                }
                PluginEvent::Title(t) => {
                    sessions.title(&self.player, t.clone());
                    run.plugin.title_image = Some(t.image);
                }
                PluginEvent::Beat => {
                    if let Some(n) = sessions.beat(&self.player, now) {
                        run.plugin.beats = n;
                        wire = Some(Wire::Beat);
                    }
                }
                PluginEvent::Bye | PluginEvent::Left => {
                    if sessions.leave(&self.player).is_some() {
                        wire = Some(Wire::Leave);
                    }
                    run.plugin.connected = false;
                }
            }
        }
        if let Some(t) = self.transport.lock().unwrap().as_ref() {
            let _ = match wire {
                Some(Wire::Handshake(h)) => t.handshake(&self.player, &runtime, &profile, &h, None),
                Some(Wire::Beat) => t.beat(&self.player),
                Some(Wire::Leave) => t.leave(&self.player),
                None => Ok(()),
            };
        }
    }

    fn entry(&self) -> Result<Entry, String> {
        self.catalog.lock().map_err(|_| "catalog lock poisoned")?.entries.first().cloned().ok_or_else(|| "the catalog is empty".to_string())
    }

    fn with_state<T>(&self, f: impl FnOnce(&mut RuntimeState) -> T) -> Result<T, String> {
        let mut st = self.state.lock().map_err(|_| "state lock poisoned")?;
        let out = f(&mut st);
        home::save(&self.home, &st)?;
        Ok(out)
    }

    pub fn set_game_dir(&self, path: PathBuf) -> Result<(), String> {
        self.with_state(|st| st.game_dir = Some(path))
    }

    fn game_dir(&self) -> Result<PathBuf, String> {
        self.state.lock().map_err(|_| "state lock poisoned")?.game_dir.clone().ok_or_else(|| "no game folder".to_string())
    }

    fn victory_exe(&self, entry: &Entry) -> PathBuf {
        self.home.exe(&entry.id, &entry.artifact)
    }

    /// Copies `entry.artifact` from a build folder into `bin\` and stamps its hash.
    /// `from` is the build root (holds the catalog's artifact), the release folder
    /// itself, or the exe. Recorded as given.
    pub fn install(&self, from: &Path) -> Result<Install, String> {
        self.install_with(from, None)
    }

    /// `install` with the build stamp ViceM's own build gives it (what a pre-warm
    /// is keyed on; `None` for a folder the user named).
    fn install_with(&self, from: &Path, build_stamp: Option<String>) -> Result<Install, String> {
        let entry = self.entry()?;
        if from.as_os_str().is_empty() {
            return Err("no folder given — the build folder, its release folder, or the exe itself".into());
        }
        let artifact = Path::new(&entry.artifact);
        let beside = from.join(artifact.file_name().unwrap_or(std::ffi::OsStr::new("victory.exe")));
        let exe = from.join(artifact);
        let src = if exe.is_file() {
            exe
        } else if beside.is_file() {
            beside
        } else if from.is_file() {
            from.to_path_buf()
        } else {
            return Err(format!("no {} under {} — the build folder, its release folder, or the exe itself", entry.artifact, from.display()));
        };
        self.home.ensure_runtime(&entry.id).map_err(|e| e.to_string())?;
        let to = self.victory_exe(&entry);
        fs::copy(&src, &to).map_err(|e| format!("{}: {e}", src.display()))?;
        let install = Install { from: from.to_path_buf(), exe_sha256: agility::sha256_file(&to)?, installed_ms: home::now_ms(), build_stamp };
        self.with_state(|st| st.install = Some(install.clone()))?;
        Ok(install)
    }

    /// The installed Agility as the service remembers it: a record for the pin, and
    /// the DLL still beside the exe.
    fn agility_present(&self, entry: &Entry) -> Option<AgilityRecord> {
        let rec = self.state.lock().ok()?.agility.clone()?;
        if !rec.dll_sha256.eq_ignore_ascii_case(&entry.agility.dll_sha256) || !agility::dll_matches(&self.home, &entry.id, &entry.agility) {
            return None;
        }
        Some(rec)
    }

    /// A local nupkg, or the catalog's URL when none is given. Already installed and
    /// verified → that record. The service keeps the record (the file follows).
    pub fn install_agility(&self, from: Option<&Path>) -> Result<AgilityRecord, String> {
        let entry = self.entry()?;
        if let Some(rec) = self.agility_present(&entry) {
            return Ok(rec);
        }
        let (src, source) = match from {
            Some(p) => (p.to_path_buf(), "a local copy"),
            None => {
                let to = self.home.runtime_dir(&entry.id).join(entry.agility.url.rsplit('/').next().unwrap_or("agility.nupkg"));
                crate::fetch::to(&entry.agility.url, &to)?;
                (to, "the catalog's URL")
            }
        };
        let rec = agility::install_from(&self.home, &entry.id, &entry.agility, &src, source)?;
        self.with_state(|st| st.agility = Some(rec.clone()))?;
        Ok(rec)
    }

    // ---- the build from source

    /// Starts a build from source on its own thread: the pinned tarball (fetched
    /// unless already here and verifying), unpacked into `source\`, the catalog's
    /// build command there, then the artifact installed with its stamp. Refused
    /// while a session runs (the install would replace a mapped exe) or another
    /// build is in flight. The outcome is the status's `build` record, whatever it is.
    pub fn build_from_source(self: &Arc<Self>) -> Result<(), String> {
        let entry = self.entry()?;
        if entry.pin.tarball_sha256.is_none() {
            return Err("the catalog has no tarball pin for this entry yet — see the build doc".into());
        }
        if self.launched.lock().map_err(|_| "launch lock poisoned")?.is_some() {
            return Err("a session is running — build after it".into());
        }
        let mut job = self.build.lock().map_err(|_| "build lock poisoned")?;
        if job.is_some() {
            return Err("a build is already running".into());
        }
        let started = home::now_ms();
        let log = self.home.logs_dir(&entry.id).join(format!("build-{}.log", started));
        *job = Some(BuildJob { phase: "fetching".into(), since_ms: started, tail: Tail::default(), log, stop: Arc::new(AtomicBool::new(false)) });
        drop(job);
        let svc = self.clone();
        std::thread::Builder::new()
            .name("vicem-build".into())
            .spawn(move || svc.run_build(entry, started))
            .map_err(|e| format!("the build thread: {e}"))?;
        Ok(())
    }

    /// Ends a running build (the job object takes cargo and its children).
    pub fn stop_build(&self) -> Result<(), String> {
        let job = self.build.lock().map_err(|_| "build lock poisoned")?;
        match job.as_ref() {
            Some(j) => {
                j.stop.store(true, Ordering::SeqCst);
                Ok(())
            }
            None => Err("no build is running".into()),
        }
    }

    fn set_build_phase(&self, phase: &str) {
        if let Ok(mut job) = self.build.lock() {
            if let Some(j) = job.as_mut() {
                j.phase = phase.into();
                j.since_ms = home::now_ms();
            }
        }
    }

    /// The build thread: the steps, then the record in the state and the job gone.
    fn run_build(self: Arc<Self>, entry: Entry, started_ms: i64) {
        let outcome = self.build_steps(&entry);
        let mut record = match outcome {
            Ok(r) => r,
            Err(e) => BuildRecord { stamp: build::stamp(entry.pin.tarball_sha256.as_deref().unwrap_or(""), &entry.toolchain), started_ms, finished_ms: home::now_ms(), exit: None, error: Some(e), log: PathBuf::new() },
        };
        if record.log.as_os_str().is_empty() {
            record.log = self.home.logs_dir(&entry.id).join(format!("build-{}.log", started_ms));
        }
        let _ = self.with_state(|st| st.build = Some(serde_json::to_value(&record).unwrap_or(serde_json::Value::Null)));
        if let Ok(mut job) = self.build.lock() {
            *job = None;
        }
    }

    /// The steps. Every failure is the words for the record (and the UI).
    fn build_steps(&self, entry: &Entry) -> Result<BuildRecord, String> {
        let started_ms = home::now_ms();
        let stamp = build::stamp(entry.pin.tarball_sha256.as_deref().unwrap_or(""), &entry.toolchain);
        let log = self.build.lock().map_err(|_| "build lock poisoned")?.as_ref().map(|j| j.log.clone()).unwrap_or_default();
        build::note(&log, &format!("building {} from {} · toolchain {} · stamp {}", entry.id, entry.pin.commit, entry.toolchain, short_hash(&stamp)));
        let source = self.home.source_dir(&entry.id);
        let stamp_file = source.join(".vicem-build-stamp");
        if fs::read_to_string(&stamp_file).ok().as_deref() != Some(stamp.as_str()) {
            let tgz = self.home.runtime_dir(&entry.id).join("source.tar.gz");
            build::ensure_tarball(entry, &tgz).map_err(|e| {
                build::note(&log, &format!("the source did not come: {e}"));
                e
            })?;
            build::note(&log, &format!("the tarball verified against the catalog: sha256 {}", entry.pin.tarball_sha256.as_deref().unwrap_or("")));
            self.set_build_phase("unpacking");
            build::extract(&tgz, &source).map_err(|e| {
                build::note(&log, &format!("the unpack did not finish: {e}"));
                e
            })?;
            fs::write(&stamp_file, &stamp).map_err(|e| format!("{}: {e}", stamp_file.display()))?;
            build::note(&log, &format!("unpacked into {}", source.display()));
        } else {
            build::note(&log, &format!("the source in {} is already this stamp", source.display()));
        }
        self.set_build_phase("building");
        let (program, args, cwd) = build::build_command(entry, &source);
        build::note(&log, &format!("{} {}", program, args.join(" ")));
        let argrefs: Vec<&str> = args.iter().map(String::as_str).collect();
        let env = BTreeMap::from([("CARGO_TERM_COLOR".to_string(), "never".to_string())]);
        let mut child = launch::spawn_in(&program, &argrefs, &env, &log, Some(&cwd)).map_err(|e| {
            build::note(&log, &format!("the build command did not start: {e}"));
            e
        })?;
        let stop = self.build.lock().map_err(|_| "build lock poisoned")?.as_ref().map(|j| j.stop.clone()).unwrap_or_default();
        let code = loop {
            if let Some(code) = child.exit_code() {
                break Some(code);
            }
            if stop.load(Ordering::SeqCst) {
                child.terminate_job()?;
                let _ = child.child.wait();
                build::note(&log, "stopped — the job was ended by ViceM");
                return Err("stopped".into());
            }
            std::thread::sleep(Duration::from_millis(250));
        };
        let mut tail = Tail::default();
        tail.read(&log, 1);
        match code {
            Some(0) => {}
            Some(c) => {
                let words = format!("the build exited {c} — {}", tail.lines.last().map(String::as_str).unwrap_or("see the log"));
                build::note(&log, &words);
                return Err(words);
            }
            None => return Err("the build ended without an exit code".into()),
        }
        self.set_build_phase("installing");
        self.install_with(&source.join("target").join("release"), Some(stamp.clone())).map_err(|e| {
            build::note(&log, &format!("the install did not finish: {e}"));
            e
        })?;
        drop(child); // the job closes: nothing cargo left behind
        build::note(&log, &format!("installed into {}", self.home.bin_dir(&entry.id).display()));
        Ok(BuildRecord { stamp, started_ms, finished_ms: home::now_ms(), exit: code, error: None, log })
    }

    // ---- the pre-warm

    /// Starts the layer's `preload` over the game folder with the profile's
    /// environment — the same spawn as a session (a job, stdout to a file), but no
    /// session: the strip does not move. Refused while a session or another pre-warm
    /// runs. The tick reads its progress and writes the record when it ends.
    pub fn prewarm(&self) -> Result<(), String> {
        let entry = self.entry()?;
        if self.launched.lock().map_err(|_| "launch lock poisoned")?.is_some() {
            return Err("a session is running — pre-warm after it".into());
        }
        let mut job = self.prewarm.lock().map_err(|_| "pre-warm lock poisoned")?;
        if job.is_some() {
            return Err("a pre-warm is already running".into());
        }
        let exe = self.victory_exe(&entry);
        if !exe.is_file() {
            return Err("the runtime is not installed".into());
        }
        let (game_dir, stamp) = {
            let st = self.state.lock().map_err(|_| "state lock poisoned")?;
            (st.game_dir.clone().ok_or("no game folder is set")?, st.install.as_ref().and_then(|i| i.build_stamp.clone()))
        };
        let (program, args) = prewarm::command(&exe, &game_dir);
        let argrefs: Vec<&str> = args.iter().map(String::as_str).collect();
        // the profile's environment, without the start's own log file — the layer's
        // `play` removes it for its preload child the same way
        let (_, profile_id) = self.profile_id()?;
        let profile = entry.profile(&profile_id).ok_or_else(|| format!("no profile {profile_id}"))?;
        let mut env = profile.env_map(&self.home, &entry, &game_dir, "info");
        env.remove("VICTORY_LOG_FILE");
        let log = self.home.logs_dir(&entry.id).join(format!("preload-{}.log", home::now_ms()));
        let child = launch::spawn(&program, &argrefs, &env, &log)?;
        *job = Some(PreWarmJob { child, parser: Parser::default(), tail: LogTail::default(), started_ms: home::now_ms(), stamp, stopped: false });
        Ok(())
    }

    /// Ends a running pre-warm (the layer keeps what is done; the next one goes on).
    pub fn stop_prewarm(&self) -> Result<(), String> {
        let mut job = self.prewarm.lock().map_err(|_| "pre-warm lock poisoned")?;
        match job.as_mut() {
            Some(j) => {
                j.stopped = true;
                j.child.terminate_job()
            }
            None => Err("no pre-warm is running".into()),
        }
    }

    fn profile_id(&self) -> Result<(Entry, String), String> {
        let entry = self.entry()?;
        let id = self.state.lock().map_err(|_| "state lock poisoned")?.profile.clone().unwrap_or_else(|| entry.profiles[0].id.clone());
        Ok((entry, id))
    }

    pub fn run_preflight(&self) -> Result<Preflight, String> {
        let entry = self.entry()?;
        let exe = self.victory_exe(&entry);
        let pf = preflight::run(if exe.is_file() { Some(&exe) } else { None })?;
        let record = serde_json::to_value(&pf).map_err(|e| e.to_string())?;
        self.with_state(|st| st.last_preflight = Some(record))?;
        Ok(pf)
    }

    pub fn set_profile(&self, id: &str) -> Result<(), String> {
        let entry = self.entry()?;
        entry.profile(id).ok_or_else(|| format!("no profile {id}"))?;
        self.with_state(|st| st.profile = Some(id.to_string()))
    }

    /// Our plugin into the mods folder, before a launch. Nothing built in the home's
    /// plugin folder → `false`, and the folder is not touched (the game runs without
    /// the seam); the same bytes already there → no write (the DLL may be mapped by a
    /// game that is still closing); else the copy. Only ever OUR file: the foreign
    /// DLLs beside it are the status's to list, never ours to touch. A copy that
    /// cannot happen is the launch's refusal — Play promised the seam.
    fn install_plugin(&self) -> Result<bool, String> {
        let mods = &self.mods_dir;
        let src = self.home.plugin_dll();
        if !src.is_file() {
            return Ok(false);
        }
        let dst = mods.join(PLUGIN_DLL);
        let same = fs::read(&src).ok().zip(fs::read(&dst).ok()).is_some_and(|(a, b)| a == b);
        if same {
            return Ok(true);
        }
        fs::create_dir_all(mods).map_err(|e| format!("{}: {e}", mods.display()))?;
        fs::copy(&src, &dst).map_err(|e| format!("{}: {e}", dst.display()))?;
        Ok(true)
    }

    /// The environment the game runs with: the profile's (the layer's variables) and
    /// ViceM's one — `VICEM_HOME`, where the plugin's own log goes (the fake gets the
    /// same variable). ViceM's wins if a profile ever names it.
    fn launch_env(&self, profile: &Profile, entry: &Entry, game_dir: &Path) -> BTreeMap<String, String> {
        let mut env = profile.env_map(&self.home, entry, game_dir, "info");
        env.insert("VICEM_HOME".into(), self.home.root.to_string_lossy().into_owned());
        env
    }

    /// The real game. Gates in order: nothing running, installed, game folder, the
    /// preflight's blocks (Agility and the probe are among them).
    pub fn launch(&self) -> Result<SessionView, String> {
        let mut launched_guard = self.launched.lock().map_err(|_| "launch lock poisoned")?;
        if launched_guard.is_some() {
            return Err("a session is already running".into());
        }
        let entry = self.entry()?;
        if !self.victory_exe(&entry).is_file() {
            return Err("the runtime is not installed".into());
        }
        let (game_dir, profile_id) = {
            let st = self.state.lock().map_err(|_| "state lock poisoned")?;
            (st.game_dir.clone().ok_or("no game folder is set")?, st.profile.clone().unwrap_or_else(|| entry.profiles[0].id.clone()))
        };
        let profile = entry.profile(&profile_id).ok_or_else(|| format!("no profile {profile_id}"))?.clone();
        let pf = self.run_preflight()?;
        if let Some(block) = pf.findings.iter().find(|f| f.level == "block") {
            return Err(format!("blocked: {}", block.text));
        }
        let mut run = self.run.lock().map_err(|_| "run lock poisoned")?;
        self.home.ensure_runtime(&entry.id).map_err(|e| e.to_string())?;
        // the plugin: ours into the stock mods folder, before a marker or a backup — a
        // copy that fails stops the launch with nothing else written
        let plugin_offered = self.install_plugin()?;
        let marker = launch::write_marker(&self.home, &entry.id)?;
        let backup = backup::backup_saves(&self.home, &entry.id)?;
        let args = profile.command(&pf, &game_dir.join("game_scarlett_master.exe"));
        let env = self.launch_env(&profile, &entry, &game_dir);
        let log = self.home.logs_dir(&entry.id).join(format!("play-{}.log", home::now_ms()));
        let argrefs: Vec<&str> = args.iter().map(String::as_str).collect();
        let launched = launch::spawn(&self.victory_exe(&entry).to_string_lossy(), &argrefs, &env, &log)?;
        *self.pipe_expected.lock().map_err(|_| "pipe lock poisoned")? = Some(launched.pid);
        *run = Run { marker: Some(marker), backup, plugin_offered, ..Default::default() };
        let started = launched.started_ms;
        *launched_guard = Some(launched);
        Ok(self.session_view(&run, Some(started)))
    }

    /// The fake plugin through the real launch path — the same spawn, log and job; no
    /// marker, no backup, no mods folder. `for_ms` is its life (bye at the end);
    /// `beat_ms` overrides the 1 Hz once ViceM's welcome is in (a check asks for a
    /// silent plugin with a huge value). `--dev` only.
    pub fn launch_fake(&self, for_ms: u64, beat_ms: Option<u64>) -> Result<SessionView, String> {
        let mut launched_guard = self.launched.lock().map_err(|_| "launch lock poisoned")?;
        if launched_guard.is_some() {
            return Err("a session is already running".into());
        }
        let exe = self.fake_plugin_exe();
        if !exe.is_file() {
            return Err(format!("{} is not built yet (cargo build -p vicem-sixm)", exe.display()));
        }
        let entry = self.entry()?;
        let mut run = self.run.lock().map_err(|_| "run lock poisoned")?;
        self.home.ensure_runtime(&entry.id).map_err(|e| e.to_string())?;
        let log = self.home.logs_dir(&entry.id).join(format!("fake-{}.log", home::now_ms()));
        // the pipe's name is the service's (VICEM_PIPE at open — a test's own — else ViceM's)
        let mut args = vec!["--pipe".to_string(), self.pipe_name(), "--for".to_string(), for_ms.to_string()];
        if let Some(ms) = beat_ms {
            args.extend(["--beat-ms".to_string(), ms.to_string()]);
        }
        let argrefs: Vec<&str> = args.iter().map(String::as_str).collect();
        // the fake's one variable: where its own log goes (the plugin's thread writes it under the home)
        let env = BTreeMap::from([("VICEM_HOME".to_string(), self.home.root.to_string_lossy().into_owned())]);
        let launched = launch::spawn(&exe.to_string_lossy(), &argrefs, &env, &log)?;
        *self.pipe_expected.lock().map_err(|_| "pipe lock poisoned")? = Some(launched.pid);
        // offered: the fake IS the plugin — the process got the seam
        *run = Run { fake: true, plugin_offered: true, ..Default::default() };
        let started = launched.started_ms;
        *launched_guard = Some(launched);
        Ok(self.session_view(&run, Some(started)))
    }

    /// The fake partner client (dev only): the checks' stand-in for a partner's
    /// in-game client, in the job that dies with ViceM. One at a time — a second
    /// call ends the first (its job handle is dropped). Never the launch slot.
    pub fn launch_partner_fake(&self, dir: &Path, o: &crate::partner::FakeOptions) -> Result<serde_json::Value, String> {
        let exe = self.fake_exe("vicem-fake-partner.exe", "VICEM_FAKE_PARTNER");
        if !exe.is_file() {
            return Err(format!("{} is not built yet (cargo build -p vicem-sixm)", exe.display()));
        }
        let mut args = vec![
            "--dir".to_string(),
            dir.to_string_lossy().into_owned(),
            "--for".to_string(),
            o.for_ms.to_string(),
            "--players".to_string(),
            o.players.to_string(),
        ];
        if let Some(reason) = &o.fail {
            args.extend(["--fail".to_string(), reason.clone()]);
        }
        if o.silent {
            args.push("--silent".to_string());
        }
        let argrefs: Vec<&str> = args.iter().map(String::as_str).collect();
        let log = self.home.logs_dir(&self.entry()?.id).join(format!("fake-partner-{}.log", home::now_ms()));
        let env = BTreeMap::from([("VICEM_HOME".to_string(), self.home.root.to_string_lossy().into_owned())]);
        let launched = launch::spawn_in(&exe.to_string_lossy(), &argrefs, &env, &log, None)?;
        let pid = launched.pid;
        *self.partner_fake.lock().map_err(|_| "partner fake lock poisoned")? = Some(launched);
        Ok(serde_json::json!({ "ok": true, "pid": pid, "dir": dir, "log": log }))
    }

    /// Where the fake plugin lives: `VICEM_FAKE_PLUGIN`, then beside this exe, then one
    /// folder up (a test binary runs from `target/debug/deps/`), then the workspace's
    /// own `target\debug` (under `cargo test`, `current_exe` can be a cargo-internal path).
    pub fn fake_plugin_exe(&self) -> PathBuf {
        self.fake_exe("vicem-fake-plugin.exe", "VICEM_FAKE_PLUGIN")
    }

    /// Where a fake of ours lives: the variable, then beside this exe, then one
    /// folder up (a test binary runs from `target/debug/deps/`), then the workspace's
    /// own `target/<profile>` (under `cargo test`, `current_exe` can be a cargo-internal path).
    pub fn fake_exe(&self, file: &str, var: &str) -> PathBuf {
        let mut candidates: Vec<PathBuf> = std::env::var(var).map(PathBuf::from).into_iter().collect();
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                candidates.push(dir.join(file));
                if dir.file_name().is_some_and(|n| n == "deps") {
                    if let Some(up) = dir.parent() {
                        candidates.push(up.join(file));
                    }
                }
            }
        }
        for profile in ["debug", "release"] {
            candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("target").join(profile).join(file));
        }
        candidates.push(PathBuf::from(file));
        let first = candidates[0].clone();
        candidates.into_iter().find(|p| p.is_file()).unwrap_or(first)
    }

    fn take_launched(&self) -> Result<Launched, String> {
        self.launched.lock().map_err(|_| "launch lock poisoned")?.take().ok_or_else(|| "nothing is running".to_string())
    }

    /// The user's Stop (or the dev route): the graceful path, then the summary. The
    /// process is taken out of the slot first, so a tick cannot finalize it twice.
    pub fn stop(&self) -> Result<SessionSummary, String> {
        let mut l = self.take_launched()?;
        let entry = self.entry()?;
        let (code, how) = launch::stop(&mut l, &self.home.saves_dir(&entry.id), STOP_GRACE)?;
        self.finalize(l, code, how)
    }

    /// 1 Hz: the log, the ring, the exit, the sessions' expiry.
    pub fn tick(&self) -> Result<(), String> {
        let exited = {
            let mut launched = self.launched.lock().map_err(|_| "launch lock poisoned")?;
            let mut run = self.run.lock().map_err(|_| "run lock poisoned")?;
            match launched.as_mut() {
                Some(l) => {
                    let Run { tail, parser, .. } = &mut *run;
                    tail.read(&l.log, parser);
                    let now = home::now_ms();
                    if now - run.last_sample_ms >= 1000 {
                        run.last_sample_ms = now;
                        let sample = Sample { at_ms: now, fps: run.parser.t.fps, vram_mb: run.parser.t.card_used_mb, committed_mb: run.parser.t.committed_mb };
                        run.samples.push(sample);
                        if run.samples.len() > SAMPLES {
                            run.samples.remove(0);
                        }
                    }
                    l.exit_code()
                }
                None => None,
            }
        };
        if let Some(code) = exited {
            let l = self.take_launched()?;
            self.finalize(l, Some(code), How::Ended)?;
        }
        self.sessions.lock().map_err(|_| "sessions lock poisoned")?.expire(home::now_ms());
        // the build's log grows while it runs; read at the same beat
        if let Ok(mut job) = self.build.lock() {
            if let Some(j) = job.as_mut() {
                j.tail.read(&j.log, 12);
            }
        }
        // the pre-warm's progress, and its end
        let ended = {
            let mut job = self.prewarm.lock().map_err(|_| "pre-warm lock poisoned")?;
            match job.as_mut() {
                Some(j) => {
                    let PreWarmJob { tail, parser, child, .. } = j;
                    tail.read(&child.log, parser);
                    child.exit_code().map(|code| (code, j.stopped, j.started_ms, j.stamp.clone(), child.log.clone()))
                }
                None => None,
            }
        };
        if let Some((code, stopped, started_ms, stamp, log)) = ended {
            *self.prewarm.lock().map_err(|_| "pre-warm lock poisoned")? = None;
            let record = PreWarmRecord { at_ms: home::now_ms(), build_stamp: stamp.unwrap_or_default(), elapsed_ms: home::now_ms() - started_ms, exit: if stopped { None } else { Some(code) }, log };
            let value = serde_json::to_value(&record).map_err(|e| e.to_string())?;
            self.with_state(|st| st.prewarm = Some(value))?;
        }
        Ok(())
    }

    /// The end of a run: the last of the log, the marker scan, the summary, the state.
    fn finalize(&self, l: Launched, code: Option<i32>, how: How) -> Result<SessionSummary, String> {
        let mut run = self.run.lock().map_err(|_| "run lock poisoned")?;
        let Run { tail, parser, .. } = &mut *run;
        tail.read(&l.log, parser);
        let files_written = match (&run.marker, run.fake, self.game_dir().ok()) {
            (Some(marker), false, Some(dir)) => launch::scan_newer_than(&dir, marker).unwrap_or_default(),
            _ => vec![],
        };
        let ended = home::now_ms();
        let summary = SessionSummary {
            started_ms: l.started_ms,
            ended_ms: ended,
            elapsed_ms: ended - l.started_ms,
            how: match how {
                How::ClosedByUser => "closed by you",
                // the game's own window closed with exit 0 — ViceM watched, it did not act
                How::Ended if code == Some(0) && !run.fake => "the game closed",
                How::Ended => "ended on its own",
                How::Terminated => "ended by ViceM",
            }
            .to_string(),
            exit_code: code,
            warn: run.parser.t.warn,
            error: run.parser.t.error,
            story_load: run.parser.t.story_load,
            files_opened: run.parser.t.files_opened,
            peaks: run.parser.peaks.clone(),
            files_written: files_written.clone(),
            backup: run.backup.clone(),
            fake: run.fake,
            // the summary keeps what the plugin DID: a real run's plugin always leaves
            // at the game's exit, so the live flag says nothing once the run is over
            plugin: if run.fake || run.plugin_seen { Some(run.plugin.clone()) } else { None },
            plugin_offered: run.plugin_offered,
            log: l.log.clone(),
        };
        run.last_scan = Some(ScanVerdict { newer: files_written });
        drop(run);
        *self.pipe_expected.lock().map_err(|_| "pipe lock poisoned")? = None;
        self.sessions.lock().map_err(|_| "sessions lock poisoned")?.leave(&self.player);
        let record = serde_json::to_value(&summary).map_err(|e| e.to_string())?;
        self.with_state(|st| {
            st.sessions.insert(0, record);
            keep_newest(&mut st.sessions);
        })?;
        drop(l); // the job closes with it (the process is gone already)
        Ok(summary)
    }

    fn session_view(&self, run: &Run, started_ms: Option<i64>) -> SessionView {
        let now = home::now_ms();
        SessionView {
            phase: if started_ms.is_some() { "running" } else { "idle" }.into(),
            since_ms: started_ms,
            elapsed_ms: started_ms.map(|s| now - s).unwrap_or(0),
            fake: run.fake,
            telemetry: run.parser.t.clone(),
            peaks: run.parser.peaks.clone(),
            notable: run.parser.notable.clone(),
            samples: run.samples.clone(),
            plugin: if run.fake || run.plugin.connected { Some(run.plugin.clone()) } else { None },
        }
    }

    pub fn status(&self) -> Result<RuntimeStatus, String> {
        let entry = self.entry()?;
        let st = self.state.lock().map_err(|_| "state lock poisoned")?.clone();
        let started = self.launched.lock().ok().and_then(|g| g.as_ref().map(|l| l.started_ms));
        let run = self.run.lock().map_err(|_| "run lock poisoned")?;
        let mods_dir = &self.mods_dir;
        let mut foreign: Vec<String> = fs::read_dir(mods_dir)
            .map(|rd| {
                rd.flatten()
                    .filter(|e| e.path().extension().is_some_and(|x| x.to_string_lossy().eq_ignore_ascii_case("dll")))
                    .map(|e| e.file_name().to_string_lossy().into_owned())
                    .filter(|n| n != PLUGIN_DLL)
                    .collect()
            })
            .unwrap_or_default();
        foreign.sort();
        Ok(RuntimeStatus {
            home: self.home.root.clone(),
            pipe: self.pipe_name(),
            game_dir: st.game_dir.clone(),
            entries: vec![EntryView { entry, install: st.install.clone(), agility: st.agility.clone() }],
            preflight: st.last_preflight.as_ref().and_then(|v| serde_json::from_value(v.clone()).ok()),
            profile: st.profile.clone(),
            posture: posture::posture(posture::simplewall_running(), run.last_scan.as_ref()),
            mods: ModsView {
                dir: mods_dir.clone(),
                built: self.home.plugin_dll().is_file(),
                installed: mods_dir.join(PLUGIN_DLL).is_file(),
                foreign,
            },
            session: self.session_view(&run, started),
            sessions: st.sessions.iter().filter_map(|v| serde_json::from_value(v.clone()).ok()).collect(),
            build: st.build.as_ref().and_then(|v| serde_json::from_value(v.clone()).ok()),
            build_progress: self.build.lock().ok().and_then(|g| {
                g.as_ref().map(|j| BuildProgress { phase: j.phase.clone(), since_ms: j.since_ms, log_tail: j.tail.lines.clone() })
            }),
            prewarm: st.prewarm.as_ref().and_then(|v| serde_json::from_value(v.clone()).ok()),
            prewarm_progress: self.prewarm.lock().ok().and_then(|g| {
                g.as_ref().map(|j| {
                    let notable = j.parser.notable.iter().rev().take(5).rev().cloned().collect();
                    PreWarmProgress {
                        since_ms: j.started_ms,
                        elapsed_ms: home::now_ms() - j.started_ms,
                        shaders: j.parser.preload_shaders,
                        file: j.parser.preload_file,
                        pct: j.parser.preload_pct,
                        pipelines: j.parser.preload_pipelines,
                        notable,
                    }
                })
            }),
        })
    }
}

/// The first 8 hex of a hash — how a stamp is named in words.
fn short_hash(s: &str) -> &str {
    &s[..s.len().min(8)]
}

/// The layer's stock mods folder — `%LOCALAPPDATA%\victory\mods`: every DLL in it is
/// loaded into the game before the title is mapped. ViceM owns the folder (it puts its
/// own plugin there and lists the rest); the layer's default, not a setting of ours.
pub fn mods_dir() -> Result<PathBuf, String> {
    std::env::var("LOCALAPPDATA")
        .map(|la| PathBuf::from(la).join("victory").join("mods"))
        .map_err(|_| "LOCALAPPDATA is not set — the mods folder is unknown".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    fn service() -> (tempfile::TempDir, RuntimeService) {
        let d = tempfile::tempdir().unwrap();
        let home = Home::new(d.path().join("ViceM"));
        home.ensure().unwrap();
        (d, RuntimeService::open(home, "me").unwrap())
    }

    /// A fake build folder: `target/release/victory.exe` is a copy of cmd.exe (a real
    /// PE). Returns the build root — what `install` takes.
    fn fake_build(d: &tempfile::TempDir) -> PathBuf {
        let root = d.path().join("build");
        let from = root.join("target").join("release");
        std::fs::create_dir_all(&from).unwrap();
        std::fs::copy(r"C:\Windows\System32\cmd.exe", from.join("victory.exe")).unwrap();
        root
    }

    #[test]
    fn a_fresh_home_is_not_set_up() {
        let (_d, s) = service();
        let st = s.status().unwrap();
        assert_eq!(st.entries.len(), 1);
        assert!(st.entries[0].install.is_none());
        assert!(st.entries[0].agility.is_none());
        assert!(st.preflight.is_none());
        assert_eq!(st.session.phase, "idle");
        assert!(st.game_dir.is_none());
        let err = s.launch().unwrap_err();
        assert!(err.contains("not installed"), "{err}");
    }

    #[test]
    fn install_copies_the_artifact_and_stamps_it() {
        let (d, s) = service();
        let from = fake_build(&d);
        let inst = s.install(&from).unwrap();
        assert_eq!(inst.exe_sha256.len(), 64);
        assert!(s.home.bin_dir("victory-nvidia").join("victory.exe").is_file());
        let st = s.status().unwrap();
        assert_eq!(st.entries[0].install.as_ref().unwrap().from, from);
    }

    #[test]
    fn install_takes_the_build_root_the_release_folder_or_the_exe() {
        let (d, s) = service();
        let root = fake_build(&d);
        let release = root.join("target").join("release");
        let exe = release.join("victory.exe");
        for from in [root, release, exe] {
            let inst = s.install(&from).unwrap();
            assert_eq!(inst.exe_sha256.len(), 64, "{}", from.display());
            assert!(s.home.bin_dir("victory-nvidia").join("victory.exe").is_file());
        }
        let empty = d.path().join("empty");
        std::fs::create_dir_all(&empty).unwrap();
        let err = s.install(&empty).unwrap_err();
        assert!(err.contains("target/release/victory.exe") && err.contains("release folder"), "{err}");
        let err = s.install(Path::new("")).unwrap_err();
        assert!(err.contains("no folder given"), "{err}");
    }

    #[test]
    fn an_agility_install_is_remembered_by_the_service_and_survives_its_own_saves() {
        use crate::catalog::AgilityPin;
        let (_d, s) = service();
        // a fake package under a pin made to match it — the catalog is the test's to bend
        let body = b"abc";
        let (_nd, nupkg) = agility::testkit::fake_nupkg("build/native/bin/x64/D3D12Core.dll", body);
        let p = AgilityPin { nupkg_sha256: agility::sha256_file(&nupkg).unwrap(), dll_sha256: agility::sha256_bytes(body), ..s.entry().unwrap().agility.clone() };
        s.catalog.lock().unwrap().entries[0].agility = p.clone();
        let rec = s.install_agility(Some(&nupkg)).unwrap();
        assert_eq!(rec.signer, "unverified");
        assert_eq!(s.status().unwrap().entries[0].agility.as_ref().expect("the status knows").dll_sha256, p.dll_sha256);
        // the service's own later saves (a profile pick, a preflight, a launch) keep it — in memory and on disk
        s.set_profile("4gb-menus").unwrap();
        assert_eq!(home::load(&s.home).unwrap().agility.as_ref().expect("the file keeps it").dll_sha256, p.dll_sha256);
        // a second install finds it already there and says nothing new
        assert_eq!(s.install_agility(Some(&nupkg)).unwrap().nupkg_sha256, p.nupkg_sha256);
    }

    #[test]
    fn a_launch_is_blocked_until_the_setup_is_done() {
        let (d, s) = service();
        let from = fake_build(&d);
        s.install(&from).unwrap();
        std::fs::create_dir_all(d.path().join("game")).unwrap();
        s.set_game_dir(d.path().join("game")).unwrap();
        // no Agility and no probe → the preflight blocks (the fake cmd.exe does not answer the probe)
        let err = s.launch().unwrap_err();
        assert!(err.contains("blocked") || err.contains("probe"), "{err}");
        assert_eq!(s.status().unwrap().session.phase, "idle", "nothing was started");
    }

    #[test]
    fn the_fake_is_found_beside_the_server_exe() {
        let (_d, s) = service();
        let p = s.fake_plugin_exe();
        assert!(p.ends_with("vicem-fake-plugin.exe"), "{}", p.display());
    }

    #[test]
    fn the_plugin_is_installed_into_the_mods_folder_only_when_there_is_one() {
        let (d, mut s) = service();
        let mods = d.path().join("victory").join("mods");
        s.mods_dir = mods.clone(); // the test's folder, not the machine's
        let dst = mods.join(PLUGIN_DLL);
        // nothing built → nothing installed, and the folder is not even made
        assert!(!s.install_plugin().unwrap());
        assert!(!mods.exists(), "no DLL in the home: the mods folder stays untouched");
        assert!(!s.status().unwrap().mods.built);
        // a build in the home → copied; the same bytes again → left alone
        fs::write(s.home.plugin_dll(), b"plugin v1").unwrap();
        assert!(s.install_plugin().unwrap());
        assert_eq!(fs::read(&dst).unwrap(), b"plugin v1");
        let first = fs::metadata(&dst).unwrap().modified().unwrap();
        std::thread::sleep(Duration::from_millis(40));
        assert!(s.install_plugin().unwrap());
        assert_eq!(fs::metadata(&dst).unwrap().modified().unwrap(), first, "the same bytes are not written again");
        // a new build replaces it; the status sees both facts
        fs::write(s.home.plugin_dll(), b"plugin v2").unwrap();
        assert!(s.install_plugin().unwrap());
        assert_eq!(fs::read(&dst).unwrap(), b"plugin v2");
        let view = s.status().unwrap().mods;
        assert!(view.built && view.installed && view.dir == mods, "{view:?}");
        // a foreign DLL beside ours is listed and never touched
        fs::write(mods.join("zzz-other.dll"), b"not ours").unwrap();
        assert_eq!(s.status().unwrap().mods.foreign, vec!["zzz-other.dll".to_string()]);
        assert!(s.install_plugin().unwrap());
        assert_eq!(fs::read(mods.join("zzz-other.dll")).unwrap(), b"not ours");
    }

    #[test]
    fn the_pipe_name_is_the_status_s_and_the_fake_s() {
        let (_d, s) = service();
        assert_eq!(s.status().unwrap().pipe, PIPE_NAME);
        s.set_pipe_name("vicem-sixm-test");
        assert_eq!(s.status().unwrap().pipe, "vicem-sixm-test");
        s.set_pipe_name(PIPE_NAME);
    }

    #[test]
    fn the_launch_environment_carries_the_plugin_s_home_beside_the_layer_s_variables() {
        let (_d, s) = service();
        let entry = s.entry().unwrap();
        let profile = entry.profile("4gb-menus").expect("the profile");
        let env = s.launch_env(profile, &entry, Path::new(r"F:\game"));
        // the plugin's one variable: its log lands under ViceM's home, where the
        // user looks for it (without it the log would go to %LOCALAPPDATA%\ViceM)
        assert_eq!(env.get("VICEM_HOME").map(String::as_str), Some(s.home.root.to_string_lossy().as_ref()));
        assert_eq!(env.get("VICTORY_GAME_DIR").map(String::as_str), Some(r"F:\game"));
        assert!(env.contains_key("VICTORY_LOG") && env.contains_key("VICTORY_CACHE_DIR"), "the layer's variables");
        for (k, v) in &profile.env {
            assert_eq!(env.get(k), Some(v), "the profile's {k}");
        }
    }

    fn wait_build(svc: &RuntimeService) {
        let deadline = Instant::now() + Duration::from_secs(40);
        while Instant::now() < deadline && svc.status().unwrap().build_progress.is_some() {
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    /// The catalog is the test's to bend: the first entry replaced.
    fn set_entry(svc: &RuntimeService, entry: Entry) {
        svc.catalog.lock().unwrap().entries[0] = entry;
    }

    fn set_build(svc: &RuntimeService, build: &[&str]) {
        svc.catalog.lock().unwrap().entries[0].build = build.iter().map(|s| s.to_string()).collect();
    }

    /// The whole build path against a tiny tarball and `cmd` standing in for cargo: the
    /// tarball is already there and verifies (no network), unpacked into `source\`,
    /// the catalog's command runs THERE, the artifact is installed with the stamp,
    /// the record lands in the state — then a failing build's record, then a stop.
    #[test]
    fn a_build_from_source_unpacks_builds_and_installs_with_a_stamp() {
        use crate::build::testkit::tarball;
        let (d, s) = service();
        let svc = Arc::new(s);
        let tgz = svc.home.runtime_dir("victory-nvidia").join("source.tar.gz");
        std::fs::create_dir_all(tgz.parent().unwrap()).unwrap();
        std::fs::write(&tgz, tarball("VIctory-NVIDIA-abc", &[("Cargo.toml", "[workspace]\n"), ("apps/victory/src/main.rs", "fn main() {}\n")])).unwrap();
        let sha = agility::sha256_file(&tgz).unwrap();
        let entry = {
            let mut e = svc.entry().unwrap();
            e.pin.tarball_sha256 = Some(sha.clone());
            e.build = vec!["cmd.exe".into(), "/c".into(), "mkdir target\\release 2>nul & copy /y Cargo.toml target\\release\\victory.exe >nul".into()];
            e
        };
        let stamp = build::stamp(&sha, &entry.toolchain);
        // the pin missing → refused before anything starts
        set_entry(&svc, Entry { pin: crate::catalog::Pin { tarball_sha256: None, ..entry.pin.clone() }, ..entry.clone() });
        assert!(svc.build_from_source().unwrap_err().contains("no tarball pin"));
        assert!(svc.status().unwrap().build_progress.is_none());
        set_entry(&svc, entry);
        svc.build_from_source().unwrap();
        wait_build(&svc);
        let st = svc.status().unwrap();
        assert!(st.build_progress.is_none(), "{:?}", st.build_progress);
        let rec = st.build.clone().expect("a record");
        assert_eq!((rec.exit.as_ref(), rec.error.as_ref()), (Some(&0), None), "{rec:?}");
        assert_eq!(rec.stamp, stamp);
        assert_eq!(st.entries[0].install.as_ref().and_then(|i| i.build_stamp.as_deref()), Some(stamp.as_str()), "the install carries the stamp");
        assert_eq!(fs::read(svc.home.bin_dir("victory-nvidia").join("victory.exe")).unwrap(), b"[workspace]\n", "the built artifact, installed");
        assert!(svc.home.source_dir("victory-nvidia").join("apps/victory/src/main.rs").is_file(), "unpacked, the top folder stripped");
        assert_eq!(home::load(&svc.home).unwrap().build.as_ref().and_then(|v| v["stamp"].as_str()), Some(stamp.as_str()), "the record is in the file");
        // the log carries ViceM's own steps around the command's output (cmd was quiet)
        let text = fs::read_to_string(&rec.log).unwrap();
        assert!(text.contains("building victory-nvidia from 829188e969ff") && text.contains("the tarball verified") && text.contains("unpacked into") && text.contains("cmd.exe /c mkdir") && text.contains("installed into"), "{text}");
        // a failing build: the record carries the exit and the words; the install stays
        set_build(&svc, &["cmd.exe", "/c", "echo nope 1>&2 & exit 3"]);
        svc.build_from_source().unwrap();
        wait_build(&svc);
        let st = svc.status().unwrap();
        let rec = st.build.unwrap();
        assert_eq!(rec.exit, None, "no command exit for a failed build — the words carry it: {rec:?}");
        assert!(rec.error.as_deref().is_some_and(|e| e.contains("exited 3")), "{rec:?}");
        assert_eq!(st.entries[0].install.as_ref().and_then(|i| i.build_stamp.as_deref()), Some(stamp.as_str()), "the install is untouched");
        // a build in flight refuses a second one, and stops
        set_build(&svc, &["cmd.exe", "/c", "ping -n 30 127.0.0.1 >nul"]);
        svc.build_from_source().unwrap();
        let phase = svc.status().unwrap().build_progress.map(|p| p.phase).unwrap_or_default();
        assert!(phase == "building" || phase == "fetching", "{phase}");
        assert!(svc.build_from_source().unwrap_err().contains("already"));
        let t0 = Instant::now();
        svc.stop_build().unwrap();
        wait_build(&svc);
        assert!(Instant::now() - t0 < Duration::from_secs(10), "the stop did not wait for ping");
        let rec = svc.status().unwrap().build.unwrap();
        assert!(rec.error.as_deref() == Some("stopped"), "{rec:?}");
        assert!(svc.stop_build().unwrap_err().contains("no build"));
        // the source folder is kept: the same stamp builds again without unpacking
        set_build(&svc, &["cmd.exe", "/c", "mkdir target\\release 2>nul & copy /y Cargo.toml target\\release\\victory.exe >nul"]);
        svc.build_from_source().unwrap();
        wait_build(&svc);
        assert_eq!(svc.status().unwrap().build.unwrap().exit, Some(0));
        drop(d);
    }

    #[test]
    fn the_fake_runs_through_the_real_launch_path_and_the_pipe() {
        use crate::pipe::{PipeServer, PluginEvent};
        let (_d, s) = service();
        let svc = Arc::new(s);
        let seen = Arc::new(Mutex::new(Vec::<PluginEvent>::new()));
        let (sc, sn) = (svc.clone(), seen.clone());
        // a private pipe, hosted the way the host will host it: the manager is the sink
        let name = format!("vicem-sixm-fake-{}", std::process::id());
        svc.set_pipe_name(&name);
        let server = PipeServer::start(&name, svc.pipe_expected.clone(), Box::new(move |ev| {
            sn.lock().unwrap().push(ev.clone());
            sc.plugin_event(ev);
        }));
        let view = svc.launch_fake(2500, None).unwrap();
        assert_eq!(view.phase, "running");
        assert!(view.fake);
        let deadline = std::time::Instant::now() + Duration::from_secs(10);
        let in_game = std::time::Instant::now() + Duration::from_secs(10);
        while std::time::Instant::now() < in_game && !svc.sessions.lock().unwrap().in_game("me") {
            std::thread::sleep(Duration::from_millis(50));
        }
        let fake_log = std::fs::read_to_string(svc.home.plugin_dir().join("vicem-sixm.log")).unwrap_or_default();
        assert!(svc.sessions.lock().unwrap().in_game("me"), "the fake's hello reached the brain through the pid gate · fake log: {fake_log} · seen {:?} · expected {:?}", seen.lock().unwrap().len(), svc.pipe_expected.lock().unwrap());
        let beats = std::time::Instant::now() + Duration::from_secs(10);
        while std::time::Instant::now() < beats && !svc.sessions.lock().unwrap().get("me").is_some_and(|s| s.beats >= 2) {
            std::thread::sleep(Duration::from_millis(50));
        }
        let live = svc.status().unwrap().session.plugin.expect("the view shows the plugin");
        let fake_log = std::fs::read_to_string(svc.home.plugin_dir().join("vicem-sixm.log")).unwrap_or_default();
        let spawn_log: String = std::fs::read_dir(svc.home.logs_dir("victory-nvidia"))
            .map(|rd| rd.flatten().map(|e| std::fs::read_to_string(e.path()).unwrap_or_default()).collect::<Vec<_>>().join("|"))
            .unwrap_or_default();
        assert!(live.connected && live.beats >= 2, "{live:?} · fake log: {fake_log} · spawn log: {spawn_log} · seen {} events · alive {}", seen.lock().unwrap().len(), svc.status().unwrap().session.phase);
        while svc.status().unwrap().session.phase == "running" && std::time::Instant::now() < deadline {
            svc.tick().unwrap();
            std::thread::sleep(Duration::from_millis(100));
        }
        let st = svc.status().unwrap();
        assert_eq!(st.session.phase, "idle");
        let last = st.sessions.first().expect("a summary");
        assert!(last.fake);
        assert!(last.elapsed_ms >= 2000, "{}", last.elapsed_ms);
        assert_eq!(last.exit_code, Some(0), "bye, then a clean exit");
        assert!(last.plugin.as_ref().is_some_and(|p| p.beats >= 2), "the summary keeps the plugin: {:?}", last.plugin);
        assert!(!svc.sessions.lock().unwrap().in_game("me"), "the bye released the brain");
        assert!(seen.lock().unwrap().iter().any(|e| matches!(e, PluginEvent::Bye)), "a Bye came through the pipe");
        server.stop();
    }

    /// The real game's shape: the plugin connects, beats, and LEAVES at the exit —
    /// the summary must still say what it did: it reads the record, never the live
    /// flag, which is already down by then.
    #[test]
    fn a_real_run_s_summary_keeps_the_plugin_after_it_left() {
        use crate::pipe::PipeServer;
        let (_d, s) = service();
        let svc = Arc::new(s);
        let name = format!("vicem-sixm-real-{}", std::process::id());
        svc.set_pipe_name(&name);
        let sink_for = svc.clone();
        let server = PipeServer::start(&name, svc.pipe_expected.clone(), Box::new(move |ev| sink_for.plugin_event(ev)));
        svc.launch_fake(2500, None).unwrap();
        // pretend this was the game, not the fake: the fake flag is the only difference
        svc.run.lock().unwrap().fake = false;
        let beats = std::time::Instant::now() + Duration::from_secs(10);
        while std::time::Instant::now() < beats && !svc.sessions.lock().unwrap().get("me").is_some_and(|s| s.beats >= 1) {
            std::thread::sleep(Duration::from_millis(50));
        }
        let deadline = std::time::Instant::now() + Duration::from_secs(10);
        while svc.status().unwrap().session.phase == "running" && std::time::Instant::now() < deadline {
            svc.tick().unwrap();
            std::thread::sleep(Duration::from_millis(100));
        }
        let last = svc.status().unwrap().sessions.into_iter().next().expect("a summary");
        let plugin = last.plugin.as_ref().expect("the summary keeps a plugin that left");
        assert!(!plugin.connected && plugin.beats >= 1, "{plugin:?}");
        assert!(!last.fake);
        server.stop();
    }

    /// A summary as the history holds one: `fake` and the start are all the trim reads.
    fn row(started_ms: i64, fake: bool) -> serde_json::Value {
        let s = SessionSummary {
            started_ms,
            ended_ms: started_ms + 1,
            elapsed_ms: 1,
            how: "ended on its own".into(),
            fake,
            log: PathBuf::from(format!("{started_ms}.log")),
            ..Default::default()
        };
        serde_json::to_value(&s).unwrap()
    }

    #[test]
    fn the_history_keeps_fifty_and_a_check_run_leaves_before_a_real_one() {
        // the history's order: newest first
        let mut list: Vec<_> = (0..60).rev().map(|i| row(i, false)).collect();
        keep_newest(&mut list);
        assert_eq!(list.len(), SESSIONS_KEPT);
        assert_eq!(list.last().unwrap()["startedMs"], 10, "all real: the oldest ten go");
        // 35 real and 35 check runs, interleved: the twenty that must go are all check runs
        let mut list: Vec<_> = (0..70).rev().map(|i| row(i, i % 2 == 1)).collect();
        keep_newest(&mut list);
        assert_eq!(list.len(), SESSIONS_KEPT);
        assert_eq!(list.iter().filter(|v| is_check_run(v)).count(), 15);
        assert_eq!(list.iter().filter(|v| !is_check_run(v)).count(), 35, "not one real run left");
        let starts: Vec<i64> = list.iter().map(|v| v["startedMs"].as_i64().unwrap()).collect();
        assert!(starts.windows(2).all(|w| w[0] > w[1]), "still newest first: {starts:?}");
    }

    /// Two runs, two rows — the newest first, and the file's list is the same as the
    /// status's (one owner, one truth).
    #[test]
    fn every_run_joins_the_history_newest_first() {
        let (_d, s) = service();
        let svc = Arc::new(s);
        svc.set_pipe_name(&format!("vicem-sixm-history-{}", std::process::id())); // nobody's pipe
        for _ in 0..2 {
            svc.launch_fake(300, None).unwrap();
            let deadline = Instant::now() + Duration::from_secs(10);
            while svc.status().unwrap().session.phase == "running" && Instant::now() < deadline {
                svc.tick().unwrap();
                std::thread::sleep(Duration::from_millis(50));
            }
        }
        let list = svc.status().unwrap().sessions;
        assert_eq!(list.len(), 2, "two runs, two rows");
        assert!(list[0].started_ms > list[1].started_ms, "the newest first");
        assert!(list.iter().all(|s| s.fake));
        assert_eq!(home::load(&svc.home).unwrap().sessions.len(), 2, "the file's, not the process's");
    }
}
