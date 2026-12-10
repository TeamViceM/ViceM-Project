//! ViceM's home on disk — one folder the runtime manager owns. The personal stores
//! move here in the config-layering slice; today it holds the runtimes and the
//! plugin. Default `%LOCALAPPDATA%\ViceM`; a Settings → Storage path.

use std::{
    fs, io,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};

/// The Xbox title's id — the layer writes its saves under it.
pub const TITLE_ID: &str = "7952987A";

#[derive(Debug, Clone)]
pub struct Home {
    pub root: PathBuf,
}

impl Home {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    /// `%LOCALAPPDATA%\ViceM`.
    pub fn default_location() -> Result<PathBuf, String> {
        let la = std::env::var("LOCALAPPDATA").map_err(|_| "LOCALAPPDATA is not set".to_string())?;
        Ok(PathBuf::from(la).join("ViceM"))
    }

    /// The top-level skeleton (idempotent).
    pub fn ensure(&self) -> io::Result<()> {
        fs::create_dir_all(self.plugin_dir())?;
        fs::create_dir_all(self.runtimes_root())?;
        Ok(())
    }

    /// One runtime's folders (idempotent).
    pub fn ensure_runtime(&self, id: &str) -> io::Result<()> {
        for p in [
            self.bin_dir(id),
            self.source_dir(id),
            self.cache_dir(id),
            self.data_dir(id),
            self.logs_dir(id),
            self.backups_dir(id),
        ] {
            fs::create_dir_all(p)?;
        }
        Ok(())
    }

    pub fn runtimes_root(&self) -> PathBuf {
        self.root.join("runtimes")
    }
    pub fn runtime_dir(&self, id: &str) -> PathBuf {
        self.runtimes_root().join(id)
    }
    pub fn bin_dir(&self, id: &str) -> PathBuf {
        self.runtime_dir(id).join("bin")
    }
    /// The layer's exe inside a runtime — only the artifact's file name is used (never a path from the catalog).
    pub fn exe(&self, id: &str, artifact: &str) -> PathBuf {
        self.bin_dir(id).join(Path::new(artifact).file_name().unwrap_or(std::ffi::OsStr::new("victory.exe")))
    }
    /// Where the Agility SDK's `D3D12Core.dll` goes: the layer looks for `D3D12\` beside its own exe.
    pub fn agility_dll(&self, id: &str) -> PathBuf {
        self.bin_dir(id).join("D3D12").join("D3D12Core.dll")
    }
    pub fn source_dir(&self, id: &str) -> PathBuf {
        self.runtime_dir(id).join("source")
    }
    pub fn cache_dir(&self, id: &str) -> PathBuf {
        self.runtime_dir(id).join("cache")
    }
    pub fn data_dir(&self, id: &str) -> PathBuf {
        self.runtime_dir(id).join("data")
    }
    pub fn saves_dir(&self, id: &str) -> PathBuf {
        self.data_dir(id).join(TITLE_ID).join("saves")
    }
    pub fn logs_dir(&self, id: &str) -> PathBuf {
        self.runtime_dir(id).join("logs")
    }
    pub fn backups_dir(&self, id: &str) -> PathBuf {
        self.runtime_dir(id).join("backups")
    }
    pub fn plugin_dir(&self) -> PathBuf {
        self.root.join("plugin")
    }
    pub fn plugin_dll(&self) -> PathBuf {
        self.plugin_dir().join("vicem-sixm.dll")
    }
    pub fn state_path(&self) -> PathBuf {
        self.root.join("state.json")
    }
    /// The personal stores' file (config layering) — the UI's keys, owned by the host.
    pub fn store_path(&self) -> PathBuf {
        self.root.join("store.json")
    }
}

/// Everything the manager remembers between runs. Every field is optional so an old
/// file (or none) still loads.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RuntimeState {
    pub schema: u32,
    pub game_dir: Option<PathBuf>,
    pub install: Option<Install>,
    pub agility: Option<AgilityRecord>,
    pub last_preflight: Option<serde_json::Value>,
    pub profile: Option<String>,
    /// Every run that ended, newest first — the summary each one wrote. Read back
    /// leniently (an odd row is skipped, never a broken file).
    pub sessions: Vec<serde_json::Value>,
    /// The single-session record the `sessions` list replaced: read once to become
    /// the list's first row, never written again.
    #[serde(skip_serializing)]
    pub last_session: Option<serde_json::Value>,
    /// The last build from source (its stamp, its exit, its log).
    pub build: Option<serde_json::Value>,
    /// The last pre-warm (when, for which build stamp).
    pub prewarm: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Install {
    pub from: PathBuf,
    pub exe_sha256: String,
    pub installed_ms: i64,
    /// Set when ViceM built this exe itself: the stamp of the source it came from
    /// (what a pre-warm is keyed on). `None` for an install from a local folder.
    #[serde(default)]
    pub build_stamp: Option<String>,
}

