//! The layer built from source. The source is a codeload tarball, so the pin is
//! that tarball's SHA-256 — the exact bytes, verified before anything is
//! extracted (a None pin refuses with the hash seen: the catalog is filled by hand
//! from it). The tarball is unpacked into ViceM's own `source\` (never built inside
//! an archive; re-extracting replaces the folder whole), and the catalog's build
//! command runs there, stdout to a file (the service). The build stamp is the tree
//! (the tarball's hash) and the toolchain together — what the shader cache is
//! keyed on, so a pre-warm made for another stamp is stale.

use std::{
    fs,
    io::{Read, Seek},
    path::{Path, PathBuf},
};

use crate::catalog::Entry;

/// `https://github.com/<owner>/<repo>` + a commit → codeload's tarball for it.
pub fn tarball_url(entry: &Entry) -> String {
    let repo = entry.repo.trim_end_matches('/');
    let path = repo.strip_prefix("https://github.com/").unwrap_or(repo.trim_start_matches("https://"));
    format!("https://codeload.github.com/{path}/tar.gz/{}", entry.pin.commit)
}

/// The tarball at `path` is the pinned one. A pin that is not there yet refuses with
/// the hash seen — the one run that fills the catalog.
pub fn verify(entry: &Entry, path: &Path) -> Result<(), String> {
    let seen = crate::agility::sha256_file(path)?;
    match entry.pin.tarball_sha256.as_deref() {
        Some(pinned) if pinned.eq_ignore_ascii_case(&seen) => Ok(()),
        Some(pinned) => Err(format!("the tarball is not the pinned one: sha256 {seen}, the catalog pins {pinned}")),
        None => Err(format!("the tarball's sha256 is {seen} — pin it in the catalog (tarballSha256) before building from it")),
    }
}

/// Fetches the commit's tarball to `to`, then verifies it against the pin.
pub fn fetch_source(entry: &Entry, to: &Path) -> Result<(), String> {
    crate::fetch::to(&tarball_url(entry), to)?;
    verify(entry, to)
}

/// The tarball at `to`: fetched unless it is already there and verifies against
/// the pin (a second build of the same pin needs no network).
pub fn ensure_tarball(entry: &Entry, to: &Path) -> Result<(), String> {
    if to.is_file() && verify(entry, to).is_ok() {
        return Ok(());
    }
    fetch_source(entry, to)
}

/// Unpacks the tarball into `dir` — ViceM's own folder, replaced whole — with the
/// tarball's one top folder stripped (codeload names it `<repo>-<commit>`). Files
/// and folders only: a link or anything else in the archive is skipped, not made;
/// so is git's `pax_global_header` at the root (the commit id it travels with).
pub fn extract(tarball: &Path, dir: &Path) -> Result<(), String> {
    if dir.exists() {
        fs::remove_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let file = fs::File::open(tarball).map_err(|e| format!("{}: {e}", tarball.display()))?;
    let mut archive = tar::Archive::new(flate2::read::GzDecoder::new(file));
    let mut top: Option<String> = None;
    for entry in archive.entries().map_err(|e| format!("{}: {e}", tarball.display()))? {
        let mut entry = entry.map_err(|e| format!("{}: {e}", tarball.display()))?;
        let path = entry.path().map_err(|e| e.to_string())?.into_owned();
        let Some(name) = path.to_str() else { continue };
        let Some((first, rest)) = name.split_once('/') else {
            continue; // git's `pax_global_header`: the commit id, not a file to make
        };
        if rest.is_empty() {
            // the top folder itself (an entry of its own in codeload's archives)
            if top.as_deref().is_some_and(|t| t != first) {
                return Err(format!("{}: two top folders ({first:?})", tarball.display()));
            }
            top = Some(first.to_string());
            continue;
        }
        let to = dir.join(rest);
        if entry.header().entry_type().is_dir() {
            fs::create_dir_all(&to).map_err(|e| format!("{}: {e}", to.display()))?;
        } else if entry.header().entry_type().is_file() {
            if let Some(parent) = to.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
            }
            let mut out = fs::File::create(&to).map_err(|e| format!("{}: {e}", to.display()))?;
            std::io::copy(&mut entry, &mut out).map_err(|e| format!("{}: {e}", to.display()))?;
        }
    }
    if top.is_none() {
        return Err(format!("{}: empty archive", tarball.display()));
    }
    Ok(())
}

