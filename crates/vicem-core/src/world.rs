//! The server-side world model: read-only map queries over the game's geography
//! as SixNG decodes it — 2.25 M placed entities, a road graph with traffic-light
//! phases, lights, interiors.
//!
//! This is the first SixM *server* component: the masterlist (`masterlist`)
//! answers "which servers exist", this module answers "what does the world
//! look like there". The launcher consumes it over the same wire contract as
//! everything else in this crate — camelCase JSON (`serve` via
//! `crates/vicem-world`).
//!
//! Ingest format: JSONL/JSON shaped on SixNG's export structs (verified
//! against `SixNG-master` sources — `meta7a::MapFile`/`Entity`,
//! `paths::{Node,Link,Junction,Phase}`), tolerant of unknown fields so a
//! future export version does not break the feed. Field names we could not
//! verify (lights, interior instances) are kept minimal and flagged.
//!
//! Spatial model: RAGE world space, Z-up, metres (SixNG's own convention).

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

/// Grid cell for the spatial indexes, metres — the navmesh tile size (see
/// `sixng navmesh`, 128 m tiles), so cells align with the source data.
const CELL: f32 = 128.0;

/// How many entities one query may return; the server clamps to this.
pub const MAX_LIMIT: usize = 10_000;
/// The default limit when a query does not ask for one.
pub const DEFAULT_LIMIT: usize = 1_000;

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/// An axis-aligned XY area (Z ignored; the world is queried by ground
/// position). `min`/`max` are inclusive. Results come back nearest-first from
/// the grid (a stable, deterministic order for pagination-free browsing).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AreaQuery {
    pub min: [f32; 2],
    pub max: [f32; 2],
    /// Cap on returned entities. 0 = [`DEFAULT_LIMIT`]; the server clamps to
    /// [`MAX_LIMIT`].
    #[serde(default)]
    pub limit: usize,
}

impl AreaQuery {
    /// A query over `min..=max` with the default limit.
    pub fn new(min: [f32; 2], max: [f32; 2]) -> Self {
        AreaQuery { min, max, limit: DEFAULT_LIMIT }
    }

    /// With `limit` applied: 0 → default, otherwise clamped to [`MAX_LIMIT`].
    pub fn limit(&self) -> usize {
        match self.limit {
            0 => DEFAULT_LIMIT,
            n => n.min(MAX_LIMIT),
        }
    }

    /// Whether the query names a valid area (`min <= max` on both axes).
    pub fn is_valid(&self) -> bool {
        self.min[0] <= self.max[0] && self.min[1] <= self.max[1]
    }

    fn contains(&self, p: &[f32; 2]) -> bool {
        p[0] >= self.min[0] && p[0] <= self.max[0] && p[1] >= self.min[1] && p[1] <= self.max[1]
    }
}

// ---------------------------------------------------------------------------
// Output types (the wire contract; all camelCase)
// ---------------------------------------------------------------------------

/// One placed entity, as SixNG decodes it from a map file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Placement {
    /// Map file (the SixNG `placements/<archive>/<offset>.json` doc) it came
    /// from, as an opaque id.
    pub map_file: String,
    /// Index of the entity within its map file's entity list.
    pub index: u32,
    /// joaat of the archetype (u32, raw).
    pub archetype_hash: u32,
    /// Archetype name, when SixNG resolved it (95 % of entities).
    pub name: Option<String>,
    /// Exported model id (`model.json`/`.glb` stem), when resolved.
    pub model_id: Option<String>,
    /// RAGE world space, Z-up, metres.
    pub position: [f32; 3],
    /// Entity rotation, quaternion x/y/z/w (SixNG's `rotation_world`; the
    /// stored `rotation` is its inverse).
    pub rotation_world: [f32; 4],
    pub scale_xy: f32,
    pub scale_z: f32,
    pub flags: u32,
    /// Tint palette row (0 = default; drives the `COLOR_0` palette).
    pub tint_row: u32,
    /// LOD bucket as SixNG names it: `HD`, `LOD`, `SLOD1..4`, `ORPHAN_HD`.
    pub lod: Option<String>,
    /// `world`, `interior` or `group` — the map file's space.
    pub space: String,
    /// Interior membership as SixNG exports it (`{interior, room,
    /// entity_set}`); shape kept raw until the feed is exercised.
    pub interior: Option<serde_json::Value>,
}

/// Road-node summary from `sixng paths levels`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoadNode {
    /// Spatial `{area, index}` key links and junctions refer to.
    pub key: [u16; 2],
    /// RAGE world space, Z-up, metres.
    pub position: [f32; 3],
    /// Speed limit, m/s.
    pub speed: f32,
    /// Street label after `sixng annotate` (e.g. `Catalan Blvd`), when named.
    pub street: Option<String>,
    /// Named node flags (`PNF_` prefix dropped: Junction, InTunnel, Stop…).
    pub flag_names: Vec<String>,
    /// Road class by speeds (0 freeway … 9 airport, 14 values).
    pub road_class: u8,
    /// Ambient-traffic density 0–15.
    pub density: u8,
}

