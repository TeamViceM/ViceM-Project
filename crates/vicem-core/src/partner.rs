//! The partner session — a hand-off to someone else's in-game client. ViceM
//! writes one small file when the player connects; the partner's
//! client reads it at start and may write a status back. Everything here is
//! rules and text: one record at a time, time passed in, no file touched — the
//! folder is vicem-runtime's (`partner` there). The contract as a partner reads
//! it: `partner/session-handoff/README.md`.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Both files say their version; a reader refuses any other.
pub const VERSION: u32 = 1;
/// How long a written hand-off stays valid.
pub const TTL_MS: i64 = 10 * 60 * 1000;
/// A status older than this is nobody's — the plugin's beat timeout, mirrored.
pub const STALE_MS: i64 = 5_000;
/// The port a server takes when the player leaves it out.
pub const DEFAULT_PORT: u16 = 30120;
/// A code is at most this long.
pub const CODE_MAX_LEN: usize = 64;
/// The file ViceM writes.
pub const SESSION_FILE: &str = "session.txt";
/// The file the partner's client writes.
pub const STATUS_FILE: &str = "status.txt";

/// Where a partner session stands. There is no `replaced`: a connect overwrites
/// the one record, so nobody could ever read that state.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum State {
    /// The hand-off is on disk; no word from the partner yet.
    Waiting,
    /// The partner's client is connecting (its `connecting` and `connected` alike).
    Connecting,
    InSession,
    /// The partner's client said it left.
    Left,
    /// The partner's client said it failed — `detail` carries its words.
    Failed,
    /// In the session, then five seconds of silence.
    Stopped,
    /// Ten minutes and the game never came.
    Expired,
}

impl State {
    /// The hand-off is still ours to manage: waiting for the partner, or with it.
    pub fn live(self) -> bool {
        matches!(self, State::Waiting | State::Connecting | State::InSession)
    }
}

/// One partner session — the UI's type too (camelCase on the wire).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartnerSession {
    pub state: State,
    /// The session code as the player typed it — empty for an address-only connect.
    pub code: String,
    /// `host:port`, the port filled in.
    pub server: String,
    /// The player's handle, for the partner to show.
    pub name: String,
    /// What the partner last reported; 0 until it does.
    pub players: u32,
    pub since_ms: i64,
    pub expires_ms: i64,
    /// When the partner said it was in the session.
    pub in_session_ms: Option<i64>,
    pub last_status_ms: Option<i64>,
    /// The partner's own words (a failure's reason).
    pub detail: Option<String>,
    /// What the last status file looked like on disk (its write time and size) —
    /// a file not rewritten is silence, whatever it says. Not the UI's.
    #[serde(skip)]
    pub status_stamp: Option<u64>,
}

/// A code: empty (an address-only connect) or 1–64 of letters, digits, `-` and `_`.
pub fn check_code(code: &str) -> Result<String, String> {
    let c = code.trim();
    if c.is_empty() {
        return Ok(String::new());
    }
    if c.len() > CODE_MAX_LEN || !c.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_') {
        return Err(format!("{c:?} is not a session code (letters and digits, up to {CODE_MAX_LEN})"));
    }
    Ok(c.to_string())
}

/// `host` or `host:port` → `host:port` (30120 when the port is left out).
pub fn resolve_server(server: &str) -> Result<String, String> {
    let s = server.trim();
    let bad = || format!("{s:?} is not a server (a host, or host:port)");
    let (host, port) = match s.rsplit_once(':') {
        Some((host, p)) => (host, p.parse::<u16>().ok().filter(|p| *p > 0).ok_or_else(|| bad())?),
        None => (s, DEFAULT_PORT),
    };
    if host.is_empty() || !host.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '.' || ch == '_') {
        return Err(bad());
    }
    Ok(format!("{host}:{port}"))
}

/// The player's handle for the file: one line (a control character becomes a
/// space), trimmed, at most 32 characters.
pub fn clean_name(name: &str) -> String {
    name.chars().map(|c| if c.is_control() { ' ' } else { c }).collect::<String>().trim().chars().take(32).collect()
}

