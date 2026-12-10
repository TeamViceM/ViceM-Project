//! The fake partner client's behaviour — a stand-in for a partner's in-game client.
//! It speaks the two files of the hand-off and nothing else of
//! ViceM's: it waits for `session.txt`, says what it read, reports a status once a
//! second, and leaves. Started by `POST /v1/dev/partner-fake`; never shipped. Its
//! reading and writing mirror `partner/session-handoff/`'s reference readers.

use std::{
    fs,
    path::Path,
    time::{Duration, Instant},
};

use vicem_core::partner::{Handoff, Status, StatusState, SESSION_FILE, STATUS_FILE};

#[derive(Debug, Clone)]
pub struct Options {
    /// How long it stays in the session once it is in it.
    pub for_ms: u64,
    /// How long it waits for a hand-off before giving up.
    pub wait_ms: u64,
    pub players: u32,
    /// Report a failure with these words instead of joining.
    pub fail: Option<String>,
    /// Stop reporting once in the session — ViceM must notice the silence.
    pub silent: bool,
}

impl Default for Options {
    fn default() -> Self {
        Self { for_ms: 8_000, wait_ms: 120_000, players: 2, fail: None, silent: false }
    }
}

/// What one beat did.
#[derive(Debug, PartialEq, Eq)]
pub enum Step {
    /// No hand-off yet.
    Waiting,
    /// Read it this beat.
    Connecting,
    /// In the session, reporting.
    InSession,
    /// In the session, reporting no more.
    Silent,
    Failed,
    Left,
}

impl Step {
    /// Nothing more will happen: the client exits.
    pub fn done(self) -> bool {
        matches!(self, Step::Failed | Step::Left)
    }
}

pub struct FakePartner {
    o: Options,
    handoff: Option<Handoff>,
    /// When the hand-off was read; when the session was entered.
    read_at: Option<Instant>,
    in_session_at: Option<Instant>,
}

impl FakePartner {
    pub fn new(o: Options) -> Self {
        Self { o, handoff: None, read_at: None, in_session_at: None }
    }

    /// The hand-off it read, for the log.
    pub fn handoff(&self) -> Option<&Handoff> {
        self.handoff.as_ref()
    }

    /// One beat. `waited` is how long it has been looking for a hand-off.
    pub fn tick(&mut self, dir: &Path, now: Instant, waited: Duration) -> Result<Step, String> {
        if self.handoff.is_none() {
            if waited >= Duration::from_millis(self.o.wait_ms) {
                return Ok(Step::Left); // nothing came
            }
            let text = fs::read_to_string(dir.join(SESSION_FILE)).unwrap_or_default();
            let Ok(h) = Handoff::parse(&text) else {
                return Ok(Step::Waiting); // not there yet, or not whole
            };
            self.handoff = Some(h);
            self.read_at = Some(now);
            self.write(dir, StatusState::Connecting)?;
            return Ok(Step::Connecting);
        }
        let read_at = self.read_at.unwrap_or(now);
        if self.in_session_at.is_none() {
            // about two seconds to reach the session, as a real client would
            if now.duration_since(read_at) < Duration::from_millis(1_500) {
                return Ok(Step::Connecting);
            }
            if self.o.fail.is_some() {
                self.write(dir, StatusState::Failed)?;
                return Ok(Step::Failed);
            }
            self.in_session_at = Some(now);
            self.write(dir, StatusState::InSession)?;
            return Ok(Step::InSession);
        }
        if self.o.silent {
            // reporting no more: it only goes, without a last word, when its life is over
            let over = now.duration_since(self.in_session_at.unwrap_or(now)) >= Duration::from_millis(self.o.for_ms);
            return Ok(if over { Step::Left } else { Step::Silent });
        }
        let since = self.in_session_at.unwrap_or(now);
        if now.duration_since(since) >= Duration::from_millis(self.o.for_ms) {
            self.write(dir, StatusState::Left)?;
            return Ok(Step::Left);
        }
        self.write(dir, StatusState::InSession)?;
        Ok(Step::InSession)
    }

    fn write(&self, dir: &Path, state: StatusState) -> Result<(), String> {
        let status = Status {
            state,
            players: (state == StatusState::InSession).then_some(self.o.players),
            detail: self.o.fail.clone().filter(|_| state == StatusState::Failed).unwrap_or_default(),
        };
        write_status(dir, &status)
    }
}