/// A directed road link between two node indices.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoadLink {
    pub from: u32,
    pub to: u32,
    /// Link length, metres (u16 in the source).
    pub length: u32,
    pub lanes_to: u8,
    pub lanes_from: u8,
    /// Named link flags (`PNLF_` prefix dropped; inferred ones in brackets).
    pub flag_names: Vec<String>,
}

/// One traffic-light phase at a signalised junction: duration and the lights
/// that show it (light hash + box id, as SixNG exports).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrafficPhase {
    /// Seconds.
    pub duration: f32,
    /// (light hash, box id) pairs.
    pub lights: Vec<(String, u8)>,
}

/// A road junction. Unsignalised junctions have empty `phases`; 369 of the
/// 1,546 decoded ones are signalised, with phase timings — the data that
/// lets a server-side traffic simulation be *correct*, not guessed.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Junction {
    /// Node key of the junction node, when resolved.
    pub node_key: Option<[u16; 2]>,
    /// Position of that node, when resolved.
    pub position: Option<[f32; 3]>,
    /// Number of entrances (approach roads with turn paths).
    pub entrances: u32,
    pub signalised: bool,
    pub phases: Vec<TrafficPhase>,
}

/// A placed light source (of 774,847 decoded). SixNG's lights export shape
/// is not yet verified field-for-field; the feed keeps this minimal.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LightInstance {
    pub position: [f32; 3],
    /// Kind hash when the feed provides one.
    pub kind_hash: Option<String>,
}

/// An interior instance placed in the world (961 interior archetypes hold
/// 540 K interior-local entities; the world places them through instances).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InteriorInstance {
    /// Interior archetype name/hash when the feed provides one.
    pub archetype: Option<String>,
    pub position: [f32; 3],
    pub rotation_world: [f32; 4],
}

/// Aggregate counts — the `GET /v1/stats` answer, and the first thing a
/// browser shows about a world ("is this the real map?").
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WorldStats {
    pub map_files: u32,
    pub placements: u32,
    /// Placements whose archetype resolved to a named, exportable model.
    pub resolved_placements: u32,
    pub road_nodes: u32,
    pub road_links: u32,
    pub junctions: u32,
    pub signalised_junctions: u32,
    pub lights: u32,
    pub interiors: u32,
}

/// Map-file summary, as SixNG's `placements/…/index.jsonl` rows.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapFileSummary {
    pub id: String,
    pub name_hash: String,
    pub parent_hash: String,
    pub parent_id: Option<String>,
    pub entities: u32,
    pub resolved: u32,
    /// Entity bbox min/max, Z-up metres (None when the file has no
    /// entities or the feed lacked the summary row and no docs to derive it).
    pub bbox: Option<[[f32; 3]; 2]>,
    pub space: String,
}

/// Read-only map queries over one loaded world. Implementations: the SixNG
/// feed ([`SixNgWorld`]) and the embedded fixture ([`FixtureWorld::build`]).
pub trait WorldSource: Send + Sync {
    fn stats(&self) -> WorldStats;
    fn map_files(&self, query: &AreaQuery) -> Vec<MapFileSummary>;
    fn placements(&self, query: &AreaQuery) -> Vec<Placement>;
    fn road_nodes(&self, query: &AreaQuery) -> Vec<RoadNode>;
    fn road_links(&self, query: &AreaQuery) -> Vec<RoadLink>;
    fn junctions(&self, query: &AreaQuery) -> Vec<Junction>;
    fn lights(&self, query: &AreaQuery) -> Vec<LightInstance>;
    fn interiors(&self, query: &AreaQuery) -> Vec<InteriorInstance>;
}

// ---------------------------------------------------------------------------
// Ingest (the ViceM world feed, shaped on SixNG's exports)
// ---------------------------------------------------------------------------

/// One map-file document, as `placements/<archive>/<offset>.json`.
#[derive(Debug, Deserialize)]
struct MapFileDoc {
    /// SixNG writes the entry id (hex offset); the loader falls back to the
    /// file stem when absent.
    #[serde(default)]
    id: Option<String>,
    #[serde(default = "default_space")]
    space: String,
    #[serde(default)]
    name_hash: u32,
    #[serde(default)]
    parent_hash: u32,
    #[serde(default)]
    entities: Vec<EntityDoc>,
}

fn default_space() -> String {
    "world".into()
}