/// The brain: one record, the current one.
#[derive(Debug, Default)]
pub struct PartnerSessions {
    current: Option<PartnerSession>,
}

impl PartnerSessions {
    pub fn get(&self) -> Option<&PartnerSession> {
        self.current.as_ref()
    }

    /// The record a connect arms — validated, NOT kept: the caller writes the file
    /// first and `keep`s it after (a file that fails to write arms nothing).
    pub fn next(&self, code: &str, server: &str, name: &str, ttl_ms: i64, now_ms: i64) -> Result<PartnerSession, String> {
        Ok(PartnerSession {
            state: State::Waiting,
            code: check_code(code)?,
            server: resolve_server(server)?,
            name: clean_name(name),
            players: 0,
            since_ms: now_ms,
            expires_ms: now_ms + ttl_ms.max(1),
            in_session_ms: None,
            last_status_ms: None,
            detail: None,
            status_stamp: None,
        })
    }

    pub fn keep(&mut self, session: PartnerSession) {
        self.current = Some(session);
    }

    /// What the partner's status file said. `stamp` is what the file looked like on
    /// disk — the same stamp twice is the same file: silence, not a new word.
    /// `None` when nothing of ours is live, or the file did not change.
    pub fn status(&mut self, stamp: Option<u64>, state: StatusState, players: Option<u32>, detail: Option<&str>, now_ms: i64) -> Option<&PartnerSession> {
        let s = self.current.as_mut()?;
        if !s.state.live() || (stamp.is_some() && s.status_stamp == stamp) {
            return None;
        }
        s.status_stamp = stamp;
        s.state = match state {
            StatusState::Connecting | StatusState::Connected => State::Connecting,
            StatusState::InSession => {
                if s.in_session_ms.is_none() {
                    s.in_session_ms = Some(now_ms);
                }
                State::InSession
            }
            StatusState::Left => State::Left,
            StatusState::Failed => State::Failed,
        };
        if let Some(p) = players {
            s.players = p;
        }
        s.detail = detail.map(str::to_string);
        s.last_status_ms = Some(now_ms);
        self.current.as_ref()
    }

    /// The tick's verdicts: a hand-off past its time, or a partner gone silent.
    /// The record when one landed.
    pub fn expire(&mut self, now_ms: i64) -> Option<&PartnerSession> {
        let s = self.current.as_mut()?;
        if s.state == State::Waiting && now_ms >= s.expires_ms {
            s.state = State::Expired;
        } else if matches!(s.state, State::Connecting | State::InSession)
            && now_ms - s.last_status_ms.unwrap_or(s.since_ms) >= STALE_MS
        {
            s.state = State::Stopped;
        } else {
            return None;
        }
        self.current.as_ref()
    }

    /// Leave, or dismiss what ended: the record that went, if one was there.
    pub fn take(&mut self) -> Option<PartnerSession> {
        self.current.take()
    }
}

/// What the partner's status file says.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StatusState {
    Connecting,
    Connected,
    InSession,
    Left,
    Failed,
}

impl StatusState {
    pub fn word(self) -> &'static str {
        match self {
            StatusState::Connecting => "connecting",
            StatusState::Connected => "connected",
            StatusState::InSession => "in_session",
            StatusState::Left => "left",
            StatusState::Failed => "failed",
        }
    }

    fn of(word: &str) -> Option<Self> {
        [StatusState::Connecting, StatusState::Connected, StatusState::InSession, StatusState::Left, StatusState::Failed]
            .into_iter()
            .find(|s| s.word() == word)
    }
}

/// `key=value` lines: split at the FIRST `=`; blank lines and `#` comments skipped;
/// keys and values trimmed; unknown keys kept (a reader ignores what it does not know).
pub fn parse_pairs(text: &str) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = line.split_once('=') {
            if !k.trim().is_empty() {
                out.insert(k.trim().to_string(), v.trim().to_string());
            }
        }
    }
    out
}

/// The hand-off ViceM writes and a partner's client reads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Handoff {
    pub code: String,
    pub server: String,
    pub name: String,
    pub expires_ms: i64,
}

