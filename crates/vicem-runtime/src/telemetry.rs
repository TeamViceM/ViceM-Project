//! The layer's log, read. Lines are tracing-coloured, so ANSI is stripped first;
//! every field is `Option` — unknown is unknown, never invented. The numbers the
//! tests assert are real runs' own (`scripts/logstats.py` prints them).

use serde::{Deserialize, Serialize};

/// Removes `ESC [ … m` (and any other `ESC [ … <letter>`) sequences.
pub fn strip_ansi(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\x1b' && chars.peek() == Some(&'[') {
            chars.next();
            for x in chars.by_ref() {
                if x.is_ascii_alphabetic() {
                    break;
                }
            }
        } else {
            out.push(c);
        }
    }
    out
}

/// The latest reading of everything the log says about the run.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Telemetry {
    pub fps: Option<f32>,
    pub frame_ms: Option<f32>,
    pub preparing_ms: Option<f32>,
    pub gpu_ms: Option<f32>,
    pub draws: Option<u32>,
    pub committed_mb: Option<u32>,
    pub card_used_mb: Option<u32>,
    pub card_budget_mb: Option<u32>,
    pub shared_mb: Option<u32>,
    pub private_mb: Option<u32>,
    pub resident_mb: Option<u32>,
    pub pc_free_mb: Option<u32>,
    pub texture_slots: Option<u32>,
    pub textures_due: Option<u32>,
    pub textures_waiting: Option<u32>,
    pub pipeline_wait_ms: Option<u32>,
    pub files_opened: u32,
    pub last_file: Option<String>,
    /// The story load started (`story000` / `shared_minigame000` opened). The log
    /// never says the world was REACHED — the UI says "loading the story", nothing more.
    pub story_load: bool,
    pub warn: u32,
    pub error: u32,
    pub trouble: Vec<String>,
    pub mods: Vec<String>,
    pub exit_code: Option<i32>,
}

/// The run's peaks — what the summary says after it ends.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Peaks {
    pub max_fps: f32,
    pub min_fps: Option<f32>,
    pub max_frame_ms: Option<f32>,
    pub max_card_used_mb: u32,
    pub max_shared_mb: u32,
    pub max_committed_mb: u32,
    pub max_private_mb: u32,
    pub max_texture_slots: u32,
    pub max_texture_due: u32,
    pub max_pipeline_wait_ms: Option<u32>,
    pub pipeline_waits: u32,
}

impl Peaks {
    fn update(&mut self, t: &Telemetry) {
        if let Some(f) = t.fps {
            self.max_fps = self.max_fps.max(f);
            self.min_fps = Some(self.min_fps.map_or(f, |m| m.min(f)));
        }
        if let Some(v) = t.frame_ms {
            self.max_frame_ms = Some(self.max_frame_ms.map_or(v, |m| m.max(v)));
        }
        if let Some(v) = t.card_used_mb {
            self.max_card_used_mb = self.max_card_used_mb.max(v);
        }
        if let Some(v) = t.shared_mb {
            self.max_shared_mb = self.max_shared_mb.max(v);
        }
        if let Some(v) = t.committed_mb {
            self.max_committed_mb = self.max_committed_mb.max(v);
        }
        if let Some(v) = t.private_mb {
            self.max_private_mb = self.max_private_mb.max(v);
        }
        if let Some(v) = t.texture_slots {
            self.max_texture_slots = self.max_texture_slots.max(v);
        }
        if let Some(v) = t.textures_due {
            self.max_texture_due = self.max_texture_due.max(v);
        }
        if let Some(v) = t.pipeline_wait_ms {
            self.max_pipeline_wait_ms = Some(self.max_pipeline_wait_ms.map_or(v, |m| m.max(v)));
        }
    }
}

/// How many notable lines are kept (the tail of the run).
const NOTABLE: usize = 30;

#[derive(Debug, Default)]
pub struct Parser {
    pub t: Telemetry,
    pub peaks: Peaks,
    pub preload_shaders: Option<u32>,
    /// `file <i> of <n>` of the pre-warm's progress line.
    pub preload_file: Option<(u32, u32)>,
    /// `<pct> % of bytes` of the same line — the one number for the bar.
    pub preload_pct: Option<u32>,
    pub preload_pipelines: Option<(u32, u32)>,
    /// The last few lines worth showing (warnings, errors, trouble, story load,
    /// pipeline waits; the mods are counted in `mods`, not noted).
    pub notable: Vec<String>,
}

