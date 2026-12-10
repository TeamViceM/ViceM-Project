//! The sessions brain — who has ViceM's plugin alive inside a game process right
//! now. Pure state like the masterlist: the pipe (vicem-runtime) feeds it hello /
//! title / beat / leave and the host calls `expire` on its tick; `now` is always
//! passed in so the tests are deterministic. The pipe's wire types live here too
//! because both ends (the manager and the plugin crate) share them.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::Presence;

/// The pipe protocol's version. Both ends refuse anything else.
pub const PROTO: u32 = 1;
/// A session without a beat for this long has died (the plugin beats at 1 Hz).
pub const BEAT_TIMEOUT_MS: i64 = 5_000;

/// Plugin → ViceM: the first line. Only what the plugin knows at once — the exe it
/// lives in and that file's SHA-256 (checked against the installed artifact's stamp);
/// the runtime, the profile and the GPU class are ViceM's own knowledge, joined by pid.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Hello {
    pub proto: u32,
    pub plugin: String,
    pub pid: u32,
    pub exe: String,
    pub exe_sha256: String,
}

/// Plugin → ViceM: once the mapped title is found. The title's BLAKE3 rides free in
/// the image's name (`victory-image-<blake3>-<hash>.dll`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TitleInfo {
    pub image: String,
    pub base: String,
    pub size: u64,
}

/// One line plugin → ViceM (JSON, `\n`-terminated).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "t", rename_all = "lowercase", rename_all_fields = "camelCase")]
pub enum ToVicem {
    Hello(Hello),
    Title(TitleInfo),
    Beat { seq: u64 },
    Bye,
}

/// One line ViceM → plugin.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "t", rename_all = "lowercase", rename_all_fields = "camelCase")]
pub enum ToPlugin {
    Welcome { proto: u32, beat_ms: u64 },
    Deny { reason: String },
}

/// One live session.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub player_id: String,
    pub runtime_id: String,
    pub profile_id: String,
    pub hello: Hello,
    pub title: Option<TitleInfo>,
    pub since_ms: i64,
    pub last_beat_ms: i64,
    pub beats: u64,
    /// The SixM server the session is on — `None` in the menus (phase A).
    pub server_id: Option<String>,
}

/// The brain. Keyed by player id: one game per player.
#[derive(Debug, Default)]
pub struct SessionService {
    sessions: HashMap<String, Session>,
}

impl SessionService {
    /// A plugin said hello. Replaces any session the player had.
    pub fn hello(&mut self, player: &str, runtime: &str, profile: &str, hello: Hello, now_ms: i64) -> Session {
        let session = Session {
            player_id: player.to_string(),
            runtime_id: runtime.to_string(),
            profile_id: profile.to_string(),
            hello,
            title: None,
            since_ms: now_ms,
            last_beat_ms: now_ms,
            beats: 0,
            server_id: None,
        };
        self.sessions.insert(player.to_string(), session.clone());
        session
    }

    /// False when the player has no session (a title line after a leave, say).
    pub fn title(&mut self, player: &str, title: TitleInfo) -> bool {
        match self.sessions.get_mut(player) {
            Some(s) => {
                s.title = Some(title);
                true
            }
            None => false,
        }
    }

    /// The new beat count, or `None` if there is no session.
    pub fn beat(&mut self, player: &str, now_ms: i64) -> Option<u64> {
        let s = self.sessions.get_mut(player)?;
        s.last_beat_ms = now_ms;
        s.beats += 1;
        Some(s.beats)
    }

    /// The server the session is on — what the transport said at the handshake
    /// (phase A: `None` in the menus). False when the player has no session.
    pub fn set_server(&mut self, player: &str, server_id: Option<String>) -> bool {
        match self.sessions.get_mut(player) {
            Some(s) => {
                s.server_id = server_id;
                true
            }
            None => false,
        }
    }

    pub fn leave(&mut self, player: &str) -> Option<Session> {
        self.sessions.remove(player)
    }