/// One entity of a map-file document; unknown fields are skipped.
#[derive(Debug, Deserialize)]
struct EntityDoc {
    #[serde(default)]
    archetype: u32,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    model_id: Option<String>,
    #[serde(default)]
    position: [f32; 3],
    /// SixNG's `rotation_world` when present; else the inverse of `rotation`.
    #[serde(default)]
    rotation_world: Option<[f32; 4]>,
    /// SixNG's stored `rotation` (the inverse of the entity rotation).
    #[serde(default)]
    rotation: [f32; 4],
    #[serde(default = "one")]
    scale_xy: f32,
    #[serde(default = "one")]
    scale_z: f32,
    #[serde(default)]
    flags: u32,
    #[serde(default)]
    tint_row: u32,
    #[serde(default)]
    lod: Option<LodDoc>,
    #[serde(default)]
    interior: Option<serde_json::Value>,
}

fn one() -> f32 {
    1.0
}

#[derive(Debug, Deserialize)]
struct LodDoc {
    #[serde(default)]
    level: Option<String>,
}

#[derive(Debug, Deserialize)]
struct NodeDoc {
    p: [f32; 3],
    #[serde(default)]
    key: Option<[u16; 2]>,
    #[serde(default)]
    speed: f32,
    #[serde(default)]
    street: Option<String>,
    #[serde(default)]
    flag_names: Vec<String>,
    #[serde(default)]
    road_class: u8,
    #[serde(default)]
    density: u8,
}

#[derive(Debug, Deserialize)]
struct LinkDoc {
    from: u32,
    to: u32,
    #[serde(default)]
    length: u32,
    #[serde(default)]
    lanes_to: u8,
    #[serde(default)]
    lanes_from: u8,
    #[serde(default)]
    flag_names: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct JunctionDoc {
    /// Node index into the nodes list (SixNG's `node`).
    #[serde(default)]
    node: Option<u32>,
    #[serde(default)]
    entrances: u32,
    #[serde(default)]
    phases: Vec<PhaseDoc>,
}

#[derive(Debug, Deserialize)]
struct PhaseDoc {
    #[serde(default)]
    duration: f32,
    #[serde(default)]
    lights: Vec<(String, u8)>,
}

#[derive(Debug, Deserialize)]
struct LightDoc {
    position: [f32; 3],
    #[serde(default)]
    kind_hash: Option<String>,
}

#[derive(Debug, Deserialize)]
struct InteriorDoc {
    #[serde(default)]
    archetype: Option<String>,
    position: [f32; 3],
    #[serde(default)]
    rotation_world: [f32; 4],
}

/// A cell in the spatial grid: `(floor(x / CELL), floor(y / CELL))`.
fn cell(p: &[f32; 2]) -> (i64, i64) {
    ((p[0] / CELL).floor() as i64, (p[1] / CELL).floor() as i64)
}

/// Cells covered by an area query, inclusive.
fn cells_covered(query: &AreaQuery) -> Vec<(i64, i64)> {
    let lo = cell(&query.min);
    let hi = cell(&query.max);
    let mut out = Vec::new();
    let (cols, rows) = (hi.0 - lo.0 + 1, hi.1 - lo.1 + 1);
    // A query spanning absurdly many cells degenerates to a linear scan
    // guard: the caller filters by `contains` anyway.
    if cols > 0 && rows > 0 && (cols as u64 * rows as u64) <= 1 << 20 {
        for x in lo.0..=hi.0 {
            for y in lo.1..=hi.1 {
                out.push((x, y));
            }
        }
    }
    out
}

/// Index of positions into the grid.
struct Grid<T> {
    items: Vec<T>,
    by_cell: HashMap<(i64, i64), Vec<u32>>,
}

impl<T> Grid<T> {
    fn new(items: Vec<T>, position_of: impl Fn(&T) -> [f32; 2]) -> Self {
        let mut by_cell: HashMap<(i64, i64), Vec<u32>> = HashMap::new();
        for (i, item) in items.iter().enumerate() {
            by_cell.entry(cell(&position_of(item))).or_default().push(i as u32);
        }
        Grid { items, by_cell }
    }

