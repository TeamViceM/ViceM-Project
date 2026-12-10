//! The partner hand-off's folder: `session.txt` (ours — written when the player
//! connects, gone once it did its job) and `status.txt` (the partner client's).
//! The rules and the text are vicem-core's; this is where they live on disk —
//! written atomically, read tolerantly, swept on the runtime tick.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

use vicem_core::partner::{Handoff, PartnerSession, PartnerSessions, State, Status, SESSION_FILE, STATUS_FILE};

/// `VICEM_PARTNER_DIR`, else `%LOCALAPPDATA%\ViceM\partner` — the same in the dev
/// loop and in the shipped app, whatever ViceM's own home is.
pub fn dir() -> PathBuf {
    dir_in(std::env::var("VICEM_PARTNER_DIR").ok().as_deref(), std::env::var("LOCALAPPDATA").ok().as_deref())
}

/// `dir` with its inputs showing, for the tests.
pub fn dir_in(override_: Option<&str>, local_app_data: Option<&str>) -> PathBuf {
    match override_.filter(|s| !s.is_empty()) {
        Some(p) => PathBuf::from(p),
        None => PathBuf::from(local_app_data.unwrap_or("")).join("ViceM").join("partner"),
    }
}

/// A temporary file, then the rename: a reader never sees half a file.
fn write_atomic(path: &Path, text: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
    }
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, text).map_err(|e| format!("{}: {e}", tmp.display()))?;
    fs::rename(&tmp, path).map_err(|e| format!("{}: {e}", path.display()))
}

pub fn write_session(dir: &Path, handoff: &Handoff) -> Result<(), String> {
    write_atomic(&dir.join(SESSION_FILE), &handoff.render())
}

/// The reference write of a status — the fake partner client uses this very function.
pub fn write_status(dir: &Path, status: &Status) -> Result<(), String> {
    write_atomic(&dir.join(STATUS_FILE), &status.render())
}

/// Gone is fine; anything else is said.
pub fn remove(dir: &Path, file: &str) -> Result<(), String> {
    match fs::remove_file(dir.join(file)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("{}: {e}", dir.join(file).display())),
    }
}

/// The hand-off on disk, when it is one of ours and whole.
pub fn read_session(dir: &Path) -> Option<Handoff> {
    Handoff::parse(&fs::read_to_string(dir.join(SESSION_FILE)).ok()?).ok()
}

/// The partner's last word, when the file is one.
pub fn read_status(dir: &Path) -> Option<Status> {
    Status::parse(&fs::read_to_string(dir.join(STATUS_FILE)).ok()?)
}

/// What a file looks like on disk — its write time and its size. A status file
/// that was not rewritten has the same stamp: the same word, not a new one.
fn stamp_of(path: &Path) -> Option<u64> {
    let meta = fs::metadata(path).ok()?;
    let written = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_nanos() as u64);
    Some(written ^ (meta.len() as u64))
}

/// The player connected: the stale status goes, the new hand-off is written, and only
/// then is the record kept (a file that fails to write arms nothing).
pub fn connect(book: &Mutex<PartnerSessions>, dir: &Path, code: &str, server: &str, name: &str, ttl_ms: i64, now_ms: i64) -> Result<PartnerSession, String> {
    let next = book.lock().map_err(|_| "partner lock poisoned")?.next(code, server, name, ttl_ms, now_ms)?;
    remove(dir, STATUS_FILE)?;
    write_session(dir, &Handoff::of(&next))?;
    book.lock().map_err(|_| "partner lock poisoned")?.keep(next.clone());
    Ok(next)
}

/// Leave, or dismiss what ended: a waiting hand-off goes first, then the record.
/// The partner's own status file is theirs — never touched.
pub fn leave(book: &Mutex<PartnerSessions>, dir: &Path) -> Result<Option<PartnerSession>, String> {
    let waiting = book.lock().map_err(|_| "partner lock poisoned")?.get().is_some_and(|s| s.state.live());
    if waiting {
        remove(dir, SESSION_FILE)?;
    }
    Ok(book.lock().map_err(|_| "partner lock poisoned")?.take())
}