/// The digits right after `anchor`.
fn int_after(s: &str, anchor: &str) -> Option<u32> {
    let rest = s.split_once(anchor)?.1.trim_start();
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    digits.parse().ok()
}

/// `<done> of <total>, <n> s` and nothing else on the line — the pre-warm's pipeline
/// step as it goes (`1000 of 1792, 184 s`); the "in the pipeline library" line is its end.
fn pipeline_progress(line: &str) -> Option<(u32, u32)> {
    let (done, rest) = line.trim().split_once(" of ")?;
    let (total, tail) = rest.split_once(", ")?;
    let tail = tail.trim_end();
    if !tail.ends_with(" s") || !tail[..tail.len() - 2].chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    Some((done.parse().ok()?, total.parse().ok()?))
}

impl Parser {
    /// One raw line. `Some(exit_code)` once the `exit=` line is seen.
    pub fn feed(&mut self, raw: &str) -> Option<i32> {
        let line = strip_ansi(raw);
        let line = line.trim_end();
        if let Some(code) = line.strip_prefix("exit=").and_then(|r| r.trim().parse::<i32>().ok()) {
            self.t.exit_code = Some(code);
            return Some(code);
        }
        if line.contains(" WARN ") {
            self.t.warn += 1;
            self.note(&line);
        }
        if line.contains(" ERROR ") {
            self.t.error += 1;
            self.note(&line);
        }
        for needle in ["first-chance exception", "device lost", "device removed"] {
            if line.contains(needle) {
                self.t.trouble.push(line.to_string());
                self.note(&line);
            }
        }
        self.parse_line(&line);
        self.peaks.update(&self.t);
        None
    }

    fn note(&mut self, line: &str) {
        self.notable.push(line.to_string());
        let len = self.notable.len();
        if len > NOTABLE {
            self.notable.drain(..len - NOTABLE);
        }
    }