/// The reference write: a temporary file, then the rename — a reader never sees half.
pub fn write_status(dir: &Path, status: &Status) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let path = dir.join(STATUS_FILE);
    let tmp = dir.join(format!("{STATUS_FILE}.tmp"));
    fs::write(&tmp, status.render()).map_err(|e| format!("{}: {e}", tmp.display()))?;
    fs::rename(&tmp, &path).map_err(|e| format!("{}: {e}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn handoff_text() -> String {
        vicem_core::partner::Handoff { code: "K7QM2X".into(), server: "their-vps:30120".into(), name: "me".into(), expires_ms: 4_102_444_800_000 }.render()
    }

    #[test]
    fn it_waits_then_climbs_to_the_session_and_leaves() {
        let d = tempfile::tempdir().unwrap();
        let mut f = FakePartner::new(Options { for_ms: 3_000, ..Options::default() });
        let t0 = Instant::now();
        assert_eq!(f.tick(d.path(), t0, Duration::ZERO).unwrap(), Step::Waiting, "no file, nothing to read");
        fs::write(d.path().join(SESSION_FILE), "v=1\nserver=").unwrap();
        assert_eq!(f.tick(d.path(), t0, Duration::from_secs(1)).unwrap(), Step::Waiting, "a half file is nothing");
        fs::write(d.path().join(SESSION_FILE), handoff_text()).unwrap();
        assert_eq!(f.tick(d.path(), t0, Duration::from_secs(2)).unwrap(), Step::Connecting);
        assert!(fs::read_to_string(d.path().join(STATUS_FILE)).unwrap().contains("state=connecting"));
        assert_eq!(f.tick(d.path(), t0 + Duration::from_millis(1_000), Duration::ZERO).unwrap(), Step::Connecting, "not in the session before 1.5 s");
        assert_eq!(f.tick(d.path(), t0 + Duration::from_millis(2_000), Duration::ZERO).unwrap(), Step::InSession);
        let status = fs::read_to_string(d.path().join(STATUS_FILE)).unwrap();
        assert!(status.contains("state=in_session") && status.contains("players=2"), "{status}");
        assert!(!d.path().join("status.txt.tmp").exists(), "the temporary file never stays");
        assert_eq!(f.tick(d.path(), t0 + Duration::from_millis(5_500), Duration::ZERO).unwrap(), Step::Left, "its life over, it leaves");
        assert!(fs::read_to_string(d.path().join(STATUS_FILE)).unwrap().contains("state=left"));
        assert_eq!(f.handoff().map(|h| h.code.as_str()), Some("K7QM2X"), "it keeps what it read, for the log");
    }

    #[test]
    fn it_can_fail_or_go_silent() {
        let d = tempfile::tempdir().unwrap();
        fs::write(d.path().join(SESSION_FILE), handoff_text()).unwrap();
        let mut f = FakePartner::new(Options { fail: Some("server full".into()), ..Options::default() });
        let t0 = Instant::now();
        assert_eq!(f.tick(d.path(), t0, Duration::ZERO).unwrap(), Step::Connecting);
        assert_eq!(f.tick(d.path(), t0 + Duration::from_secs(2), Duration::ZERO).unwrap(), Step::Failed);
        let status = fs::read_to_string(d.path().join(STATUS_FILE)).unwrap();
        assert!(status.contains("state=failed") && status.contains("detail=server full"), "{status}");
        assert!(Step::Failed.done());
        let d = tempfile::tempdir().unwrap();
        fs::write(d.path().join(SESSION_FILE), handoff_text()).unwrap();
        let mut f = FakePartner::new(Options { silent: true, ..Options::default() });
        assert_eq!(f.tick(d.path(), t0, Duration::ZERO).unwrap(), Step::Connecting);
        assert_eq!(f.tick(d.path(), t0 + Duration::from_secs(2), Duration::ZERO).unwrap(), Step::InSession);
        assert_eq!(f.tick(d.path(), t0 + Duration::from_secs(3), Duration::ZERO).unwrap(), Step::Silent);
        assert!(!Step::Silent.done(), "silent is not an exit: the game is still running");
        let mut f = FakePartner::new(Options { wait_ms: 1_000, ..Options::default() });
        assert_eq!(f.tick(d.path(), t0, Duration::from_secs(2)).unwrap(), Step::Left, "nothing came in time");
    }
}