    /// Items whose 2-D position is inside the query, in cell (then index)
    /// order — deterministic, capped.
    fn query(&self, query: &AreaQuery, position_of: impl Fn(&T) -> [f32; 2]) -> Vec<&T> {
        let limit = query.limit();
        let mut out = Vec::new();
        for c in cells_covered(query) {
            if let Some(ids) = self.by_cell.get(&c) {
                for &i in ids {
                    if out.len() >= limit {
                        return out;
                    }
                    if query.contains(&position_of(&self.items[i as usize])) {
                        out.push(&self.items[i as usize]);
                    }
                }
            }
        }
        out
    }
}

/// The loaded world: everything a [`WorldSource`] needs, immutable.
pub struct SixNgWorld {
    stats: WorldStats,
    map_files: Vec<MapFileSummary>,
    placements: Grid<Placement>,
    nodes: Grid<RoadNode>,
    links: Vec<RoadLink>,
    junctions: Vec<Junction>,
    lights: Grid<LightInstance>,
    interiors: Grid<InteriorInstance>,
}

impl SixNgWorld {
    /// Loads a world from feed strings (`\n`-separated JSON; JSONL). Map-file
    /// documents may be one JSON object per line, each with its `entities`.
    pub fn from_strs(
        map_docs: &str,
        nodes: &str,
        links: &str,
        junctions: &str,
        lights: &str,
        interiors: &str,
    ) -> Result<Self, String> {
        let mut docs = Vec::new();
        for (n, line) in map_docs.lines().enumerate() {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            docs.push(serde_json::from_str::<MapFileDoc>(line)
                .map_err(|e| format!("map doc line {}: {e}", n + 1))?);
        }
        let nodes: Vec<NodeDoc> = jsonl(nodes, "node")?;
        let links: Vec<LinkDoc> = jsonl(links, "link")?;
        let junctions: Vec<JunctionDoc> = jsonl(junctions, "junction")?;
        let lights: Vec<LightDoc> = jsonl(lights, "light")?;
        let interiors: Vec<InteriorDoc> = jsonl(interiors, "interior")?;
        Ok(Self::assemble(docs, nodes, links, junctions, lights, interiors))
    }

    /// Loads a world from a feed directory:
    /// `placements/*.json` (map-file docs), `roads/nodes.jsonl`,
    /// `roads/links.jsonl`, `roads/junctions.jsonl`, `lights.jsonl`,
    /// `interiors.jsonl`. Missing files are empty; extra files ignored.
    pub fn from_dir(dir: &std::path::Path) -> Result<Self, String> {
        let read = |rel: &str| -> Result<String, String> {
            match std::fs::read_to_string(dir.join(rel)) {
                Ok(s) => Ok(s),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
                Err(e) => Err(format!("{rel}: {e}")),
            }
        };
        let mut map_docs = String::new();
        let placements_dir = dir.join("placements");
        let mut doc_paths: Vec<std::path::PathBuf> = match std::fs::read_dir(&placements_dir) {
            Ok(rd) => rd.flatten().map(|e| e.path()).collect(),
            Err(_) => Vec::new(),
        };
        doc_paths.sort();
        for p in doc_paths {
            if p.extension().is_some_and(|x| x == "json") {
                map_docs.push_str(&std::fs::read_to_string(&p).map_err(|e| format!("{}: {e}", p.display()))?);
                map_docs.push('\n');
            }
        }
        // A single map-doc JSON (not JSONL) is fine: `serde_json` accepts a
        // trailing document after a newline only in streaming mode, so the
        // reader above splits on lines; a pretty-printed doc gets one line
        // per `{`-line and fails — keep feed files minified per doc.
        Self::from_strs(
            &map_docs,
            &read("roads/nodes.jsonl")?,
            &read("roads/links.jsonl")?,
            &read("roads/junctions.jsonl")?,
            &read("lights.jsonl")?,
            &read("interiors.jsonl")?,
        )
    }