/// ViceM starting: a hand-off still in its time is honoured, with the time it has
/// left; an old one goes.
pub fn adopt(book: &Mutex<PartnerSessions>, dir: &Path, now_ms: i64) -> Result<(), String> {
    let Some(h) = read_session(dir) else {
        return Ok(());
    };
    if now_ms >= h.expires_ms {
        return remove(dir, SESSION_FILE);
    }
    remove(dir, STATUS_FILE)?;
    book.lock().map_err(|_| "partner lock poisoned")?.keep(PartnerSession {
        state: State::Waiting,
        code: h.code,
        server: h.server,
        name: h.name,
        players: 0,
        since_ms: now_ms,
        expires_ms: h.expires_ms,
        in_session_ms: None,
        last_status_ms: None,
        detail: None,
        status_stamp: None,
    });
    Ok(())
}

/// The tick: the partner's word, the verdicts, and the hand-off's removal once it
/// did its job. The record when its state moved.
pub fn sweep(book: &Mutex<PartnerSessions>, dir: &Path, now_ms: i64) -> Result<Option<PartnerSession>, String> {
    let moved = {
        let mut b = book.lock().map_err(|_| "partner lock poisoned")?;
        // taken BEFORE the partner's word is applied: a move made by that word counts too
        let before = b.get().map(|s| s.state);
        if let Some(st) = read_status(dir) {
            let detail = if st.detail.is_empty() { None } else { Some(st.detail.as_str()) };
            b.status(stamp_of(&dir.join(STATUS_FILE)), st.state, st.players, detail, now_ms);
        }
        b.expire(now_ms);
        (before != b.get().map(|s| s.state)).then(|| b.get().cloned()).flatten()
    };
    // in the session, or ended: the hand-off did its work and must not be read twice
    let done = book.lock().map_err(|_| "partner lock poisoned")?.get().is_some_and(|s| !matches!(s.state, State::Waiting | State::Connecting));
    if done {
        remove(dir, SESSION_FILE)?;
    }
    Ok(moved)
}

/// What the fake partner client does (the dev route's ask) — here because the
/// service starts it and the plugin crate runs it.
#[derive(Debug, Clone)]
pub struct FakeOptions {
    /// How long it stays in the session once it is in it.
    pub for_ms: u64,
    pub players: u32,
    /// Report a failure with these words instead of joining.
    pub fail: Option<String>,
    /// Stop reporting once in the session — ViceM must notice the silence.
    pub silent: bool,
}

#[cfg(test)]
mod tests {
    use super::*;
    use vicem_core::partner::StatusState;

    fn book() -> Mutex<PartnerSessions> {
        Mutex::new(PartnerSessions::default())
    }

    fn in_session(players: u32) -> Status {
        Status { state: StatusState::InSession, players: Some(players), detail: String::new() }
    }

    #[test]
    fn the_folder_is_the_override_then_local_app_data() {
        assert_eq!(dir_in(Some("D:/scratch"), Some("C:/Users/x/AppData/Local")), PathBuf::from("D:/scratch"));
        assert_eq!(dir_in(None, Some("C:/la")), PathBuf::from("C:/la").join("ViceM").join("partner"));
        assert_eq!(dir_in(Some(""), Some("C:/la")), PathBuf::from("C:/la").join("ViceM").join("partner"), "an empty override is none");
    }

    #[test]
    fn a_connect_writes_the_hand_off_and_the_sweep_follows_it() {
        let d = tempfile::tempdir().unwrap();
        let book = book();
        connect(&book, d.path(), "K7QM2X", "their-vps", "me", 60_000, 1_000).unwrap();
        let h = read_session(d.path()).unwrap();
        assert_eq!((h.code.as_str(), h.server.as_str(), h.expires_ms), ("K7QM2X", "their-vps:30120", 61_000));
        assert!(!d.path().join("session.tmp").exists(), "the temporary file never stays");
        assert!(read_status(d.path()).is_none(), "no status yet");
        assert!(sweep(&book, d.path(), 2_000).unwrap().is_none(), "no word, nothing moves");
        write_status(d.path(), &in_session(2)).unwrap();
        let moved = sweep(&book, d.path(), 3_000).unwrap().unwrap();
        assert_eq!((moved.state, moved.players), (State::InSession, 2));
        assert!(!d.path().join(SESSION_FILE).exists(), "in the session, the hand-off has done its work");
        assert!(sweep(&book, d.path(), 3_500).unwrap().is_none(), "the same file read again is not a new word");
        assert_eq!(book.lock().unwrap().get().unwrap().last_status_ms, Some(3_000));
    }

