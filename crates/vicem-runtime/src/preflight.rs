//! The preflight: what the machine it runs on is, and what the runtime needs. The pure
//! half (the class, the findings, the probe's parser) is tested without the OS; the
//! Windows readers are separate functions.

use std::path::Path;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Vendor {
    Nvidia,
    Amd,
    Intel,
    #[default]
    Other,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Gpu {
    pub name: String,
    pub vendor: Vendor,
    pub vram_mb: u64,
    /// DLSS: RTX only. A GTX is Turing without the RT units and never gets it.
    pub dlss: bool,
}

impl Gpu {
    /// Frame generation: RTX 40+ only.
    pub fn frame_gen_capable(&self) -> bool {
        let n = self.name.to_uppercase();
        self.dlss && (n.contains("RTX 40") || n.contains("RTX 50"))
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OsInfo {
    pub major: u32,
    pub minor: u32,
    pub build: u32,
}

/// What `victory.exe shader-model` said.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Capability {
    pub card: String,
    pub runtime_path: String,
    pub shader_model: String,
    pub major: u32,
    pub minor: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    /// `info` | `warn` | `block` — a block stops a launch.
    pub level: String,
    pub text: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preflight {
    pub gpu: Gpu,
    pub ram_mb: u64,
    pub page_file_mb: u64,
    pub os: OsInfo,
    pub agility_required: bool,
    pub capability: Option<Capability>,
    pub class: String,
    pub findings: Vec<Finding>,
    pub at_ms: i64,
}

#[cfg(test)]
impl Preflight {
    /// A 4 GB card on Windows 10 — the class the menus profile is written for.
    pub fn fixture_gtx1650() -> Preflight {
        Preflight {
            gpu: Gpu { name: "NVIDIA GeForce GTX 1650".into(), vendor: Vendor::Nvidia, vram_mb: 4_095, dlss: false },
            ram_mb: 32_767,
            page_file_mb: 32_768,
            os: OsInfo { major: 10, minor: 0, build: 19044 },
            agility_required: true,
            capability: None,
            class: String::new(),
            findings: vec![],
            at_ms: 0,
        }
    }
    pub fn fixture_rtx4070() -> Preflight {
        Preflight {
            gpu: Gpu { name: "NVIDIA GeForce RTX 4070".into(), vendor: Vendor::Nvidia, vram_mb: 12_287, dlss: true },
            ram_mb: 32_767,
            page_file_mb: 32_768,
            os: OsInfo { major: 10, minor: 0, build: 22631 },
            agility_required: false,
            capability: None,
            class: String::new(),
            findings: vec![],
            at_ms: 0,
        }
    }
}

/// `<6 GB → 4gb-menus · 6–8 → 8gb-safe · 8–14 → 12gb-standard · ≥14 → 16gb-full`.
pub fn classify(vram_mb: u64) -> &'static str {
    match vram_mb {
        0..=6_143 => "4gb-menus",
        6_144..=8_191 => "8gb-safe",
        8_192..=14_335 => "12gb-standard",
        _ => "16gb-full",
    }
}

/// The commit limit over RAM: with no page file they are equal.
pub fn page_file_on(total_page_file: u64, total_phys: u64) -> bool {
    total_page_file > total_phys
}

pub fn page_file_mb(total_page_file: u64, total_phys: u64) -> u64 {
    total_page_file.saturating_sub(total_phys)
}

/// Windows 10's in-box D3D12 runtime stops at shader model 6.5.
pub fn agility_required(build: u32) -> bool {
    build < 22000
}

pub fn dlss_allowed(vendor: Vendor, name: &str) -> bool {
    matches!(vendor, Vendor::Nvidia) && name.to_uppercase().contains("RTX")
}

/// `victory.exe shader-model` prints three lines: `card <name>`, `runtime <path>`,
/// `<major>.<minor>` (kebab-case on the command line; `ShaderModel` is unrecognized).
pub fn parse_shader_model(out: &str) -> Result<Capability, String> {
    let (mut card, mut runtime, mut model) = (None, None, None);
    for line in out.lines().map(str::trim).filter(|l| !l.is_empty()) {
        if let Some(c) = line.strip_prefix("card ") {
            card = Some(c.to_string());
        } else if let Some(r) = line.strip_prefix("runtime ") {
            runtime = Some(r.to_string());
        } else if let Some((maj, min)) = line.split_once('.') {
            if let (Ok(major), Ok(minor)) = (maj.parse::<u32>(), min.parse::<u32>()) {
                model = Some((major, minor, line.to_string()));
            }
        }
    }
    match (card, runtime, model) {
        (Some(card), Some(runtime_path), Some((major, minor, shader_model))) => Ok(Capability { card, runtime_path, shader_model, major, minor }),
        _ => Err(format!("the probe's output is not three lines: {out:?}")),
    }
}

/// The findings and the class. A `block` stops a launch; a `warn` is said and shown.
pub fn assess(pf: &mut Preflight) {
    pf.findings.clear();
    pf.class = classify(pf.gpu.vram_mb).to_string();
    pf.agility_required = agility_required(pf.os.build);
    if pf.page_file_mb == 0 && pf.ram_mb <= 34_000 {
        pf.findings.push(Finding { level: "warn".into(), text: "no page file on a 32 GB machine — the first scene load dies without one".into() });
    }
    if pf.gpu.vram_mb < 8_192 {
        pf.findings.push(Finding { level: "info".into(), text: "menus run; the world needs 12 GB VRAM today (8 GB in safe mode on faster cards)".into() });
    }
    match &pf.capability {
        None => pf.findings.push(Finding { level: "block".into(), text: "the capability probe did not run".into() }),
        Some(c) => {
            if (c.major, c.minor) < (6, 6) {
                pf.findings.push(Finding { level: "block".into(), text: format!("shader model {} — the runtime needs 6.6 (every translated shader is 6.6)", c.shader_model) });
            }
            if pf.agility_required && c.runtime_path.to_uppercase().contains("SYSTEM32") {
                pf.findings.push(Finding { level: "block".into(), text: format!("shader model {} from the in-box runtime in SYSTEM32 — the Agility runtime did not take (it must sit in D3D12\\ beside victory.exe)", c.shader_model) });
            }
        }
    }
}

/// Runs the whole preflight: the hardware, then the probe (when the exe is given),
/// then `assess`.
pub fn run(victory_exe: Option<&Path>) -> Result<Preflight, String> {
    let (gpu, ram_mb, page_file_mb, os) = read_hardware()?;
    let capability = match victory_exe {
        Some(exe) if exe.is_file() => Some(run_probe(exe)?),
        _ => None,
    };
    let needs_agility = agility_required(os.build);
    let mut pf = Preflight { gpu, ram_mb, page_file_mb, os, agility_required: needs_agility, capability, class: String::new(), findings: vec![], at_ms: crate::home::now_ms() };
    assess(&mut pf);
    Ok(pf)
}

/// DXGI adapter 0, `GlobalMemoryStatusEx`, `RtlGetVersion`. DXGI is a COM API, so it
/// comes from the full `windows` crate (windows-sys 0.61 no longer carries it); the
/// rest is windows-sys.
pub fn read_hardware() -> Result<(Gpu, u64, u64, OsInfo), String> {
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, DXGI_ERROR_NOT_FOUND, IDXGIFactory1};
    use windows_sys::Wdk::System::SystemServices::RtlGetVersion;
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX, OSVERSIONINFOW};

    let factory: IDXGIFactory1 = unsafe { CreateDXGIFactory1() }.map_err(|e| format!("CreateDXGIFactory1 failed: {e}"))?;
    let adapter = unsafe { factory.EnumAdapters1(0) }.map_err(|e| {
        if e.code() == DXGI_ERROR_NOT_FOUND {
            "no DXGI adapter".to_string()
        } else {
            format!("EnumAdapters1 failed: {e}")
        }
    })?;
    let desc = unsafe { adapter.GetDesc1() }.map_err(|e| format!("GetDesc1 failed: {e}"))?;
    let len = desc.Description.iter().position(|&c| c == 0).unwrap_or(desc.Description.len());
    let name = String::from_utf16_lossy(&desc.Description[..len]).trim().to_string();
    let vram_mb = (desc.DedicatedVideoMemory / (1024 * 1024)) as u64;
    let vendor = match desc.VendorId {
        0x10DE => Vendor::Nvidia,
        0x1002 | 0x1022 => Vendor::Amd,
        0x8086 => Vendor::Intel,
        _ => Vendor::Other,
    };
    let gpu = Gpu { dlss: dlss_allowed(vendor, &name), name, vendor, vram_mb };

    let mut ms = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    if unsafe { GlobalMemoryStatusEx(&mut ms) } == 0 {
        return Err("GlobalMemoryStatusEx failed".into());
    }
    let ram_mb = ms.ullTotalPhys / (1024 * 1024);
    let total = ms.ullTotalPageFile / (1024 * 1024);

    // a plain C struct; zeroed is its valid "unset" state
    let mut os: OSVERSIONINFOW = unsafe { std::mem::zeroed() };
    os.dwOSVersionInfoSize = std::mem::size_of::<OSVERSIONINFOW>() as u32;
    if unsafe { RtlGetVersion(&mut os) } < 0 {
        return Err("RtlGetVersion failed".into());
    }
    Ok((gpu, ram_mb, page_file_mb(total, ram_mb), OsInfo { major: os.dwMajorVersion, minor: os.dwMinorVersion, build: os.dwBuildNumber }))
}