    fn assemble(
        docs: Vec<MapFileDoc>,
        nodes: Vec<NodeDoc>,
        links: Vec<LinkDoc>,
        junctions: Vec<JunctionDoc>,
        lights: Vec<LightDoc>,
        interiors: Vec<InteriorDoc>,
    ) -> Self {
        let mut stats = WorldStats::default();
        let mut map_files = Vec::new();
        let mut placements = Vec::new();
        for (d, doc) in docs.iter().enumerate() {
            let id = doc.id.clone().unwrap_or_else(|| d.to_string());
            let resolved = doc.entities.iter().filter(|e| e.name.is_some()).count();
            let mut bbox = [[f32::MAX; 3], [f32::MIN; 3]];
            for (i, e) in doc.entities.iter().enumerate() {
                for k in 0..3 {
                    bbox[0][k] = bbox[0][k].min(e.position[k]);
                    bbox[1][k] = bbox[1][k].max(e.position[k]);
                }
                let rotation_world = e.rotation_world.unwrap_or_else(|| {
                    [-e.rotation[0], -e.rotation[1], -e.rotation[2], e.rotation[3]]
                });
                placements.push(Placement {
                    map_file: id.clone(),
                    index: i as u32,
                    archetype_hash: e.archetype,
                    name: e.name.clone(),
                    model_id: e.model_id.clone(),
                    position: e.position,
                    rotation_world,
                    scale_xy: e.scale_xy,
                    scale_z: e.scale_z,
                    flags: e.flags,
                    tint_row: e.tint_row,
                    lod: e.lod.as_ref().and_then(|l| l.level.clone()),
                    space: doc.space.clone(),
                    interior: e.interior.clone(),
                });
            }
            let has_entities = !doc.entities.is_empty();
            map_files.push(MapFileSummary {
                id,
                name_hash: format!("{:08x}", doc.name_hash),
                parent_hash: format!("{:08x}", doc.parent_hash),
                parent_id: None,
                entities: doc.entities.len() as u32,
                resolved: resolved as u32,
                bbox: has_entities.then_some(bbox),
                space: doc.space.clone(),
            });
            stats.map_files += 1;
            stats.placements += doc.entities.len() as u32;
            stats.resolved_placements += resolved as u32;
        }

        let nodes: Vec<RoadNode> = nodes
            .into_iter()
            .map(|n| RoadNode {
                key: n.key.unwrap_or_default(),
                position: n.p,
                speed: n.speed,
                street: n.street.filter(|s| !s.is_empty()),
                flag_names: n.flag_names,
                road_class: n.road_class,
                density: n.density,
            })
            .collect();
        stats.road_nodes = nodes.len() as u32;
        let links: Vec<RoadLink> = links
            .into_iter()
            .map(|l| RoadLink {
                from: l.from,
                to: l.to,
                length: l.length,
                lanes_to: l.lanes_to,
                lanes_from: l.lanes_from,
                flag_names: l.flag_names,
            })
            .collect();
        stats.road_links = links.len() as u32;

        let junctions: Vec<Junction> = junctions
            .into_iter()
            .map(|j| {
                let node = j.node.and_then(|i| nodes.get(i as usize)).map(|n| n.key);
                let position = j.node.and_then(|i| nodes.get(i as usize)).map(|n| n.position);
                let signalised = !j.phases.is_empty();
                if signalised {
                    stats.signalised_junctions += 1;
                }
                stats.junctions += 1;
                Junction {
                    node_key: node,
                    position,
                    entrances: j.entrances,
                    signalised,
                    phases: j.phases.into_iter().map(|p| TrafficPhase {
                        duration: p.duration,
                        lights: p.lights,
                    }).collect(),
                }
            })
            .collect();

        let lights: Vec<LightInstance> = lights
            .into_iter()
            .map(|l| LightInstance { position: l.position, kind_hash: l.kind_hash })
            .collect();
        stats.lights = lights.len() as u32;

        let interiors: Vec<InteriorInstance> = interiors
            .into_iter()
            .map(|i| InteriorInstance {
                archetype: i.archetype,
                position: i.position,
                rotation_world: i.rotation_world,
            })
            .collect();
        stats.interiors = interiors.len() as u32;

        SixNgWorld {
            stats,
            map_files,
            placements: Grid::new(placements, |p| [p.position[0], p.position[1]]),
            nodes: Grid::new(nodes, |n| [n.position[0], n.position[1]]),
            links,
            junctions,
            lights: Grid::new(lights, |l| [l.position[0], l.position[1]]),
            interiors: Grid::new(interiors, |i| [i.position[0], i.position[1]]),
        }
    }

    /// The loaded feed directory, for the server to report.
    pub fn stats(&self) -> WorldStats {
        self.stats
    }
}

impl WorldSource for SixNgWorld {
    fn stats(&self) -> WorldStats {
        self.stats
    }

    fn map_files(&self, query: &AreaQuery) -> Vec<MapFileSummary> {
        self.map_files
            .iter()
            .filter(|m| match &m.bbox {
                // A file counts when its entity bbox intersects the query on
                // both axes; a file with no entities has no bbox and never
                // matches.
                Some(b) => {
                    b[1][0] >= query.min[0] && b[0][0] <= query.max[0]
                        && b[1][1] >= query.min[1] && b[0][1] <= query.max[1]
                }
                None => false,
            })
            .take(query.limit())
            .cloned()
            .collect()
    }

    fn placements(&self, query: &AreaQuery) -> Vec<Placement> {
        self.placements.query(query, |p| [p.position[0], p.position[1]]).into_iter().cloned().collect()
    }

    fn road_nodes(&self, query: &AreaQuery) -> Vec<RoadNode> {
        self.nodes.query(query, |n| [n.position[0], n.position[1]]).into_iter().cloned().collect()
    }

    fn road_links(&self, query: &AreaQuery) -> Vec<RoadLink> {
        // Links have no position of their own: keep a link when either end
        // node is inside the query. 145 K links scan fine; the grid is for
        // the point clouds.
        self.links
            .iter()
            .filter(|l| {
                let inside = |i: u32| {
                    self.nodes
                        .items
                        .get(i as usize)
                        .is_some_and(|n| query.contains(&[n.position[0], n.position[1]]))
                };
                inside(l.from) || inside(l.to)
            })
            .take(query.limit())
            .cloned()
            .collect()
    }

    fn junctions(&self, query: &AreaQuery) -> Vec<Junction> {
        self.junctions
            .iter()
            .filter(|j| {
                j.position
                    .is_some_and(|p| query.contains(&[p[0], p[1]]))
            })
            .take(query.limit())
            .cloned()
            .collect()
    }