    fn parse_line(&mut self, line: &str) {
        let t = &mut self.t;
        if let Some((before, rest)) = line.split_once(" fps, ") {
            // `30.0 fps, 33.3 ms/frame (0.3 preparing: …; 0.0 on the GPU; …), 18 draws/frame, …`
            if let Some((ms, tail)) = rest.split_once(" ms/frame (") {
                if let Some(f) = before.rsplit(' ').next().and_then(|w| w.parse::<f32>().ok()) {
                    t.fps = Some(f);
                }
                t.frame_ms = ms.parse().ok();
                if let Some((prep, tail2)) = tail.split_once(" preparing:") {
                    t.preparing_ms = prep.parse().ok();
                    if let Some((_, tail3)) = tail2.split_once("; ") {
                        if let Some((gpu, _)) = tail3.split_once(" on the GPU") {
                            t.gpu_ms = gpu.parse().ok();
                        }
                    }
                }
                if let Some((_, tail3)) = tail.split_once("), ") {
                    if let Some((d, _)) = tail3.split_once(" draws/frame") {
                        t.draws = d.parse().ok();
                    }
                }
            }
        } else if let Some((_, rest)) = line.split_once("memory now: ") {
            t.committed_mb = int_after(rest, "committed ");
            t.card_used_mb = int_after(rest, "the card's own ");
            t.card_budget_mb = int_after(rest, "of a budget of ");
            t.shared_mb = int_after(rest, "shared with the card ");
        } else if line.contains("process memory: ") {
            t.private_mb = int_after(line, "process memory: ");
            t.resident_mb = int_after(line, "the system (");
            t.pc_free_mb = int_after(line, "the PC has ");
        } else if line.contains("textures picked by index, the queue: ") {
            t.texture_slots = int_after(line, "the queue: ");
            t.textures_due = int_after(line, " slots, ");
            if let Some((_, after)) = line.split_once("due (").and_then(|(_, r)| r.split_once("), ")) {
                t.textures_waiting = after.split(' ').next().and_then(|w| w.parse().ok());
            }
        } else if line.contains("compute pipelines: this frame waited") {
            t.pipeline_wait_ms = int_after(line, "waited_ms=");
            self.peaks.pipeline_waits += 1;
            self.note(line);
        } else if let Some((_, rest)) = line.split_once("dstorage: file opened path=\"") {
            let path = rest.split('"').next().unwrap_or_default().to_string();
            t.files_opened += 1;
            t.last_file = Some(path.clone());
            if path.contains("story000") || path.contains("shared_minigame000") {
                t.story_load = true;
                self.note(line);
            }
        } else if let Some((name, _)) = line.strip_prefix("Mod ").and_then(|r| r.split_once(" loaded (")) {
            t.mods.push(name.to_string());
            self.note(line);
        } else if line.contains("(victory\\mods): loaded") {
            // the tracing twin: `… victory_gpu::streamline: mod vicem-sixm (victory\mods): loaded dll=…`
            if let Some((_, name)) = line.split_once(": mod ") {
                let name = name.split(" (victory").next().unwrap_or("").to_string();
                if !name.is_empty() && !t.mods.contains(&name) {
                    t.mods.push(name);
                }
            }
            self.note(line);
        } else if let Some((before, after)) = line.split_once(" shaders in the cache, file ") {
            // `12000 shaders in the cache, file 27 of 34 (79 %, 84 % of bytes), 56 s`
            if let Some(n) = before.rsplit(' ').next().and_then(|w| w.parse::<u32>().ok()) {
                self.preload_shaders = Some(n);
            }
            if let Some((i, rest)) = after.split_once(" of ") {
                let digits = |s: &str| s.trim_start().chars().take_while(char::is_ascii_digit).collect::<String>().parse::<u32>().ok();
                if let (Some(i), Some(n)) = (i.trim().parse::<u32>().ok(), digits(rest)) {
                    self.preload_file = Some((i, n));
                }
            }
            if let Some((_, pct)) = after.split_once("%, ") {
                if let Some(p) = pct.trim_start().chars().take_while(char::is_ascii_digit).collect::<String>().parse::<u32>().ok() {
                    self.preload_pct = Some(p);
                }
            }
        } else if let Some((before, rest)) = line.split_once(" shaders in the cache, ") {
            // the summary line: `25789 shaders in the cache, 196 do not translate, 268 s`
            if rest.contains("do not translate") {
                if let Some(n) = before.rsplit(' ').next().and_then(|w| w.parse::<u32>().ok()) {
                    self.preload_shaders = Some(n);
                }
            }
        } else if let Some(p) = pipeline_progress(line) {
            // `1000 of 1792, 184 s` — the pre-warm's pipeline step as it goes
            self.preload_pipelines = Some(p);
        } else if let Some((done, _)) = line.split_once(" in the pipeline library") {
            if let Some((a, b)) = done.split_once(" of ") {
                if let (Some(a), Some(b)) = (a.trim().parse::<u32>().ok(), b.trim().parse::<u32>().ok()) {
                    self.preload_pipelines = Some((a, b));
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const VN1: &str = include_str!("fixtures/run-vn1.log");
    const VN2: &str = include_str!("fixtures/run-vn2.log");
    const PRE: &str = include_str!("fixtures/preload.log");

    fn parse_all(text: &str) -> (Parser, Option<i32>) {
        let mut p = Parser::default();
        let mut exit = None;
        for line in text.lines() {
            if let Some(code) = p.feed(line) {
                exit = Some(code);
            }
        }
        (p, exit)
    }

    #[test]
    fn ansi_is_stripped_before_matching() {
        assert_eq!(strip_ansi("\x1b[2m2026\x1b[0m \x1b[32m INFO\x1b[0m \x1b[2mvictory\x1b[0m\x1b[2m:\x1b[0m ok"), "2026  INFO victory: ok");
        assert_eq!(strip_ansi("plain"), "plain");
        assert_eq!(strip_ansi("\x1b[3mbase\x1b[0m\x1b[2m=\x1b[0m0x7ffa"), "base=0x7ffa");
    }

    #[test]
    fn the_menus_run_of_11_29() {
        let (p, exit) = parse_all(VN1);
        assert_eq!(exit, None, "run 1 was killed by our own 4-minute cap — no exit line");
        let t = &p.t;
        assert_eq!(t.warn, 36);
        assert_eq!(t.error, 0);
        assert_eq!(t.fps, Some(30.0), "the last reading");
        assert_eq!(t.frame_ms, Some(33.3));
        assert_eq!(t.draws, Some(35));
        assert_eq!(t.card_budget_mb, Some(3344));
        assert_eq!(t.story_load, true, "shared_minigame000_bvh4 opened — the story load starting");
        assert_eq!(t.files_opened, 69);
        assert!(t.trouble.is_empty());
        let k = &p.peaks;
        assert_eq!(k.max_card_used_mb, 1565);
        assert_eq!(k.max_shared_mb, 1228);
        assert_eq!(k.max_committed_mb, 7146);
        assert_eq!(k.max_private_mb, 7145);
        assert!(k.max_fps >= 30.0 && k.min_fps <= Some(20.5), "{k:?}");
        assert!(k.max_texture_due <= 4, "menus: nothing starves");
    }

    #[test]
    fn the_world_run_of_11_29() {
        let (p, exit) = parse_all(VN2);
        assert_eq!(exit, Some(0), "the user closed the window");
        let t = &p.t;
        assert_eq!(t.warn, 45);
        assert_eq!(t.error, 0);
        assert!(t.trouble.is_empty(), "no first-chance exception, no device lost");
        let k = &p.peaks;
        assert_eq!(k.max_card_used_mb, 3391, "the card over its budget");
        assert_eq!(k.max_shared_mb, 5185, "the spill over PCIe");
        assert_eq!(k.max_committed_mb, 14176);
        assert_eq!(k.max_private_mb, 14078);
        assert_eq!(k.min_fps, Some(0.1));
        assert_eq!(k.max_frame_ms, Some(8189.6));
        assert_eq!(k.max_texture_slots, 19334);
        assert_eq!(k.max_texture_due, 14991, "the dark-screen signature");
        assert_eq!(k.max_pipeline_wait_ms, Some(4446));
        assert_eq!(k.pipeline_waits, 11);
        assert_eq!(t.files_opened, 79);
        assert!(t.story_load);
        assert!(p.notable.iter().any(|l| l.contains("compute pipelines: this frame waited")));
    }

    #[test]
    fn the_preload_log() {
        let (p, exit) = parse_all(PRE);
        assert_eq!(exit, Some(0));
        assert_eq!(p.t.warn, 0);
        // the progress line's three numbers, and the summary's final count
        assert_eq!(p.preload_file, Some((27, 34)));
        assert_eq!(p.preload_pct, Some(84));
        assert_eq!(p.preload_shaders, Some(25789));
        assert_eq!(p.preload_pipelines, Some((20, 20)));
    }

    #[test]
    fn the_pre_warm_s_pipeline_step_reads_as_it_goes() {
        // a real pre-warm: `88560 pipelines known, 0 made before (…), 1792 to make, 8 processes`,
        // then every so often `1000 of 1792, 184 s`, then `1792 of 1792 in the pipeline library in 353 s`
        let mut p = Parser::default();
        p.feed("88560 pipelines known, 0 made before (fd8ceff27b40ac6c, on NVIDIA GeForce GTX 1650), 0 bad; 1792 to make, 8 processes");
        assert_eq!(p.preload_pipelines, None);
        p.feed("1000 of 1792, 184 s");
        assert_eq!(p.preload_pipelines, Some((1000, 1792)));
        p.feed("1000 shaders in the cache, file 27 of 34 (79 %, 84 % of bytes), 19 s");
        assert_eq!(p.preload_pipelines, Some((1000, 1792)), "the shader line leaves the pipeline count alone");
        p.feed("1792 of 1792 in the pipeline library in 353 s");
        assert_eq!(p.preload_pipelines, Some((1792, 1792)));
        assert_eq!((p.preload_file, p.preload_pct), (Some((27, 34)), Some(84)));
    }

    #[test]
    fn the_mod_lines_are_collected_once() {
        let mut p = Parser::default();
        p.feed(r"Mod vicem-sixm loaded (C:\Users\x\AppData\Local\victory\mods\vicem-sixm.dll).");
        p.feed(" INFO victory_gpu::streamline: mod vicem-sixm (victory\\mods): loaded dll=C:\\x\\vicem-sixm.dll");
        assert_eq!(p.t.mods, vec!["vicem-sixm".to_string()]);
        assert_eq!(p.notable.len(), 2);
    }

    #[test]
    fn unknown_is_unknown() {
        let mut p = Parser::default();
        p.feed("hello");
        let t = &p.t;
        assert!(t.fps.is_none() && t.card_used_mb.is_none() && t.exit_code.is_none());
    }
}
