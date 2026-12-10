//! The egress posture, stated as facts — never as a claim ViceM cannot check.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PostureLine {
    pub ok: bool,
    pub text: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Posture {
    pub lines: Vec<PostureLine>,
}

/// What the marker scan said about the last run.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanVerdict {
    pub newer: Vec<PathBuf>,
}

pub fn posture(simplewall: bool, last_scan: Option<&ScanVerdict>) -> Posture {
    let mut lines = vec![PostureLine {
        ok: true,
        text: "the game never gets internet — the runtime's policy is loopback-only; ViceM is the only networked component".into(),
    }];
    lines.push(if simplewall {
        PostureLine { ok: true, text: "simplewall is running (default-deny) — ViceM cannot read its rules; the game's rule is yours to keep".into() }
    } else {
        PostureLine { ok: false, text: "simplewall is not running — the runtime's loopback-only policy still holds; the firewall is the belt to its braces".into() }
    });
    lines.push(match last_scan {
        None => PostureLine { ok: true, text: "the game folder is read-only — verified after the first run".into() },
        Some(v) if v.newer.is_empty() => PostureLine { ok: true, text: "the game folder is read-only — verified after the last run: no file written".into() },
        Some(v) => PostureLine {
            ok: false,
            text: format!(
                "{} file{} written in the game folder during the last run: {}",
                v.newer.len(),
                if v.newer.len() == 1 { "" } else { "s" },
                v.newer.iter().map(|p| p.display().to_string()).collect::<Vec<_>>().join(", ")
            ),
        },
    });
    Posture { lines }
}

/// Is simplewall running? A process snapshot — nothing more (ViceM cannot query it).
pub fn simplewall_running() -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
    };
    let snap = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snap == INVALID_HANDLE_VALUE {
        return false;
    }
    let mut entry = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
    let mut found = false;
    let mut ok = unsafe { Process32FirstW(snap, &mut entry) };
    while ok != 0 {
        let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
        let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
        if name.to_lowercase().ends_with("simplewall.exe") {
            found = true;
            break;
        }
        ok = unsafe { Process32NextW(snap, &mut entry) };
    }
    unsafe { CloseHandle(snap) };
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn posture_lines_are_facts() {
        let p = posture(false, None);
        assert_eq!(p.lines.len(), 3);
        assert!(p.lines[0].ok && p.lines[0].text.contains("never gets internet"));
        assert!(!p.lines[1].ok && p.lines[1].text.contains("not running"));
        assert!(p.lines[2].text.contains("first run"));
        let p = posture(true, Some(&ScanVerdict { newer: vec![] }));
        assert!(p.lines[1].ok);
        assert!(p.lines[2].ok && p.lines[2].text.contains("no file written"));
        let p = posture(true, Some(&ScanVerdict { newer: vec![PathBuf::from("x.dat")] }));
        assert!(!p.lines[2].ok && p.lines[2].text.contains("1 file"));
    }

    #[test]
    #[ignore] // reads the process list of the machine it runs on
    fn simplewall_is_seen() {
        eprintln!("simplewall running: {}", simplewall_running());
    }
}