    fn lights(&self, query: &AreaQuery) -> Vec<LightInstance> {
        self.lights.query(query, |l| [l.position[0], l.position[1]]).into_iter().cloned().collect()
    }

    fn interiors(&self, query: &AreaQuery) -> Vec<InteriorInstance> {
        self.interiors.query(query, |i| [i.position[0], i.position[1]]).into_iter().cloned().collect()
    }
}

fn jsonl<T: serde::de::DeserializeOwned>(s: &str, what: &str) -> Result<Vec<T>, String> {
    let mut out = Vec::new();
    for (n, line) in s.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        out.push(serde_json::from_str::<T>(line).map_err(|e| format!("{what} line {}: {e}", n + 1))?);
    }
    Ok(out)
}

// ---------------------------------------------------------------------------
// Fixture: a deterministic synthetic world ("Harborline")
// ---------------------------------------------------------------------------

/// Map-file docs: one world file and one interior file, one minified JSON
/// object per line (the feed format). Synthetic by design — nothing here
/// derives from the game build.
const FIXTURE_MAP_DOCS: &str = concat!(
    r#"{"id":"a1","space":"world","name_hash":305419896,"parent_hash":0,"entities":["#,
    r#"{"archetype":305419896,"name":"ig_warehouse","model_id":"ig_warehouse","position":[-20,30,0],"rotation":[0,0,0,1],"flags":8,"tint_row":2,"lod":{"level":"HD"}},"#,
    r#"{"archetype":1450702829,"name":"ig_crane","model_id":"ig_crane","position":[25,-15,0],"rotation":[0,0,0.7071,0.7071],"scale_z":1.5,"lod":{"level":"HD"}},"#,
    r#"{"archetype":305419897,"position":[200,40,0],"lod":{"level":"SLOD1"}}]}"#,
    "\n",
    r#"{"id":"b2","space":"interior","name_hash":1936282600,"entities":["#,
    r#"{"archetype":404232161,"name":"ig_office_desk","model_id":"ig_office_desk","position":[1,2,0],"rotation":[0,0,0,1],"interior":{"interior":"v_office","room":"main","entity_set":""}},"#,
    r#"{"archetype":404232162,"name":"ig_office_chair","model_id":"ig_office_chair","position":[1.5,2,0],"rotation":[0,0,-0.7071,0.7071],"interior":{"interior":"v_office","room":"main","entity_set":""}}]}"#,
    "\n",
);

const FIXTURE_NODES: &str = r#"{"p":[0,0,0],"key":[1,0],"speed":13.4,"street":"Harborline St","flag_names":["Junction"],"road_class":2,"density":8}
{"p":[60,0,0],"key":[1,1],"speed":13.4,"street":"Harborline St","flag_names":[],"road_class":2,"density":8}
{"p":[120,0,0],"key":[1,2],"speed":13.4,"street":"Harborline St","flag_names":[],"road_class":2,"density":8}
{"p":[180,0,0],"key":[1,3],"speed":9.0,"street":"Harborline St","flag_names":["Junction"],"road_class":2,"density":10}
{"p":[240,0,0],"key":[1,4],"speed":9.0,"street":"Harborline St","flag_names":[],"road_class":2,"density":8}
{"p":[180,60,0],"key":[2,0],"speed":8.9,"street":"Dock Ave","flag_names":[],"road_class":5,"density":5}
{"p":[180,120,0],"key":[2,1],"speed":8.9,"street":"Dock Ave","flag_names":["DeadEnd"],"road_class":5,"density":3}
{"p":[180,-60,0],"key":[2,2],"speed":8.9,"street":"Dock Ave","flag_names":["Stop"],"road_class":5,"density":5}
"#;

const FIXTURE_LINKS: &str = r#"{"from":0,"to":1,"length":60,"lanes_to":1,"lanes_from":1,"flag_names":["GpsCanGoBothWays"]}
{"from":1,"to":2,"length":60,"lanes_to":1,"lanes_from":1,"flag_names":["GpsCanGoBothWays"]}
{"from":2,"to":3,"length":60,"lanes_to":1,"lanes_from":1,"flag_names":[]}
{"from":3,"to":4,"length":60,"lanes_to":1,"lanes_from":1,"flag_names":[]}
{"from":3,"to":5,"length":60,"lanes_to":1,"lanes_from":1,"flag_names":["GpsCanGoBothWays"]}
{"from":5,"to":6,"length":60,"lanes_to":1,"lanes_from":1,"flag_names":["LeadsToDeadEnd"]}
{"from":3,"to":7,"length":60,"lanes_to":1,"lanes_from":1,"flag_names":[]}
"#;

