//! The runtime catalog — data, not code: what ViceM knows about a compat-layer
//! runtime, pinned. Compiled in (XSEmu's shape) so a signed catalog can ship over it
//! later and this stays the fallback. Every pin was verified against a real build.

use std::{collections::BTreeMap, path::Path};

use serde::{Deserialize, Serialize};

use crate::{home::Home, preflight::Preflight};

pub const CATALOG_JSON: &str = include_str!("catalog.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub schema: u32,
    pub entries: Vec<Entry>,
}

impl Catalog {
    pub fn find(&self, id: &str) -> Option<&Entry> {
        self.entries.iter().find(|e| e.id == id)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub repo: String,
    pub pin: Pin,
    pub license: String,
    pub toolchain: String,
    pub build: Vec<String>,
    pub artifact: String,
    pub agility: AgilityPin,
    pub profiles: Vec<Profile>,
    pub notes: String,
}

impl Entry {
    pub fn profile(&self, id: &str) -> Option<&Profile> {
        self.profiles.iter().find(|p| p.id == id)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pin {
    pub tag: String,
    pub commit: String,
    /// Filled when build-from-source lands: the codeload tarball's SHA-256 (git is
    /// blocked on the dev box — the exact bytes are the same guarantee as commit+tree).
    pub tarball_sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgilityPin {
    pub version: String,
    pub url: String,
    pub nupkg_sha256: String,
    pub dll_sha256: String,
    pub signer: String,
    pub inside: String,
    pub install_to: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Dlss {
    Off,
    IfRtx,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub class: String,
    pub series: String,
    pub fps_cap: u32,
    pub dlss: Dlss,
    pub frame_gen: bool,
    /// `true` only for a profile measured on a machine ViceM has recorded.
    pub measured: bool,
    /// The `--set` values.
    pub env: BTreeMap<String, String>,
    pub expects: String,
}

impl Profile {
    pub fn dlss_args(&self, pf: &Preflight) -> Vec<String> {
        let on = matches!(self.dlss, Dlss::IfRtx) && pf.gpu.dlss;
        vec!["--dlss".into(), if on { "quality".into() } else { "off".into() }]
    }

    /// The validated command's shape: `play <exe> --series-s|x --dlss … [--no-framegen-ready]
    /// --fps N --set K=V…` (the `--set` values in key order, so two builds agree).
    pub fn command(&self, pf: &Preflight, game_exe: &Path) -> Vec<String> {
        let mut args = vec!["play".to_string(), game_exe.to_string_lossy().into_owned(), format!("--series-{}", self.series)];
        args.extend(self.dlss_args(pf));
        if !(self.frame_gen && pf.gpu.frame_gen_capable()) {
            args.push("--no-framegen-ready".into());
        }
        args.extend(["--fps".to_string(), self.fps_cap.to_string()]);
        for (k, v) in &self.env {
            args.push("--set".into());
            args.push(format!("{k}={v}"));
        }
        args
    }

    /// Everything the child sees: the home's paths, the log level, then the profile's values.
    pub fn env_map(&self, home: &Home, entry: &Entry, game_dir: &Path, log_level: &str) -> BTreeMap<String, String> {
        let mut env = BTreeMap::new();
        env.insert("VICTORY_GAME_DIR".into(), game_dir.to_string_lossy().into_owned());
        env.insert("VICTORY_CACHE_DIR".into(), home.cache_dir(&entry.id).to_string_lossy().into_owned());
        env.insert("VICTORY_DATA_DIR".into(), home.data_dir(&entry.id).to_string_lossy().into_owned());
        env.insert("VICTORY_LOG".into(), log_level.to_string());
        env.extend(self.env.clone());
        env
    }
}

pub fn catalog() -> Result<Catalog, String> {
    serde_json::from_str(CATALOG_JSON).map_err(|e| format!("the embedded catalog does not parse: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::preflight::{Gpu, Vendor};
    use std::path::PathBuf;

    #[test]
    fn the_catalog_parses_with_its_pins() {
        let c = catalog().expect("the embedded catalog parses");
        assert_eq!(c.entries.len(), 1);
        let e = &c.entries[0];
        assert_eq!(e.id, "victory-nvidia");
        assert_eq!(e.pin.commit, "829188e9".to_string() + "69ff");
        // the codeload tarball's bytes for that commit (verified equal to a
        // validated build copy, file by file) — the pin a tarball fetch allows
        assert_eq!(e.pin.tarball_sha256.as_deref(), Some("ec349842a4d901e2b9f9c0f6407d9b2774d22a9c4e8d28e45aa4647b9bf451d7"));
        assert_eq!(e.license, "GPL-3.0-or-later");
        assert_eq!(e.agility.version, "1.614.1");
        assert_eq!(e.agility.nupkg_sha256.len(), 64);
        assert_eq!(e.agility.dll_sha256, "8a23d826b25b4329522ff451cb52b7f2b34d7f2913cfeb878371ce8bd765fe2d");
        assert!(e.agility.url.starts_with("https://api.nuget.org/"));
        assert_eq!(e.profiles.len(), 5);
        assert!(c.find("victory-nvidia").is_some());
        assert!(c.find("nope").is_none());
        assert_eq!(e.artifact, "target/release/victory.exe");
        assert_eq!(e.build, ["cargo", "build", "--locked", "--release", "-p", "victory"]);
    }

    #[test]
    fn every_profile_has_its_words_and_a_class() {
        for e in catalog().unwrap().entries {
            for p in &e.profiles {
                assert!(!p.expects.is_empty(), "{} has no expectations", p.id);
                assert!(p.fps_cap > 0);
            }
            assert!(e.profile("4gb-menus").unwrap().measured, "the validated one says so");
            assert!(!e.profile("8gb-safe").unwrap().measured);
        }
    }

    #[test]
    fn the_validated_profile_builds_the_validated_command() {
        // a 4 GB card without DLSS — the world-attempt command for that class
        let e = &catalog().unwrap().entries[0];
        let p = e.profile("4gb-menus").unwrap();
        let cmd = p.command(&Preflight::fixture_gtx1650(), Path::new(r"F:\game\game_scarlett_master.exe"));
        assert_eq!(cmd, [
            "play", r"F:\game\game_scarlett_master.exe",
            "--series-s", "--dlss", "off", "--no-framegen-ready", "--fps", "30",
            "--set", "VICTORY_CARD_ROOM_FOR_TARGETS_MB=1536",
            "--set", "VICTORY_JOIN_PARTS=1",
            "--set", "VICTORY_PIPELINE_WORKERS=2",
            "--set", "VICTORY_TEXTURE_BUDGET_MB=1536",
            "--set", "VICTORY_THIN=0",
        ].map(String::from));
        let world = e.profile("4gb-world-attempt").unwrap();
        assert!(world.command(&Preflight::fixture_gtx1650(), Path::new("x")).contains(&"VICTORY_RENDER_SCALE=0.5".to_string()));
    }

    #[test]
    fn a_gtx_never_gets_dlss_and_an_rtx_may() {
        let e = &catalog().unwrap().entries[0];
        let rtx = Preflight::fixture_rtx4070();
        let std = e.profile("12gb-standard").unwrap();
        assert_eq!(std.dlss_args(&rtx), ["--dlss", "quality"]);
        let gtx_12 = Preflight { gpu: Gpu { name: "GTX 1660 SUPER".into(), vendor: Vendor::Nvidia, vram_mb: 12_288, dlss: false }, ..rtx.clone() };
        assert_eq!(std.dlss_args(&gtx_12), ["--dlss", "off"]);
        let full = e.profile("16gb-full").unwrap();
        assert!(!full.command(&rtx, Path::new("x")).contains(&"--no-framegen-ready".to_string()), "frame gen on for an RTX 40+");
        assert!(full.command(&gtx_12, Path::new("x")).contains(&"--no-framegen-ready".to_string()), "never on a GTX");
    }

    #[test]
    fn the_env_is_the_profile_over_the_home_and_the_log_level() {
        let e = &catalog().unwrap().entries[0];
        let p = e.profile("4gb-menus").unwrap();
        let home = Home::new(PathBuf::from(r"D:\home"));
        let env = p.env_map(&home, e, Path::new(r"F:\game"), "info");
        assert_eq!(env.get("VICTORY_GAME_DIR").unwrap(), r"F:\game");
        assert_eq!(env.get("VICTORY_CACHE_DIR").unwrap(), r"D:\home\runtimes\victory-nvidia\cache");
        assert_eq!(env.get("VICTORY_DATA_DIR").unwrap(), r"D:\home\runtimes\victory-nvidia\data");
        assert_eq!(env.get("VICTORY_LOG").unwrap(), "info");
        assert_eq!(env.get("VICTORY_TEXTURE_BUDGET_MB").unwrap(), "1536");
        assert!(env.get("VICTORY_RENDER_SCALE").is_none());
    }
}