/// `victory.exe shader-model` — three lines, no game. A pipe is right here (the probe
/// prints three lines and exits; it is the GAME's output at volume that a pipe cannot carry).
pub fn run_probe(victory_exe: &Path) -> Result<Capability, String> {
    let out = std::process::Command::new(victory_exe).arg("shader-model").output().map_err(|e| format!("{}: {e}", victory_exe.display()))?;
    let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    parse_shader_model(&text).map_err(|e| format!("{e} — exit {}", out.status.code().unwrap_or(-1)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_class_follows_vram() {
        for (mb, class) in [(0u64, "4gb-menus"), (4_096, "4gb-menus"), (6_143, "4gb-menus"), (6_144, "8gb-safe"), (8_191, "8gb-safe"), (8_192, "12gb-standard"), (14_335, "12gb-standard"), (14_336, "16gb-full"), (24_576, "16gb-full")] {
            assert_eq!(classify(mb), class, "{mb} MB");
        }
    }

    #[test]
    fn the_page_file_is_the_commit_limit_over_ram() {
        assert!(!page_file_on(32_000, 32_000), "commit limit == RAM: no page file");
        assert!(page_file_on(65_000, 32_000));
        assert_eq!(page_file_mb(65_000, 32_000), 33_000);
    }

    #[test]
    fn windows_10_demands_the_agility_runtime() {
        assert!(agility_required(19044), "Windows 10 21H2");
        assert!(!agility_required(22000), "Windows 11");
        assert!(!agility_required(26100));
    }

    #[test]
    fn a_gtx_has_no_dlss() {
        assert!(!dlss_allowed(Vendor::Nvidia, "NVIDIA GeForce GTX 1650"));
        assert!(dlss_allowed(Vendor::Nvidia, "NVIDIA GeForce RTX 3060"));
        assert!(!dlss_allowed(Vendor::Amd, "AMD Radeon RX 7900 XTX"));
        assert!(!dlss_allowed(Vendor::Intel, "Intel Arc A770"));
    }

    #[test]
    fn the_probe_output_is_three_lines() {
        let runtime = "D:\\x\\D3D12\\D3D12Core.dll";
        let out = format!("card NVIDIA GeForce GTX 1650\r\nruntime {runtime}\r\n6.8\r\n");
        let c = parse_shader_model(&out).unwrap();
        assert_eq!(c.card, "NVIDIA GeForce GTX 1650");
        assert_eq!(c.runtime_path, r"D:\x\D3D12\D3D12Core.dll");
        assert_eq!((c.major, c.minor), (6, 8));
        assert!(parse_shader_model("nothing here").is_err());
        assert!(parse_shader_model("card X\nruntime Y\n6.5\n").is_ok(), "6.5 parses; the finding is the assessor's");
    }

    #[test]
    fn the_assessment_names_what_it_found() {
        // Agility required, and the probe good
        let mut pf = Preflight::fixture_gtx1650();
        pf.capability = Some(Capability { card: "NVIDIA GeForce GTX 1650".into(), runtime_path: r"D:\x\bin\D3D12\D3D12Core.dll".into(), shader_model: "6.8".into(), major: 6, minor: 8 });
        assess(&mut pf);
        assert_eq!(pf.class, "4gb-menus");
        assert!(pf.agility_required);
        assert!(!pf.findings.iter().any(|f| f.level == "block"), "{:?}", pf.findings);
        // the Agility runtime did not take: the in-box runtime, 6.5
        let mut pf = Preflight::fixture_gtx1650();
        pf.capability = Some(Capability { card: "x".into(), runtime_path: r"C:\WINDOWS\SYSTEM32\D3D12Core.dll".into(), shader_model: "6.5".into(), major: 6, minor: 5 });
        assess(&mut pf);
        let blocks: Vec<_> = pf.findings.iter().filter(|f| f.level == "block").map(|f| f.text.as_str()).collect();
        assert!(blocks.iter().any(|t| t.contains("6.5")), "{blocks:?}");
        assert!(blocks.iter().any(|t| t.contains("SYSTEM32")), "{blocks:?}");
        // no page file on a 32 GB machine: a warning, never a block
        let mut pf = Preflight::fixture_gtx1650();
        pf.page_file_mb = 0;
        assess(&mut pf);
        assert!(pf.findings.iter().any(|f| f.level == "warn" && f.text.contains("page file")), "{:?}", pf.findings);
        // no probe yet
        let mut pf = Preflight::fixture_gtx1650();
        assess(&mut pf);
        assert!(pf.findings.iter().any(|f| f.level == "block" && f.text.contains("probe")), "{:?}", pf.findings);
    }

    #[test]
    #[ignore] // reads the hardware of the machine it runs on
    fn the_hardware_reads() {
        let (gpu, ram, pf, os) = read_hardware().unwrap();
        eprintln!("{gpu:?} ram {ram} page file {pf} os {os:?}");
        assert!(gpu.vram_mb > 0 && ram > 0 && os.build >= 10_000);
    }
}