impl Handoff {
    pub fn of(s: &PartnerSession) -> Self {
        Self { code: s.code.clone(), server: s.server.clone(), name: s.name.clone(), expires_ms: s.expires_ms }
    }

    pub fn render(&self) -> String {
        format!("v={VERSION}\nserver={}\ncode={}\nname={}\nexpires={}\n", self.server, self.code, self.name, iso(self.expires_ms))
    }

    /// Refused: another version, a server or an expiry missing or unreadable, a code that is not one.
    pub fn parse(text: &str) -> Result<Handoff, String> {
        let p = parse_pairs(text);
        match p.get("v").map(String::as_str) {
            Some("1") => {}
            other => return Err(format!("the hand-off is version {other:?}, not 1")),
        }
        let expires = p.get("expires").and_then(|s| ms_of_iso(s)).ok_or("the hand-off's expires line is missing or unreadable")?;
        Ok(Self {
            server: resolve_server(p.get("server").map(String::as_str).unwrap_or(""))?,
            code: check_code(p.get("code").map(String::as_str).unwrap_or(""))?,
            name: p.get("name").cloned().unwrap_or_default(),
            expires_ms: expires,
        })
    }
}

/// The status the partner's client writes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Status {
    pub state: StatusState,
    pub players: Option<u32>,
    pub detail: String,
}

impl Status {
    pub fn render(&self) -> String {
        let players = self.players.map(|p| p.to_string()).unwrap_or_default();
        let detail: String = self.detail.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
        format!("v={VERSION}\nstate={}\nplayers={players}\ndetail={detail}\n", self.state.word())
    }

    /// `None` when the text is not a status of ours: another version, a state we do not know.
    pub fn parse(text: &str) -> Option<Status> {
        let p = parse_pairs(text);
        if p.get("v").map(String::as_str) != Some("1") {
            return None;
        }
        Some(Status {
            state: StatusState::of(p.get("state").map(String::as_str).unwrap_or(""))?,
            players: p.get("players").and_then(|v| v.parse().ok()),
            detail: p.get("detail").cloned().unwrap_or_default(),
        })
    }
}

/// `2026-12-09T19:40:00Z` — whole seconds, UTC.
pub fn iso(ms: i64) -> String {
    let secs = ms.div_euclid(1000);
    let (y, m, d) = civil_from_days(secs.div_euclid(86_400));
    let t = secs.rem_euclid(86_400);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", t / 3600, (t % 3600) / 60, t % 60)
}

/// The inverse; `None` for anything else.
pub fn ms_of_iso(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() != 20 || b[4] != b'-' || b[7] != b'-' || b[10] != b'T' || b[13] != b':' || b[16] != b':' || b[19] != b'Z' {
        return None;
    }
    let num = |a: usize, n: usize| s.get(a..a + n).and_then(|x| x.parse::<i64>().ok());
    let (y, m, d) = (num(0, 4)?, num(5, 2)?, num(8, 2)?);
    let (hh, mm, ss) = (num(11, 2)?, num(14, 2)?, num(17, 2)?);
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) || hh > 23 || mm > 59 || ss > 59 {
        return None;
    }
    Some((days_from_civil(y, m, d) * 86_400 + hh * 3600 + mm * 60 + ss) * 1000)
}