/// The Agility SDK as installed: both hashes and the signer seen.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgilityRecord {
    pub version: String,
    pub nupkg_sha256: String,
    pub dll_sha256: String,
    pub signer: String,
    pub verified_ms: i64,
    pub source: String,
}

/// `state.json`, or a fresh one when there is none. A corrupt file is an error the UI
/// shows, never a panic.
pub fn load(home: &Home) -> Result<RuntimeState, String> {
    let p = home.state_path();
    if !p.exists() {
        return Ok(RuntimeState { schema: 1, ..Default::default() });
    }
    let mut st: RuntimeState =
        serde_json::from_str(&fs::read_to_string(&p).map_err(|e| e.to_string())?).map_err(|e| format!("state.json: {e}"))?;
    st.schema = 1;
    // a file from before the list: its one summary is the history's first row
    if st.sessions.is_empty() {
        if let Some(last) = st.last_session.take() {
            st.sessions.push(last);
        }
    }
    Ok(st)
}

pub fn save(home: &Home, st: &RuntimeState) -> Result<(), String> {
    home.ensure().map_err(|e| e.to_string())?;
    fs::write(home.state_path(), serde_json::to_string_pretty(st).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_home_lays_out_the_runtime_and_remembers_its_state() {
        let dir = tempfile::tempdir().unwrap();
        let home = Home::new(dir.path().join("ViceM"));
        home.ensure().unwrap();
        let rt = home.runtime_dir("victory-nvidia");
        assert!(rt.ends_with(Path::new("runtimes").join("victory-nvidia")));
        assert_eq!(home.bin_dir("victory-nvidia"), rt.join("bin"));
        assert_eq!(home.agility_dll("victory-nvidia"), rt.join("bin").join("D3D12").join("D3D12Core.dll"));
        assert_eq!(home.cache_dir("victory-nvidia"), rt.join("cache"));
        assert_eq!(home.saves_dir("victory-nvidia"), rt.join("data").join("7952987A").join("saves"));
        assert_eq!(home.plugin_dll(), dir.path().join("ViceM").join("plugin").join("vicem-sixm.dll"));
        assert!(home.state_path().ends_with("state.json"));
        let mut st = load(&home).unwrap();
        assert_eq!(st.schema, 1);
        st.profile = Some("4gb-menus".into());
        save(&home, &st).unwrap();
        assert_eq!(load(&home).unwrap().profile.as_deref(), Some("4gb-menus"));
        assert!(home.state_path().is_file());
        // the per-runtime skeleton appears when a runtime is first touched
        home.ensure_runtime("victory-nvidia").unwrap();
        for p in [
            home.bin_dir("victory-nvidia"),
            home.source_dir("victory-nvidia"),
            home.cache_dir("victory-nvidia"),
            home.data_dir("victory-nvidia"),
            home.logs_dir("victory-nvidia"),
            home.backups_dir("victory-nvidia"),
        ] {
            assert!(p.is_dir(), "{}", p.display());
        }
    }

    #[test]
    fn the_default_home_is_under_local_app_data() {
        let h = Home::default_location().unwrap();
        assert!(h.starts_with(std::env::var("LOCALAPPDATA").unwrap()));
        assert!(h.ends_with("ViceM"));
    }

    #[test]
    fn a_corrupt_state_file_is_an_error_not_a_panic() {
        let dir = tempfile::tempdir().unwrap();
        let home = Home::new(dir.path().to_path_buf());
        home.ensure().unwrap();
        std::fs::write(home.state_path(), b"{nope").unwrap();
        assert!(load(&home).is_err());
    }

    /// A file from before the history: its one summary (the `lastSession` slot) is
    /// the list's first row, and the slot is never written back.
    #[test]
    fn an_old_state_file_s_one_summary_becomes_the_history() {
        let dir = tempfile::tempdir().unwrap();
        let home = Home::new(dir.path().to_path_buf());
        home.ensure().unwrap();
        let old = r#"{"schema":1,"lastSession":{"startedMs":1,"endedMs":2,"elapsedMs":1,"how":"the game closed","exitCode":0,"warn":0,"error":0,"storyLoad":true,"filesOpened":0,"peaks":{"maxFps":0,"maxCardUsedMb":0,"maxSharedMb":0,"maxCommittedMb":0,"maxPrivateMb":0,"maxTextureSlots":0,"maxTextureDue":0,"pipelineWaits":0},"filesWritten":[],"backup":null,"fake":false,"plugin":null,"log":"x.log"}}"#;
        std::fs::write(home.state_path(), old).unwrap();
        let st = load(&home).unwrap();
        assert_eq!(st.sessions.len(), 1, "the one summary is the history's first row");
        assert_eq!(st.sessions[0]["how"], "the game closed");
        save(&home, &st).unwrap();
        let text = std::fs::read_to_string(home.state_path()).unwrap();
        assert!(!text.contains("lastSession"), "the old slot is never written back");
        assert_eq!(load(&home).unwrap().sessions.len(), 1, "and the row survives the next load");
    }
}