    /// Ends every session silent for `BEAT_TIMEOUT_MS`; returns the players it ended.
    pub fn expire(&mut self, now_ms: i64) -> Vec<String> {
        let dead: Vec<String> = self
            .sessions
            .iter()
            .filter(|(_, s)| now_ms - s.last_beat_ms >= BEAT_TIMEOUT_MS)
            .map(|(id, _)| id.clone())
            .collect();
        for id in &dead {
            self.sessions.remove(id);
        }
        dead
    }

    pub fn get(&self, player: &str) -> Option<&Session> {
        self.sessions.get(player)
    }

    pub fn list(&self) -> Vec<&Session> {
        self.sessions.values().collect()
    }

    pub fn in_game(&self, player: &str) -> bool {
        self.sessions.contains_key(player)
    }
}

/// Stamps presence with the sessions brain's truth. An in-game player's presence IS
/// their session (where they are is where the game is); an in-game player the brain
/// has offline gets an entry of their own.
pub fn merge_presence(presence: &mut Vec<Presence>, sessions: &SessionService) {
    for p in presence.iter_mut() {
        if let Some(s) = sessions.get(&p.id) {
            p.in_game = true;
            p.server_id = s.server_id.clone();
            p.since = crate::masterlist::iso(s.since_ms);
        }
    }
    for s in sessions.list() {
        if !presence.iter().any(|p| p.id == s.player_id) {
            presence.push(Presence {
                id: s.player_id.clone(),
                server_id: s.server_id.clone(),
                since: crate::masterlist::iso(s.since_ms),
                in_game: true,
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hello(pid: u32) -> Hello {
        Hello { proto: PROTO, plugin: "fake-0.1.0".into(), pid, exe: "victory.exe".into(), exe_sha256: "ab".repeat(32) }
    }

    #[test]
    fn a_session_lives_from_hello_to_leave() {
        let mut s = SessionService::default();
        let sess = s.hello("me", "victory-nvidia", "4gb-menus", hello(4242), 1_000);
        assert_eq!(sess.beats, 0);
        assert!(s.in_game("me"));
        assert!(s.title("me", TitleInfo { image: "victory-image-b99f876b.dll".into(), base: "0x7ffa8d100000".into(), size: 1 << 27 }));
        assert_eq!(s.beat("me", 2_000), Some(1));
        assert_eq!(s.beat("me", 3_000), Some(2));
        let gone = s.leave("me").expect("a session to leave");
        assert_eq!(gone.beats, 2);
        assert_eq!(gone.title.map(|t| t.image), Some("victory-image-b99f876b.dll".into()));
        assert!(!s.in_game("me"));
        assert!(s.beat("me", 4_000).is_none());
    }

    #[test]
    fn a_silent_plugin_expires_after_five_seconds() {
        let mut s = SessionService::default();
        s.hello("me", "victory-nvidia", "4gb-menus", hello(1), 0);
        s.beat("me", 4_999);
        assert!(s.expire(6_000).is_empty(), "999 ms after the last beat is still alive");
        assert_eq!(s.expire(9_999), vec!["me".to_string()], "5,000 ms without a beat ends it");
        assert!(!s.in_game("me"));
    }

    #[test]
    fn a_new_hello_replaces_the_old_session() {
        let mut s = SessionService::default();
        s.hello("me", "r", "p", hello(1), 0);
        s.beat("me", 1_000);
        let again = s.hello("me", "r", "p", hello(2), 2_000);
        assert_eq!(again.hello.pid, 2);
        assert_eq!(again.beats, 0);
        assert_eq!(s.list().len(), 1);
    }

    #[test]
    fn the_wire_round_trips_as_json_lines() {
        let h = ToVicem::Hello(Hello { proto: 1, plugin: "0.1.0".into(), pid: 7, exe: "victory.exe".into(), exe_sha256: "ff".repeat(32) });
        let line = serde_json::to_string(&h).unwrap();
        assert!(line.starts_with(r#"{"t":"hello","proto":1,"plugin":"0.1.0","pid":7,"exe":"victory.exe","exeSha256":"#));
        assert!(matches!(serde_json::from_str::<ToVicem>(&line).unwrap(), ToVicem::Hello(_)));
        let w = r#"{"t":"welcome","proto":1,"beatMs":1000}"#;
        assert!(matches!(serde_json::from_str::<ToPlugin>(w).unwrap(), ToPlugin::Welcome { beat_ms: 1000, .. }));
        let d = r#"{"t":"deny","reason":"not the process ViceM launched"}"#;
        assert!(matches!(serde_json::from_str::<ToPlugin>(d).unwrap(), ToPlugin::Deny { .. }));
        assert_eq!(serde_json::to_string(&ToVicem::Beat { seq: 12 }).unwrap(), r#"{"t":"beat","seq":12}"#);
        assert_eq!(serde_json::to_string(&ToVicem::Bye).unwrap(), r#"{"t":"bye"}"#);
        let t = ToVicem::Title(TitleInfo { image: "x".into(), base: "0x1".into(), size: 2 });
        assert_eq!(serde_json::to_string(&t).unwrap(), r#"{"t":"title","image":"x","base":"0x1","size":2}"#);
    }

    #[test]
    fn presence_carries_in_game_and_the_session_wins() {
        let mut s = SessionService::default();
        s.hello("vacay_mike", "r", "p", hello(1), 0);
        let mut presence = vec![
            Presence { id: "vacay_mike".into(), server_id: Some("vice-nights".into()), since: "x".into(), in_game: false },
            Presence { id: "noor".into(), server_id: Some("vice-nights".into()), since: "x".into(), in_game: false },
        ];
        merge_presence(&mut presence, &s);
        let mike = presence.iter().find(|p| p.id == "vacay_mike").unwrap();
        assert!(mike.in_game, "an in-game player is marked");
        assert_eq!(mike.server_id, None, "in the menus there is no server — the session is the truth");
        assert!(mike.since.ends_with('Z'), "the session's since, as ISO: {}", mike.since);
        assert!(!presence.iter().find(|p| p.id == "noor").unwrap().in_game);
        s.hello("sofiar", "r", "p", hello(9), 0);
        let mut presence = vec![];
        merge_presence(&mut presence, &s);
        assert!(presence.iter().any(|p| p.id == "sofiar" && p.in_game), "an in-game player the brain has offline gets an entry");
        assert_eq!(presence.len(), 2);
    }

    /// A peer ON a server reads "On <server> · in game" — the server is
    /// the session's once the transport says so (phase A: this ViceM's own plugin
    /// is in the menus, `server_id` None; a second client's peer is on one).
    #[test]
    fn a_session_on_a_server_is_where_the_player_is() {
        let mut s = SessionService::default();
        s.hello("vacay_mike", "victory-nvidia", "4gb-menus", hello(1), 1_000);
        assert!(!s.set_server("nobody", Some("kelly-cnr".into())), "no session, nothing to set");
        assert!(s.set_server("vacay_mike", Some("kelly-cnr".into())));
        assert_eq!(s.get("vacay_mike").unwrap().server_id.as_deref(), Some("kelly-cnr"));
        assert_eq!(s.beat("vacay_mike", 2_000), Some(1), "the server rides along");
        let mut presence = vec![];
        merge_presence(&mut presence, &s);
        let mike = presence.iter().find(|p| p.id == "vacay_mike").unwrap();
        assert!(mike.in_game && mike.server_id.as_deref() == Some("kelly-cnr"), "{mike:?}");
        assert!(s.set_server("vacay_mike", None), "back to the menus");
        assert_eq!(s.get("vacay_mike").unwrap().server_id, None);
    }

    #[test]
    fn presence_serializes_in_game_only_when_true() {
        let p = Presence { id: "a".into(), server_id: None, since: "x".into(), in_game: false };
        assert!(!serde_json::to_string(&p).unwrap().contains("inGame"), "existing readers are untouched");
        let p = Presence { id: "a".into(), server_id: None, since: "x".into(), in_game: true };
        assert!(serde_json::to_string(&p).unwrap().contains(r#""inGame":true"#));
    }
}
