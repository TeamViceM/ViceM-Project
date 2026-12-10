//! Save backups: copy the saves folder before every launch, keep 10.

use std::{
    fs,
    path::{Path, PathBuf},
};

use crate::home::{Home, now_ms};

pub const KEEP: usize = 10;

/// `Some(the backup dir)` — `None` when there is nothing to back up yet.
pub fn backup_saves(home: &Home, id: &str) -> Result<Option<PathBuf>, String> {
    let from = home.saves_dir(id);
    if !from.is_dir() {
        return Ok(None);
    }
    let root = home.backups_dir(id);
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let to = root.join(format!("saves-{}", now_ms()));
    copy_dir(&from, &to)?;
    prune(&root)?;
    Ok(Some(to))
}

fn copy_dir(from: &Path, to: &Path) -> Result<(), String> {
    fs::create_dir_all(to).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(from).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let target = to.join(entry.file_name());
        if entry.file_type().map_err(|e| e.to_string())?.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), &target).map_err(|e| format!("{}: {e}", entry.path().display()))?;
        }
    }
    Ok(())
}

/// The oldest backups beyond `KEEP` go. The names sort by their millisecond stamp,
/// so a lexical sort is chronological.
fn prune(root: &Path) -> Result<(), String> {
    let mut dirs: Vec<PathBuf> = fs::read_dir(root)
        .map_err(|e| e.to_string())?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.file_name().map(|n| n.to_string_lossy().starts_with("saves-")).unwrap_or(false))
        .collect();
    dirs.sort();
    while dirs.len() > KEEP {
        let oldest = dirs.remove(0);
        fs::remove_dir_all(&oldest).map_err(|e| format!("{}: {e}", oldest.display()))?;
    }
    Ok(())
}