/// Days since 1970-01-01 from a civil date, and back (Howard Hinnant's algorithms).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A book with one waiting hand-off, armed at `now`.
    fn armed(ttl_ms: i64, now_ms: i64) -> PartnerSessions {
        let mut b = PartnerSessions::default();
        b.keep(b.next(" K7QM2X ", "their-vps", " Nova ", ttl_ms, now_ms).unwrap());
        b
    }

    #[test]
    fn a_connect_is_checked_before_it_exists() {
        let b = PartnerSessions::default();
        let s = b.next(" K7QM2X ", "their-vps", " Nova ", TTL_MS, 1_000).unwrap();
        assert_eq!((s.state, s.code.as_str(), s.server.as_str(), s.name.as_str()), (State::Waiting, "K7QM2X", "their-vps:30120", "Nova"));
        assert_eq!((s.since_ms, s.expires_ms, s.players), (1_000, 1_000 + TTL_MS, 0));
        let plain = b.next("", "10.0.0.4:7777", "", TTL_MS, 0).unwrap();
        assert_eq!((plain.code.as_str(), plain.server.as_str()), ("", "10.0.0.4:7777"), "an address-only connect carries no code");
        assert!(b.next("not a code!", "x", "", TTL_MS, 0).unwrap_err().contains("not a session code"));
        assert!(b.next(&"a".repeat(65), "x", "", TTL_MS, 0).is_err(), "too long");
        assert_eq!(b.next("ok", "host:0", "", TTL_MS, 0).unwrap_err(), "\"host:0\" is not a server (a host, or host:port)");
        assert!(b.next("ok", "host:99999", "", TTL_MS, 0).is_err(), "a port past 65535");
        assert!(b.next("ok", "a b", "", TTL_MS, 0).is_err(), "a host with a space");
        assert!(b.next("ok", "", "", TTL_MS, 0).is_err(), "no server");
        assert_eq!(b.next("ok", "host", "", 0, 5).unwrap().expires_ms, 6, "a life of zero is still one millisecond");
        assert_eq!(clean_name("a\nb"), "a b", "a line break never reaches the file");
        assert_eq!(clean_name(&"n".repeat(40)).chars().count(), 32);
    }

    #[test]
    fn a_status_climbs_and_then_ends_the_record() {
        let mut b = armed(TTL_MS, 0);
        assert_eq!(b.status(Some(1), StatusState::Connecting, None, None, 1_000).unwrap().state, State::Connecting);
        assert_eq!(b.status(Some(2), StatusState::Connected, None, None, 2_000).unwrap().state, State::Connecting, "connected is still connecting to the session");
        assert!(b.status(Some(2), StatusState::Connected, None, None, 2_500).is_none(), "the same file read again is not a new word");
        assert_eq!(b.get().unwrap().last_status_ms, Some(2_000));
        let s = b.status(Some(3), StatusState::InSession, Some(2), None, 3_000).unwrap();
        assert_eq!((s.state, s.players, s.in_session_ms, s.last_status_ms), (State::InSession, 2, Some(3_000), Some(3_000)));
        let s = b.status(Some(4), StatusState::InSession, Some(3), None, 4_000).unwrap();
        assert_eq!((s.players, s.in_session_ms), (3, Some(3_000)), "the count moves, the entry time stays");
        assert_eq!(b.status(Some(5), StatusState::Left, None, None, 5_000).unwrap().state, State::Left);
        let mut b = armed(TTL_MS, 0);
        assert_eq!(b.status(None, StatusState::Connecting, None, None, 1).unwrap().state, State::Connecting, "no stamp at all always applies");
    }

    #[test]
    fn a_silent_partner_is_stopped_after_five_seconds() {
        let mut b = armed(TTL_MS, 0);
        b.status(Some(1), StatusState::InSession, Some(1), None, 1_000);
        assert!(b.expire(5_999).is_none(), "4,999 ms after the last word is still alive");
        assert_eq!(b.expire(6_000).unwrap().state, State::Stopped, "5,000 ms of silence ends it");
        assert!(b.expire(99_000).is_none(), "and once");
    }

    #[test]
    fn a_hand_off_nobody_took_expires_at_ten_minutes() {
        let mut b = armed(TTL_MS, 1_000);
        assert!(b.expire(1_000 + TTL_MS - 1).is_none());
        assert_eq!(b.expire(1_000 + TTL_MS).unwrap().state, State::Expired);
    }

    #[test]
    fn nothing_of_ours_listens_to_a_status() {
        let mut b = PartnerSessions::default();
        assert!(b.status(Some(1), StatusState::InSession, Some(9), None, 0).is_none(), "no record, no status");
        let mut b = armed(TTL_MS, 0);
        b.status(Some(1), StatusState::Failed, None, Some("server full"), 10);
        assert_eq!(b.get().unwrap().detail.as_deref(), Some("server full"));
        assert!(b.status(Some(2), StatusState::InSession, Some(2), None, 20).is_none(), "a status after the end is not ours");
        assert_eq!(b.get().unwrap().state, State::Failed);
        assert_eq!(b.take().unwrap().state, State::Failed);
        assert!(b.get().is_none() && b.take().is_none(), "dismissed");
    }

    #[test]
    fn the_hand_off_round_trips_with_a_value_holding_an_equals() {
        let mut b = armed(TTL_MS, 0);
        b.keep(b.next("K7QM2X", "their-vps:30120", "a=b c", TTL_MS, 1_796_845_200_000).unwrap());
        let text = Handoff::of(b.get().unwrap()).render();
        assert!(text.starts_with("v=1\nserver=their-vps:30120\ncode=K7QM2X\nname=a=b c\nexpires=2026-12-09T19:50:00Z\n"), "{text}");
        let back = Handoff::parse(&text).unwrap();
        assert_eq!(back, Handoff::of(b.get().unwrap()));
        assert_eq!(back.name, "a=b c", "the first = splits");
        let with_more = format!("{text}# a comment\nfuture=thing\n");
        assert_eq!(Handoff::parse(&with_more).unwrap(), back, "a comment and an unknown key change nothing");
        assert!(Handoff::parse(&text.replace("v=1", "v=2")).unwrap_err().contains("version Some(\"2\")"));
        assert!(Handoff::parse(&text.replace("expires=2026-12-09T19:50:00Z", "expires=soon")).is_err());
        assert!(Handoff::parse("").is_err());
    }

    #[test]
    fn the_status_round_trips_and_refuses_what_is_not_one() {
        let st = Status { state: StatusState::InSession, players: Some(2), detail: "two\nlines".into() };
        let text = st.render();
        assert_eq!(text, "v=1\nstate=in_session\nplayers=2\ndetail=two lines\n");
        assert_eq!(Status::parse(&text).unwrap().state, StatusState::InSession);
        assert_eq!(Status::parse(&text).unwrap().detail, "two lines", "a detail is one line");
        assert!(Status::parse("v=1\r\nstate=connecting\r\n\r\n").unwrap().players.is_none(), "CRLF and a missing count are fine");
        assert!(Status::parse("v=1\nstate=wandering\n").is_none(), "a state we do not know");
        assert!(Status::parse("v=2\nstate=left\n").is_none(), "another version");
        assert!(Status::parse("").is_none());
        for s in [StatusState::Connecting, StatusState::Connected, StatusState::InSession, StatusState::Left, StatusState::Failed] {
            assert_eq!(StatusState::of(s.word()), Some(s));
        }
    }

    #[test]
    fn dates_round_trip_and_match_the_calendar() {
        assert_eq!(ms_of_iso("2026-12-09T19:40:00Z"), Some(1_796_845_200_000));
        assert_eq!(iso(1_796_845_200_000), "2026-12-09T19:40:00Z");
        assert_eq!(iso(0), "1970-01-01T00:00:00Z", "{:?}", civil_from_days(0));
        assert_eq!(iso(86_400_000), "1970-01-02T00:00:00Z");
        for bad in ["", "2026-12-09 19:40:00Z", "2026-13-09T19:40:00Z", "2026-12-09T19:40:00", "2026-12-09T24:00:00Z", "x026-12-09T19:40:00Z"] {
            assert!(ms_of_iso(bad).is_none(), "{bad}");
        }
        let mut ms = 1_796_845_800_000;
        for _ in 0..400 {
            assert_eq!(ms_of_iso(&iso(ms)), Some(ms));
            ms = ms * 7 % 4_000_000_000_000 + 86_400_000;
        }
    }

    #[test]
    fn pairs_split_at_the_first_equals_and_skip_what_is_not_a_pair() {
        let p = parse_pairs("a=1\nb=x=y\n\n# c=3\n  d = 4 \nnonpair\n=5\n");
        assert_eq!(p.get("a").map(String::as_str), Some("1"));
        assert_eq!(p.get("b").map(String::as_str), Some("x=y"));
        assert_eq!(p.get("d").map(String::as_str), Some("4"));
        assert_eq!(p.len(), 3, "a comment, a line with no = and an empty key are not pairs");
    }
}
