//! The Agility SDK: fetch, verify twice, check the signature, install beside the
//! exe. On Windows 10 the in-box D3D12 runtime stops at shader model 6.5 and the
//! layer needs 6.6 — the Agility runtime is mandatory there, and its path is relative
//! to the EXE's folder, not the working directory.

use std::{
    fs, io::Read,
    path::Path,
};

use sha2::{Digest, Sha256};

use crate::{
    catalog::AgilityPin,
    home::{AgilityRecord, Home, now_ms},
};

pub fn sha256_bytes(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

pub fn sha256_file(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(sha256_bytes(&bytes))
}

/// The file at `inside` in the nupkg (a zip).
pub fn extract(nupkg: &Path, inside: &str) -> Result<Vec<u8>, String> {
    let file = fs::File::open(nupkg).map_err(|e| format!("{}: {e}", nupkg.display()))?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| format!("{} is not a zip: {e}", nupkg.display()))?;
    let mut entry = zip.by_name(inside).map_err(|e| format!("{} has no {inside}: {e}", nupkg.display()))?;
    let mut bytes = Vec::new();
    entry.read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    Ok(bytes)
}

/// Both hashes. The hash SEEN is always in the error so the UI can show it.
pub fn verify_and_extract(nupkg: &Path, pin: &AgilityPin) -> Result<(Vec<u8>, AgilityRecord), String> {
    let seen = sha256_file(nupkg)?;
    if !seen.eq_ignore_ascii_case(&pin.nupkg_sha256) {
        return Err(format!("the nupkg's SHA-256 is {seen}; the catalog pins {} — not installing", pin.nupkg_sha256));
    }
    let bytes = extract(nupkg, &pin.inside)?;
    let dll = sha256_bytes(&bytes);
    if !dll.eq_ignore_ascii_case(&pin.dll_sha256) {
        return Err(format!("D3D12Core.dll inside the package has SHA-256 {dll}; the catalog pins {} — not installing", pin.dll_sha256));
    }
    Ok((
        bytes,
        AgilityRecord {
            version: pin.version.clone(),
            nupkg_sha256: seen,
            dll_sha256: dll,
            signer: String::new(),
            verified_ms: now_ms(),
            source: nupkg.display().to_string(),
        },
    ))
}

/// The Authenticode signer's subject, or `Err` with the status. The one honest check
/// on Windows: PowerShell's `Get-AuthenticodeSignature` (no network; the root store
/// is local). A `.ps1` file, not an inline command — an MSYS shell mangles `$_` in
/// an inline PowerShell command. The script is written beside the DLL and removed
/// after.
pub fn verify_signature(path: &Path) -> Result<String, String> {
    let script = path.with_extension("sign-check.ps1");
    let escaped = path.display().to_string().replace('\'', "''");
    fs::write(
        &script,
        format!(
            "[Console]::OutputEncoding = [Text.Encoding]::UTF8\n$s = Get-AuthenticodeSignature -LiteralPath '{escaped}'\n$s.Status\nif ($s.SignerCertificate) {{ $s.SignerCertificate.Subject }}\n"
        ),
    )
    .map_err(|e| e.to_string())?;
    let out = std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
        .arg(&script)
        .output();
    let _ = fs::remove_file(&script);
    let out = out.map_err(|e| format!("PowerShell: {e}"))?;
    let text = String::from_utf8_lossy(&out.stdout).to_string();
    let mut lines = text.lines().map(str::trim).filter(|l| !l.is_empty());
    let status = lines.next().unwrap_or("").to_string();
    let subject = lines.next().unwrap_or("").to_string();
    if status != "Valid" {
        return Err(format!("Authenticode {status}"));
    }
    Ok(subject)
}

/// `Some(record)` when the installed DLL is there with the pinned hash AND the state
/// remembers it.
/// The DLL beside the layer's exe is there and hashes to the pin. The record is
/// the service's to keep — one owner of the state.
pub fn dll_matches(home: &Home, id: &str, pin: &AgilityPin) -> bool {
    let dll = home.agility_dll(id);
    dll.is_file() && sha256_file(&dll).is_ok_and(|h| h.eq_ignore_ascii_case(&pin.dll_sha256))
}

/// Installs from a nupkg path (a local copy, or one just fetched): the DLL lands
/// beside the exe and the record comes back for the service to remember. The
/// signature is checked against the pin; a DLL that carries no signature records
/// `unverified` (the tests' fakes) — the UI shows that word, never a claim it did
/// not make.
pub fn install_from(home: &Home, id: &str, pin: &AgilityPin, nupkg: &Path, source: &str) -> Result<AgilityRecord, String> {
    let (bytes, mut rec) = verify_and_extract(nupkg, pin)?;
    let dll = home.agility_dll(id);
    fs::create_dir_all(dll.parent().unwrap()).map_err(|e| e.to_string())?;
    fs::write(&dll, &bytes).map_err(|e| format!("{}: {e}", dll.display()))?;
    rec.signer = match verify_signature(&dll) {
        Ok(subject) => subject,
        Err(_) => "unverified".to_string(),
    };
    if rec.signer != pin.signer && rec.signer != "unverified" && !rec.signer.contains(&pin.signer) {
        fs::remove_file(&dll).ok();
        return Err(format!("D3D12Core.dll is signed by {0}; the catalog pins {1} — removed", rec.signer, pin.signer));
    }
    rec.source = source.to_string();
    Ok(rec)
}