/// The catalog's build command: `(program, args, cwd)` — run in the source folder,
/// where `rust-toolchain.toml` names the toolchain rustup picks up.
pub fn build_command(entry: &Entry, source: &Path) -> (String, Vec<String>, PathBuf) {
    let mut parts = entry.build.iter().map(String::as_str);
    (parts.next().unwrap_or("cargo").to_string(), parts.map(str::to_string).collect(), source.to_path_buf())
}

/// The build stamp: the tree and the toolchain, hashed — 64 hex.
pub fn stamp(tree: &str, toolchain: &str) -> String {
    crate::agility::sha256_bytes(format!("{tree}\n{toolchain}").as_bytes())
}

/// One line of ViceM's own in the build's log — the steps before and after the
/// command, so the log says what happened even when the command never ran.
pub fn note(log: &Path, text: &str) {
    use std::io::Write;
    if let Some(parent) = log.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(log) {
        let _ = writeln!(f, "{text}");
    }
}

/// Keeps the last `keep` lines of a log as it grows (the build's and the pre-warm's
/// progress); the session's own tail is `service::LogTail`.
#[derive(Default)]
pub struct Tail {
    offset: u64,
    partial: String,
    pub lines: Vec<String>,
}

impl Tail {
    pub fn read(&mut self, path: &Path, keep: usize) {
        let Ok(mut f) = fs::File::open(path) else { return };
        if f.seek(std::io::SeekFrom::Start(self.offset)).is_err() {
            return;
        }
        let mut bytes = Vec::new();
        if f.read_to_end(&mut bytes).is_err() {
            return;
        }
        self.offset += bytes.len() as u64;
        self.partial.push_str(&String::from_utf8_lossy(&bytes));
        let mut rest = self.partial.as_str();
        let mut fresh = Vec::new();
        while let Some(i) = rest.find('\n') {
            let (line, tail) = rest.split_at(i);
            fresh.push(crate::telemetry::strip_ansi(line.trim_end_matches('\r')));
            rest = &tail[1..];
        }
        self.partial = rest.to_string();
        self.lines.extend(fresh);
        if self.lines.len() > keep {
            self.lines.drain(..self.lines.len() - keep);
        }
    }
}

