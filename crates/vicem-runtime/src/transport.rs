//! The SixM session transport — ViceM's own HTTP client to the session server (the
//! game never makes this call). Phase A is HTTP JSON to the masterlist's session
//! routes; the trait is what the raw-socket transport replaces later — same brain,
//! same calls.

use std::io::{Read, Write};
use std::net::TcpStream;

use serde_json::Value;

use vicem_core::session::Hello;

/// What ViceM says to the session server on the plugin's behalf. The handshake
/// names the server the player is on when there is one (phase A: this ViceM's
/// own plugin is in the menus — `None`; a peer speaking for a player on a
/// server has one).
pub trait SessionTransport: Send + Sync {
    fn handshake(&self, player: &str, runtime: &str, profile: &str, hello: &Hello, server: Option<&str>) -> Result<(), String>;
    fn beat(&self, session: &str) -> Result<(), String>;
    fn leave(&self, session: &str) -> Result<(), String>;
}

/// HTTP/1.1 POST over a `std::net::TcpStream` — no HTTP client dependency in the core.
#[derive(Debug, Clone)]
pub struct HttpTransport {
    pub host: String,
    pub port: u16,
}

impl HttpTransport {
    /// One POST; the JSON back, or the status line and body in words.
    pub fn post(&self, path: &str, body: Value) -> Result<Value, String> {
        let mut s = TcpStream::connect((self.host.as_str(), self.port)).map_err(|e| e.to_string())?;
        let json = body.to_string();
        let req = format!(
            "POST {path} HTTP/1.1\r\nHost: {h}:{p}\r\nContent-Type: application/json\r\nContent-Length: {n}\r\nConnection: close\r\n\r\n{json}",
            h = self.host,
            p = self.port,
            n = json.len()
        );
        s.write_all(req.as_bytes()).map_err(|e| e.to_string())?;
        let mut resp = Vec::new();
        s.read_to_end(&mut resp).map_err(|e| e.to_string())?;
        let text = String::from_utf8_lossy(&resp);
        let status = text.lines().next().unwrap_or("").to_string();
        let body = text.split_once("\r\n\r\n").map(|(_, b)| b).unwrap_or("").to_string();
        if !status.contains(" 200 ") {
            return Err(format!("{status}: {body}"));
        }
        serde_json::from_str(&body).map_err(|e| e.to_string())
    }
}

impl SessionTransport for HttpTransport {
    fn handshake(&self, player: &str, runtime: &str, profile: &str, hello: &Hello, server: Option<&str>) -> Result<(), String> {
        let mut body = serde_json::json!({ "playerId": player, "runtime": runtime, "profile": profile, "hello": hello });
        if let Some(s) = server {
            body["serverId"] = Value::String(s.to_string());
        }
        self.post("/v1/session/handshake", body).map(|_| ())
    }
    fn beat(&self, session: &str) -> Result<(), String> {
        self.post("/v1/session/beat", serde_json::json!({ "session": session })).map(|_| ())
    }
    fn leave(&self, session: &str) -> Result<(), String> {
        self.post("/v1/session/leave", serde_json::json!({ "session": session })).map(|_| ())
    }
}

/// For a ViceM with no session server to talk to: swallows everything.
pub struct NullTransport;
impl SessionTransport for NullTransport {
    fn handshake(&self, _: &str, _: &str, _: &str, _: &Hello, _: Option<&str>) -> Result<(), String> {
        Ok(())
    }
    fn beat(&self, _: &str) -> Result<(), String> {
        Ok(())
    }
    fn leave(&self, _: &str) -> Result<(), String> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use vicem_core::session::{Hello, PROTO};

    /// A one-request HTTP server on a scratch port; returns what it read.
    fn serve_once() -> (u16, std::sync::mpsc::Receiver<String>) {
        use std::io::{Read, Write};
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let mut req = Vec::new();
            let mut buf = [0u8; 4096];
            loop {
                let n = s.read(&mut buf).unwrap();
                if n == 0 { break; }
                req.extend_from_slice(&buf[..n]);
                if let Some(pos) = req.windows(4).position(|w| w == b"\r\n\r\n") {
                    let head = String::from_utf8_lossy(&req[..pos]).to_string();
                    let len: usize = head.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse().unwrap())).unwrap_or(0);
                    if req.len() >= pos + 4 + len { break; }
                }
            }
            s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}").unwrap();
            let _ = tx.send(String::from_utf8_lossy(&req).to_string());
        });
        (port, rx)
    }

    #[test]
    fn the_handshake_is_one_post_with_the_hello_inside() {
        let (port, seen) = serve_once();
        let t = HttpTransport { host: "127.0.0.1".into(), port };
        let hello = Hello { proto: PROTO, plugin: "test".into(), pid: 7, exe: "victory.exe".into(), exe_sha256: "ab".repeat(32) };
        t.handshake("me", "victory-nvidia", "4gb-menus", &hello, None).unwrap();
        let req = seen.recv().unwrap();
        let first = req.lines().next().unwrap_or("");
        assert_eq!(first, "POST /v1/session/handshake HTTP/1.1", "{req}");
        assert!(req.contains(r#""playerId":"me""#) && req.contains(r#""runtime":"victory-nvidia""#) && req.contains(r#""pid":7"#), "{req}");
        assert!(!req.contains("serverId"), "in the menus there is no server to name: {req}");
        assert!(req.contains(&format!("Host: 127.0.0.1:{port}")), "{req}");
    }

    /// A peer's handshake names the server the player is on.
    #[test]
    fn a_peer_s_handshake_names_its_server() {
        let (port, seen) = serve_once();
        let t = HttpTransport { host: "127.0.0.1".into(), port };
        let hello = Hello { proto: PROTO, plugin: "fake-peer".into(), pid: 0, exe: "victory.exe".into(), exe_sha256: "0".repeat(64) };
        t.handshake("vacay_mike", "victory-nvidia", "4gb-menus", &hello, Some("kelly-cnr")).unwrap();
        let req = seen.recv().unwrap();
        assert!(req.contains(r#""playerId":"vacay_mike""#) && req.contains(r#""serverId":"kelly-cnr""#), "{req}");
    }

    #[test]
    fn a_refusal_is_the_status_line_in_words() {
        use std::io::Write;
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let mut buf = [0u8; 4096];
            let _ = std::io::Read::read(&mut s, &mut buf);
            s.write_all(b"HTTP/1.1 409 Conflict\r\nContent-Length: 26\r\nConnection: close\r\n\r\n{\"error\":\"no such session\"}").unwrap();
        });
        let t = HttpTransport { host: "127.0.0.1".into(), port };
        let err = t.beat("me").unwrap_err();
        assert!(err.starts_with("HTTP/1.1 409") && err.contains("no such session"), "{err}");
    }

    #[test]
    fn the_null_transport_swallows_everything() {
        let hello = Hello { proto: PROTO, plugin: "t".into(), pid: 1, exe: "e".into(), exe_sha256: "0".repeat(64) };
        NullTransport.handshake("me", "r", "p", &hello, None).unwrap();
        NullTransport.beat("me").unwrap();
        NullTransport.leave("me").unwrap();
    }
}