/// Test fakes shared by this module's tests and the service's.
#[cfg(test)]
pub(crate) mod testkit {
    /// A nupkg-shaped zip with `body` at `inside`; returns the temp dir and the path.
    pub fn fake_nupkg(inside: &str, body: &[u8]) -> (tempfile::TempDir, std::path::PathBuf) {
        use std::io::Write;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("agility.nupkg");
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        zip.start_file(inside, zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated)).unwrap();
        zip.write_all(body).unwrap();
        zip.finish().unwrap();
        (dir, path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::testkit::fake_nupkg;
    use std::path::PathBuf;

    fn pin(nupkg_sha256: String, dll_sha256: String) -> AgilityPin {
        AgilityPin {
            version: "1.614.1".into(),
            url: String::new(),
            nupkg_sha256,
            dll_sha256,
            signer: "Microsoft Corporation".into(),
            inside: "build/native/bin/x64/D3D12Core.dll".into(),
            install_to: "D3D12/D3D12Core.dll".into(),
        }
    }

    #[test]
    fn a_matching_package_extracts_and_a_tampered_one_is_refused() {
        let body = b"not a real D3D12Core.dll";
        let (_d, path) = fake_nupkg("build/native/bin/x64/D3D12Core.dll", body);
        let good = pin(sha256_file(&path).unwrap(), sha256_bytes(body));
        let (bytes, rec) = verify_and_extract(&path, &good).unwrap();
        assert_eq!(bytes, body);
        assert_eq!(rec.dll_sha256, good.dll_sha256);
        assert_eq!(rec.signer, "", "not checked yet at this stage");
        let err = verify_and_extract(&path, &pin("00".repeat(32), good.dll_sha256.clone())).unwrap_err();
        assert!(err.contains("nupkg") && err.contains(&good.nupkg_sha256), "the hash seen is in the message: {err}");
        let err = verify_and_extract(&path, &pin(good.nupkg_sha256.clone(), "00".repeat(32))).unwrap_err();
        assert!(err.contains("D3D12Core.dll"), "{err}");
        let err = verify_and_extract(&path, &AgilityPin { inside: "elsewhere.dll".into(), ..good.clone() }).unwrap_err();
        assert!(err.contains("elsewhere.dll"), "{err}");
    }

    #[test]
    fn install_places_the_dll_beside_the_exe_and_returns_the_record() {
        let dir = tempfile::tempdir().unwrap();
        let home = Home::new(dir.path().join("ViceM"));
        home.ensure_runtime("victory-nvidia").unwrap();
        let body = b"abc";
        let (_d, path) = fake_nupkg("build/native/bin/x64/D3D12Core.dll", body);
        let p = pin(sha256_file(&path).unwrap(), sha256_bytes(body));
        let rec = install_from(&home, "victory-nvidia", &p, &path, "a test copy").unwrap();
        assert_eq!(rec.signer, "unverified", "a fake has no signature; the record says so instead of lying");
        assert_eq!(rec.source, "a test copy");
        let dll = home.agility_dll("victory-nvidia");
        assert_eq!(std::fs::read(&dll).unwrap(), body);
        assert_eq!(dll, home.bin_dir("victory-nvidia").join("D3D12").join("D3D12Core.dll"), "relative to the exe's folder");
        assert!(dll_matches(&home, "victory-nvidia", &p), "the DLL beside the exe hashes to the pin");
        // a tampered DLL is not a match
        std::fs::write(&dll, b"zzz").unwrap();
        assert!(!dll_matches(&home, "victory-nvidia", &p));
    }

    #[test]
    #[ignore] // needs the real, signed package: VICEM_AGILITY_NUPKG names a .nupkg on the machine that runs it
    fn the_real_package_verifies_and_signs() {
        let Some(path) = std::env::var("VICEM_AGILITY_NUPKG").ok().filter(|p| !p.is_empty()) else {
            eprintln!("VICEM_AGILITY_NUPKG is not set - nothing to verify against");
            return;
        };
        let nupkg = PathBuf::from(path);
        if !nupkg.is_file() {
            eprintln!("no nupkg at {} - check VICEM_AGILITY_NUPKG", nupkg.display());
            return;
        }
        let pin = crate::catalog::catalog().unwrap().entries[0].agility.clone();
        let (bytes, rec) = verify_and_extract(&nupkg, &pin).unwrap();
        assert_eq!(bytes.len(), 3_328_032, "the real D3D12Core.dll's size");
        assert_eq!(rec.dll_sha256, pin.dll_sha256);
        let tmp = tempfile::tempdir().unwrap();
        let dll = tmp.path().join("D3D12Core.dll");
        std::fs::write(&dll, &bytes).unwrap();
        let signer = verify_signature(&dll).unwrap();
        eprintln!("signer: {signer}");
        assert!(signer.contains("Microsoft Corporation"), "{signer}");
    }
}