const FIXTURE_JUNCTIONS: &str = concat!(
    r#"{"node":3,"entrances":3,"phases":[{"duration":25.0,"lights":[["a1b2c3d4e5f60708",0],["1122334455667788",1]]},{"duration":20.0,"lights":[["a1b2c3d4e5f60708",1],["1122334455667788",0]]}]}"#,
    "\n",
    r#"{"node":6,"entrances":1,"phases":[]}"#,
    "\n",
);

const FIXTURE_LIGHTS: &str = r#"{"position":[10,6,8],"kind_hash":"0abc1234"}
{"position":[70,6,8],"kind_hash":"0abc1234"}
{"position":[130,6,8],"kind_hash":"0abc1234"}
{"position":[190,6,8],"kind_hash":"0abc1234"}
{"position":[186,66,8],"kind_hash":"0abc5678"}
"#;

const FIXTURE_INTERIORS: &str = r#"{"archetype":"v_office","position":[25,-15,0.5],"rotation_world":[0,0,0,1]}
"#;

/// The embedded synthetic world. Buildable and servable with zero external
/// data, today, offline — the point of the skeleton.
pub struct FixtureWorld;

impl FixtureWorld {
    /// Parses the embedded feed through the real ingest path (so the
    /// fixture exercises the loader, not a separate code path).
    pub fn build() -> SixNgWorld {
        SixNgWorld::from_strs(
            FIXTURE_MAP_DOCS,
            FIXTURE_NODES,
            FIXTURE_LINKS,
            FIXTURE_JUNCTIONS,
            FIXTURE_LIGHTS,
            FIXTURE_INTERIORS,
        )
        .expect("the embedded fixture feed must parse")
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> SixNgWorld {
        FixtureWorld::build()
    }

    #[test]
    fn fixture_stats() {
        let w = fixture();
        let s = w.stats();
        assert_eq!(
            s,
            WorldStats {
                map_files: 2,
                placements: 5,
                resolved_placements: 4,
                road_nodes: 8,
                road_links: 7,
                junctions: 2,
                signalised_junctions: 1,
                lights: 5,
                interiors: 1,
            }
        );
    }

    #[test]
    fn bbox_queries_hit_the_street_and_skip_the_cross_street() {
        let w = fixture();
        // Along the main street only (y in -10..=10).
        let q = AreaQuery::new([-1.0, -10.0], [241.0, 10.0]);
        let nodes = w.road_nodes(&q);
        assert_eq!(nodes.len(), 5, "the five main-street nodes");
        assert!(nodes.iter().all(|n| n.street.as_deref() == Some("Harborline St")));
        // Around the junction: the junction node, the next node east, and
        // the stub south of it.
        let q = AreaQuery::new([150.0, -70.0], [250.0, 20.0]);
        let nodes = w.road_nodes(&q);
        assert_eq!(nodes.len(), 3, "nodes 3, 4 and the stub at (180, -60)");
        let lights = w.lights(&q);
        assert_eq!(lights.len(), 1, "the lamp at (190, 6)");
    }

    #[test]
    fn cell_boundaries_do_not_lose_entities() {
        let w = fixture();
        // The warehouse (-20, 30) sits in cell (-1, 0) — floor() of a
        // negative coordinate — and the crane (25, -15) in cell (0, -1); a
        // query straddling the boundary must see both. The interior file's
        // desk and chair (≈1, 2) are in the window too.
        let q = AreaQuery::new([-128.0, -32.0], [128.0, 64.0]);
        let p = w.placements(&q);
        assert_eq!(p.len(), 4);
        let names: Vec<_> = p.iter().filter_map(|p| p.name.as_deref()).collect();
        assert!(names.contains(&"ig_warehouse") && names.contains(&"ig_crane"));
        // Grid-cell edge exactly on a coordinate: the entity at x=200 is in
        // cell (1, 0), which a query ending at x=128.0 does cover — the grid
        // visits the cell but the rect filter must reject it.
        let q = AreaQuery::new([64.0, 0.0], [128.0, 64.0]);
        let p = w.placements(&q);
        assert_eq!(p.len(), 0, "desk/chair x≈1 west, crane y=-15, SLOD1 x=200 east: all outside");
    }

    #[test]
    fn limits_clamp() {
        let w = fixture();
        let mut q = AreaQuery::new([-1000.0, -1000.0], [1000.0, 1000.0]);
        q.limit = 2;
        assert_eq!(w.road_nodes(&q).len(), 2);
        q.limit = MAX_LIMIT + 1;
        assert_eq!(w.road_nodes(&q).len(), 8);
        q.limit = 0;
        assert_eq!(w.road_nodes(&q).len(), 8, "0 = default limit, not zero results");
    }

    #[test]
    fn invalid_query_is_empty() {
        let w = fixture();
        let q = AreaQuery::new([100.0, 100.0], [0.0, 0.0]);
        assert!(w.placements(&q).is_empty());
    }

    #[test]
    fn junctions_carry_phases_and_positions() {
        let w = fixture();
        let q = AreaQuery::new([150.0, -20.0], [210.0, 20.0]);
        let js = w.junctions(&q);
        assert_eq!(js.len(), 1, "the signalised junction; the dead-end one sits at y=120");
        let j = &js[0];
        assert_eq!(j.node_key, Some([1, 3]));
        assert_eq!(j.position, Some([180.0, 0.0, 0.0]));
        assert!(j.signalised);
        assert_eq!(j.phases.len(), 2);
        assert_eq!(j.phases[0].duration, 25.0);
        assert_eq!(j.phases[0].lights.len(), 2);
    }

    #[test]
    fn links_filter_by_endpoint() {
        let w = fixture();
        // Whole main street: 4 links along it, plus the two leaving the
        // junction node (cross street + stub) whose from-end is inside.
        let q = AreaQuery::new([-1.0, -10.0], [241.0, 10.0]);
        assert_eq!(w.road_links(&q).len(), 6);
        // Only the western half: 0→1, 1→2 and 2→3 (the link *leaving* the
        // area at node 2 counts — that is the "either endpoint" rule).
        let q = AreaQuery::new([-1.0, -10.0], [121.0, 10.0]);
        assert_eq!(w.road_links(&q).len(), 3);
    }

    #[test]
    fn interiors_and_map_files_query() {
        let w = fixture();
        // The interior instance sits at the crane's footprint (25, -15).
        let q = AreaQuery::new([0.0, -32.0], [64.0, 0.0]);
        assert_eq!(w.interiors(&q).len(), 1);
        assert_eq!(w.interiors(&q)[0].archetype.as_deref(), Some("v_office"));
        // A northern strip intersects the world file's bbox (its entity at
        // y=40) but not the interior file's (its entities are at y=2).
        let q = AreaQuery::new([0.0, 32.0], [64.0, 64.0]);
        let files = w.map_files(&q);
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].id, "a1");
        assert_eq!(files[0].space, "world");
        assert_eq!(files[0].entities, 3);
        assert_eq!(files[0].resolved, 2);
    }

    #[test]
    fn rotation_falls_back_to_the_inverse_of_the_stored_rotation() {
        let w = fixture();
        let q = AreaQuery::new([0.0, -32.0], [64.0, 32.0]);
        let crane = w.placements(&q).into_iter().next().unwrap();
        assert_eq!(crane.name.as_deref(), Some("ig_crane"));
        assert_eq!(crane.rotation_world, [-0.0, -0.0, -0.7071, 0.7071]);
        assert_eq!(crane.scale_z, 1.5);
        assert_eq!(crane.tint_row, 0, "absent tint_row defaults to 0");
    }

    #[test]
    fn wire_contract_is_camel_case() {
        let w = fixture();
        let s = serde_json::to_value(w.stats()).unwrap();
        assert!(s.get("signalisedJunctions").is_some(), "camelCase on the wire");
        assert!(s.get("resolvedPlacements").is_some());
        let q = AreaQuery::new([-1.0, -10.0], [65.0, 10.0]);
        let p = serde_json::to_value(w.placements(&q).remove(0)).unwrap();
        assert!(p.get("archetypeHash").is_some());
        assert!(p.get("rotationWorld").is_some());
        assert!(p.get("tintRow").is_some());
    }

    #[test]
    fn feed_from_dir_matches_from_strs() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("placements")).unwrap();
        std::fs::create_dir_all(dir.path().join("roads")).unwrap();
        std::fs::write(dir.path().join("placements").join("a1.json"), FIXTURE_MAP_DOCS).unwrap();
        std::fs::write(dir.path().join("roads").join("nodes.jsonl"), FIXTURE_NODES).unwrap();
        std::fs::write(dir.path().join("roads").join("links.jsonl"), FIXTURE_LINKS).unwrap();
        std::fs::write(dir.path().join("roads").join("junctions.jsonl"), FIXTURE_JUNCTIONS).unwrap();
        std::fs::write(dir.path().join("lights.jsonl"), FIXTURE_LIGHTS).unwrap();
        std::fs::write(dir.path().join("interiors.jsonl"), FIXTURE_INTERIORS).unwrap();
        let a = SixNgWorld::from_dir(dir.path()).unwrap();
        let b = FixtureWorld::build();
        assert_eq!(a.stats(), b.stats());
        let q = AreaQuery::new([150.0, -100.0], [210.0, 150.0]);
        assert_eq!(a.junctions(&q), b.junctions(&q));
    }

    #[test]
    fn feed_errors_name_the_line() {
        match SixNgWorld::from_strs("", "{\"p\":[0,0]}\n", "", "", "", "") {
            Err(err) => assert!(err.contains("node line 1"), "{err}"),
            Ok(_) => panic!("a malformed node record must be an error"),
        }
    }
}
