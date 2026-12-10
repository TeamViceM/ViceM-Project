//! One fetch, through the player's firewall: `curl.exe` (the executable a
//! default-deny firewall such as simplewall lets out; the crate carries no HTTP
//! client). Used for the Agility SDK's nupkg and the layer's source tarball.

use std::path::Path;

/// `curl -sSL -o <to> <url>`; the status and curl's own words on a failure.
pub fn to(url: &str, to: &Path) -> Result<(), String> {
    let out = std::process::Command::new("curl.exe")
        .args(["-sSL", "-o"])
        .arg(to)
        .arg(url)
        .output()
        .map_err(|e| format!("curl: {e}"))?;
    if !out.status.success() {
        return Err(format!("curl exited {}: {}", out.status.code().unwrap_or(-1), String::from_utf8_lossy(&out.stderr).trim()));
    }
    Ok(())
}
