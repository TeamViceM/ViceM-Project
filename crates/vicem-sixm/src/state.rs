//! The plugin's state machine — pure, so the tests drive it without a pipe: what it
//! says and when. The thread (`thread.rs`) only moves bytes.

use std::sync::atomic::AtomicBool;

use vicem_core::session::{Hello, TitleInfo, ToPlugin, ToVicem, PROTO};

/// Set by DllMain on DETACH: the thread stops retrying.
pub static SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum State {
    Connecting,
    AwaitingWelcome,
    Beating,
    Stopped,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Out {
    Line(String),
}

#[derive(Debug, Clone)]
pub struct Plugin {
    pub hello: Hello,
    pub state: State,
    beat_ms: u64,
    last_beat_ms: u64,
    seq: u64,
    title_sent: bool,
}

impl Plugin {
    pub fn new(hello: Hello) -> Self {
        Self { hello, state: State::Connecting, beat_ms: 1000, last_beat_ms: 0, seq: 0, title_sent: false }
    }

    /// The pipe is open: the HELLO line.
    pub fn connected(&mut self) -> String {
        self.state = State::AwaitingWelcome;
        serde_json::to_string(&ToVicem::Hello(self.hello.clone())).unwrap()
    }

    /// A line from ViceM. Only a welcome in this protocol starts the beats — and the
    /// beat clock starts with it (the first beat is one period later, whatever the
    /// machine's clock reads); anything else (a deny, a foreign proto, garbage) stops
    /// the plugin for good.
    pub fn on_line(&mut self, line: &str, now_ms: u64) {
        match serde_json::from_str::<ToPlugin>(line.trim()) {
            Ok(ToPlugin::Welcome { proto, beat_ms }) if proto == PROTO => {
                self.beat_ms = beat_ms;
                self.last_beat_ms = now_ms;
                self.state = State::Beating;
            }
            _ => self.state = State::Stopped,
        }
    }

    pub fn on_eof(&mut self) {
        self.state = State::Stopped;
    }

    /// The fake's `--beat-ms`: the period ViceM's welcome set, overridden for a check.
    pub fn set_beat_ms(&mut self, ms: u64) {
        self.beat_ms = ms;
    }

    /// The period in force (the welcome's, or the fake's override).
    pub fn beat_ms(&self) -> u64 {
        self.beat_ms
    }

    /// The beat for `now_ms`, once per period; nothing unless beating.
    pub fn on_tick(&mut self, now_ms: u64) -> Vec<Out> {
        if self.state != State::Beating || now_ms.saturating_sub(self.last_beat_ms) < self.beat_ms {
            return vec![];
        }
        self.last_beat_ms = now_ms;
        self.seq += 1;
        vec![Out::Line(serde_json::to_string(&ToVicem::Beat { seq: self.seq }).unwrap())]
    }

    /// The TITLE line, once — the title is mapped once.
    pub fn title_found(&mut self, t: TitleInfo) -> Option<String> {
        if self.state == State::Stopped || self.title_sent {
            return None;
        }
        self.title_sent = true;
        Some(serde_json::to_string(&ToVicem::Title(t)).unwrap())
    }

    /// The BYE line; the plugin is stopped after it.
    pub fn bye(&mut self) -> String {
        self.state = State::Stopped;
        serde_json::to_string(&ToVicem::Bye).unwrap()
    }
}