    #[test]
    fn an_untaken_hand_off_expires_and_a_silent_partner_is_stopped() {
        let d = tempfile::tempdir().unwrap();
        let book = book();
        connect(&book, d.path(), "K7QM2X", "h", "me", 1_000, 0).unwrap();
        assert!(sweep(&book, d.path(), 999).unwrap().is_none());
        assert_eq!(sweep(&book, d.path(), 1_000).unwrap().unwrap().state, State::Expired);
        assert!(!d.path().join(SESSION_FILE).exists(), "an expired hand-off goes");
        connect(&book, d.path(), "", "h:1", "me", 60_000, 10_000).unwrap();
        write_status(d.path(), &in_session(1)).unwrap();
        assert_eq!(sweep(&book, d.path(), 11_000).unwrap().unwrap().state, State::InSession);
        assert!(sweep(&book, d.path(), 15_999).unwrap().is_none(), "4,999 ms after the last write is still alive");
        assert_eq!(sweep(&book, d.path(), 16_000).unwrap().unwrap().state, State::Stopped, "the file was not rewritten: silence");
    }

    #[test]
    fn leave_takes_a_waiting_hand_off_and_nothing_else() {
        let d = tempfile::tempdir().unwrap();
        let book = book();
        connect(&book, d.path(), "K7QM2X", "h", "me", 60_000, 0).unwrap();
        let gone = leave(&book, d.path()).unwrap().unwrap();
        assert_eq!(gone.state, State::Waiting);
        assert!(!d.path().join(SESSION_FILE).exists());
        assert!(book.lock().unwrap().get().is_none());
        connect(&book, d.path(), "K7QM2X", "h", "me", 60_000, 0).unwrap();
        write_status(d.path(), &Status { state: StatusState::Left, players: None, detail: String::new() }).unwrap();
        sweep(&book, d.path(), 1_000).unwrap();
        leave(&book, d.path()).unwrap();
        assert!(d.path().join(STATUS_FILE).exists(), "the partner's file is theirs: Leave does not touch it");
    }

    #[test]
    fn a_new_connect_clears_the_old_status_and_replaces_the_record() {
        let d = tempfile::tempdir().unwrap();
        let book = book();
        connect(&book, d.path(), "OLD", "h", "me", 60_000, 0).unwrap();
        write_status(d.path(), &Status { state: StatusState::Left, players: None, detail: String::new() }).unwrap();
        let next = connect(&book, d.path(), "NEW", "h", "me", 60_000, 5).unwrap();
        assert_eq!((next.state, next.code.as_str()), (State::Waiting, "NEW"));
        assert!(read_status(d.path()).is_none(), "a status from before is nobody's");
        assert_eq!(read_session(d.path()).unwrap().code, "NEW", "one hand-off on disk");
        assert!(connect(&book, d.path(), "not a code!", "h", "me", 60_000, 5).is_err());
        assert_eq!(book.lock().unwrap().get().unwrap().code, "NEW", "a refused connect changes nothing");
        assert_eq!(read_session(d.path()).unwrap().code, "NEW", "and leaves the file that was there");
    }

    #[test]
    fn a_start_adopts_a_hand_off_still_in_its_time() {
        let d = tempfile::tempdir().unwrap();
        let book = book();
        let live = Handoff { code: "K7QM2X".into(), server: "their-vps:30120".into(), name: "me".into(), expires_ms: 60_000 };
        write_session(d.path(), &live).unwrap();
        adopt(&book, d.path(), 30_000).unwrap();
        assert_eq!(book.lock().unwrap().get().unwrap().expires_ms, 60_000, "with the time it has left");
        assert!(read_session(d.path()).is_some(), "and the file stays");
        write_session(d.path(), &Handoff { expires_ms: 60_000, ..live }).unwrap();
        adopt(&book, d.path(), 60_000).unwrap();
        assert!(read_session(d.path()).is_none(), "an expired hand-off goes at a start");
        assert_eq!(book.lock().unwrap().get().unwrap().state, State::Waiting, "the record is not touched by the old file");
    }

    #[test]
    fn a_broken_file_is_nothing() {
        let d = tempfile::tempdir().unwrap();
        fs::write(d.path().join(SESSION_FILE), "v=1\nserver=").unwrap();
        assert!(read_session(d.path()).is_none());
        fs::write(d.path().join(STATUS_FILE), "{\"state\":").unwrap();
        assert!(read_status(d.path()).is_none());
        remove(d.path(), SESSION_FILE).unwrap();
        remove(d.path(), "never-there.txt").unwrap(); // gone is fine
    }
}