/// Test fakes shared by this module's tests and the service's.
#[cfg(test)]
pub(crate) mod testkit {
    /// A tar.gz shaped like codeload's: git's `pax_global_header` at the root (the
    /// commit id it travels with), one top folder, a folder with a file, a file.
    pub fn tarball(top: &str, files: &[(&str, &str)]) -> Vec<u8> {
        let enc = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        let mut ar = tar::Builder::new(enc);
        let pax_body: &[u8] = b"52 comment=829188e969ff0000000000000000000000000000\n";
        let mut pax = tar::Header::new_gnu();
        pax.set_size(pax_body.len() as u64);
        pax.set_mode(0o644);
        pax.set_cksum();
        ar.append_data(&mut pax, "pax_global_header", pax_body).unwrap();
        let mut dir = tar::Header::new_gnu();
        dir.set_entry_type(tar::EntryType::Directory);
        dir.set_size(0);
        dir.set_mode(0o755);
        dir.set_cksum();
        ar.append_data(&mut dir, format!("{top}/"), std::io::empty()).unwrap();
        let mut sub = dir.clone();
        sub.set_cksum();
        ar.append_data(&mut sub, format!("{top}/apps/"), std::io::empty()).unwrap();
        for (name, body) in files {
            let mut h = tar::Header::new_gnu();
            h.set_size(body.len() as u64);
            h.set_mode(0o644);
            h.set_cksum();
            ar.append_data(&mut h, format!("{top}/{name}"), body.as_bytes()).unwrap();
        }
        ar.into_inner().unwrap().finish().unwrap()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::build::testkit::tarball;
    use crate::catalog::catalog;
    use std::io::Write;

    fn entry_with_sha(sha: Option<&str>) -> Entry {
        let mut e = catalog().unwrap().entries.into_iter().next().unwrap();
        e.pin.tarball_sha256 = sha.map(str::to_string);
        e
    }

    #[test]
    fn a_tarball_is_verified_before_it_is_extracted() {
        let d = tempfile::tempdir().unwrap();
        let bytes = tarball("Repo-abc123", &[("Cargo.toml", "[workspace]\n"), ("apps/victory/src/main.rs", "fn main() {}\n")]);
        let tgz = d.path().join("src.tgz");
        fs::write(&tgz, &bytes).unwrap();
        let sha = crate::agility::sha256_file(&tgz).unwrap();
        // the right pin → extracted into the target with the top folder stripped
        verify(&entry_with_sha(Some(&sha)), &tgz).unwrap();
        let out = d.path().join("source");
        extract(&tgz, &out).unwrap();
        assert_eq!(fs::read_to_string(out.join("Cargo.toml")).unwrap(), "[workspace]\n");
        assert!(out.join("apps/victory/src/main.rs").is_file());
        assert_eq!(fs::read_dir(&out).unwrap().count(), 2, "no top folder left");
        // a wrong pin → refused, with both hashes in the words; nothing extracted
        let wrong = entry_with_sha(Some(&"0".repeat(64)));
        let err = verify(&wrong, &tgz).unwrap_err();
        assert!(err.contains(&sha) && err.contains("0000"), "{err}");
        // no pin → the hash seen and the instruction
        let err = verify(&entry_with_sha(None), &tgz).unwrap_err();
        assert!(err.contains(&sha) && err.contains("pin it"), "{err}");
        // extracting again over the same folder replaces it whole — nothing stale
        fs::write(out.join("stale.txt"), "x").unwrap();
        extract(&tgz, &out).unwrap();
        assert!(!out.join("stale.txt").exists());
        assert!(out.join("Cargo.toml").is_file());
    }

    #[test]
    fn the_url_is_the_commit_s_tarball() {
        let e = entry_with_sha(None);
        assert_eq!(tarball_url(&e), "https://codeload.github.com/trustno1-coder/VIctory-NVIDIA/tar.gz/829188e969ff");
    }

    #[test]
    fn the_build_command_is_the_catalog_one_in_the_source_dir() {
        let e = entry_with_sha(None);
        let source = Path::new(r"D:\home\runtimes\victory-nvidia\source");
        let (program, args, cwd) = build_command(&e, source);
        assert_eq!(program, "cargo");
        assert_eq!(args, vec!["build", "--locked", "--release", "-p", "victory"]);
        assert_eq!(cwd, source);
    }

    #[test]
    fn the_stamp_is_the_tree_and_the_toolchain() {
        assert_eq!(stamp("abc", "1.98.1").len(), 64);
        assert_ne!(stamp("abc", "1.98.1"), stamp("abd", "1.98.1"));
        assert_ne!(stamp("abc", "1.98.1"), stamp("abc", "1.99.0"));
    }

    #[test]
    fn the_tail_keeps_the_last_lines_and_strips_colour() {
        let d = tempfile::tempdir().unwrap();
        let log = d.path().join("build.log");
        fs::write(&log, b"   Compiling a\n\x1b[32m   Finished\x1b[0m\npart").unwrap();
        let mut t = Tail::default();
        t.read(&log, 4);
        assert_eq!(t.lines, vec!["   Compiling a".to_string(), "   Finished".to_string()], "colour stripped; the partial line held back");
        fs::OpenOptions::new().append(true).open(&log).unwrap().write_all(b"ial\nthird\nfourth\n").unwrap();
        t.read(&log, 2);
        assert_eq!(t.lines, vec!["third".to_string(), "fourth".to_string()], "the partial completes; the last two kept");
    }
}
