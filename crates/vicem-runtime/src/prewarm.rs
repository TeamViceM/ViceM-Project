//! The pre-warm: `victory.exe preload <the game's folder>` with the profile's
//! environment. Every shader of the title translated, then the pipelines earlier
//! runs drew with built and stored where the game loads them from — ahead of the
//! first play, which is what removes a first run's compile stalls (the frames that
//! "waited their most for them"). The layer keeps what is done, so a stopped
//! pre-warm goes on from there. The cache is keyed per translator build, so the
//! record carries the build stamp it was made for (another install makes it stale),
//! and a session that reached new scenes grows the pipeline list — run it again.

use std::path::Path;

use serde::{Deserialize, Serialize};

/// The preload's command line: the installed layer and `preload <folder>` — the
/// layer's own `play` runs exactly this before a first start (with `VICTORY_LOG_FILE`
/// removed, which the service does, so the lines land in the pre-warm's own log).
pub fn command(exe: &Path, game_dir: &Path) -> (String, Vec<String>) {
    (exe.to_string_lossy().into_owned(), vec!["preload".to_string(), game_dir.to_string_lossy().into_owned()])
}

/// What the last pre-warm was and when — `stale` once the install's build stamp
/// is another one (the cache is keyed per translator build).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreWarmRecord {
    pub at_ms: i64,
    pub build_stamp: String,
    /// How long it ran, and how it ended: exit code (`None` = stopped).
    pub elapsed_ms: i64,
    pub exit: Option<i32>,
    pub log: std::path::PathBuf,
}

/// The pre-warm while it runs, read at 1 Hz from its log.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreWarmProgress {
    pub since_ms: i64,
    pub elapsed_ms: i64,
    /// `<n> shaders in the cache` — the count so far.
    pub shaders: Option<u32>,
    /// `file <i> of <n>`.
    pub file: Option<(u32, u32)>,
    /// `<pct> % of bytes` — the one number for the bar.
    pub pct: Option<u32>,
    /// `<done> of <total> in the pipeline library` — the last step.
    pub pipelines: Option<(u32, u32)>,
    /// The log's warnings and errors, as they come (the progress is the numbers above).
    pub notable: Vec<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_command_is_the_layer_s_own_preload_over_the_game_folder() {
        let (program, args) = command(Path::new(r"D:\home\bin\victory.exe"), Path::new(r"F:\game"));
        assert_eq!(program, r"D:\home\bin\victory.exe");
        assert_eq!(args, vec!["preload".to_string(), r"F:\game".to_string()]);
    }
}
