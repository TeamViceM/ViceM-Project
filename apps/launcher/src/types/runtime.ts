// The runtime manager's records — mirrored field for field from vicem-runtime
// (camelCase over the wire). Every field the Rust side `Option`s is `T | null`
// (serde's null), never undefined. The catalog, the install, the Agility SDK,
// the preflight, the posture, the running session's telemetry, the summary.

export interface CatalogPin {
  tag: string;
  commit: string;
  tarballSha256: string | null;
}

export interface AgilityPin {
  version: string;
  url: string;
  nupkgSha256: string;
  dllSha256: string;
  signer: string;
  inside: string;
  installTo: string;
}

/** A hardware-class profile: the validated command's `--set` values and words. */
export interface RuntimeProfile {
  id: string;
  name: string;
  class: string;
  series: string;
  fpsCap: number;
  dlss: 'off' | 'if-rtx';
  frameGen: boolean;
  /** true only for a profile measured on a machine ViceM has recorded. */
  measured: boolean;
  env: Record<string, string>;
  expects: string;
}

export interface CatalogEntry {
  id: string;
  repo: string;
  pin: CatalogPin;
  license: string;
  toolchain: string;
  build: string[];
  artifact: string;
  agility: AgilityPin;
  profiles: RuntimeProfile[];
  notes: string;
}

export interface Install {
  from: string;
  exeSha256: string;
  installedMs: number;
  /** Set when ViceM built this exe itself: the stamp of the source (a pre-warm is keyed on it); null for a local folder. */
  buildStamp: string | null;
}

/** The last build from source: what it built, how it went, where its log is. */
export interface BuildRecord {
  stamp: string;
  startedMs: number;
  finishedMs: number;
  /** The build command's exit code; null when it never got that far or was stopped (then `error` says why). */
  exit: number | null;
  error: string | null;
  log: string;
}

/** The build while it runs: the phase in words and the log's last lines. */
export interface BuildProgress {
  phase: 'fetching' | 'unpacking' | 'building' | 'installing' | string;
  sinceMs: number;
  logTail: string[];
}

/** The last pre-warm: when, for which build stamp (the cache is keyed per build). */
export interface PreWarmRecord {
  atMs: number;
  buildStamp: string;
  elapsedMs: number;
  /** null when it was stopped. */
  exit: number | null;
  log: string;
}

/** The pre-warm while it runs, from its log. */
export interface PreWarmProgress {
  sinceMs: number;
  elapsedMs: number;
  shaders: number | null;
  /** file i of n */
  file: [number, number] | null;
  /** of bytes — the one number for the bar */
  pct: number | null;
  /** done of total in the pipeline library */
  pipelines: [number, number] | null;
  notable: string[];
}

export interface AgilityRecord {
  version: string;
  nupkgSha256: string;
  dllSha256: string;
  /** The Authenticode subject, or `unverified`. */
  signer: string;
  verifiedMs: number;
  source: string;
}

export interface EntryView {
  entry: CatalogEntry;
  install: Install | null;
  agility: AgilityRecord | null;
}

export type Vendor = 'nvidia' | 'amd' | 'intel' | 'other';

export interface Gpu {
  name: string;
  vendor: Vendor;
  vramMb: number;
  dlss: boolean;
}

export interface OsInfo {
  major: number;
  minor: number;
  build: number;
}

/** What `victory.exe shader-model` said. */
export interface Capability {
  card: string;
  runtimePath: string;
  shaderModel: string;
  major: number;
  minor: number;
}

export type FindingLevel = 'info' | 'warn' | 'block';

export interface Finding {
  level: FindingLevel;
  text: string;
}

export interface Preflight {
  gpu: Gpu;
  ramMb: number;
  pageFileMb: number;
  os: OsInfo;
  agilityRequired: boolean;
  capability: Capability | null;
  class: string;
  findings: Finding[];
  atMs: number;
}

export interface PostureLine {
  ok: boolean;
  text: string;
}

export interface Posture {
  lines: PostureLine[];
}

export interface ModsView {
  dir: string;
  /** Our plugin is built — <home>\plugin\vicem-sixm.dll exists (the launch installs it). */
  built: boolean;
  /** Our plugin is in the mods folder (the last launch put it there). */
  installed: boolean;
  foreign: string[];
}

/** The latest reading of everything the layer's log says about the run —
 *  unknown is unknown, never invented. */
export interface Telemetry {
  fps: number | null;
  frameMs: number | null;
  preparingMs: number | null;
  gpuMs: number | null;
  draws: number | null;
  committedMb: number | null;
  cardUsedMb: number | null;
  cardBudgetMb: number | null;
  sharedMb: number | null;
  privateMb: number | null;
  residentMb: number | null;
  pcFreeMb: number | null;
  textureSlots: number | null;
  texturesDue: number | null;
  texturesWaiting: number | null;
  pipelineWaitMs: number | null;
  filesOpened: number;
  lastFile: string | null;
  /** The story load started — the log never says the world was reached. */
  storyLoad: boolean;
  warn: number;
  error: number;
  trouble: string[];
  mods: string[];
  exitCode: number | null;
}

export interface Peaks {
  maxFps: number;
  minFps: number | null;
  maxFrameMs: number | null;
  maxCardUsedMb: number;
  maxSharedMb: number;
  maxCommittedMb: number;
  maxPrivateMb: number;
  maxTextureSlots: number;
  maxTextureDue: number;
  maxPipelineWaitMs: number | null;
  pipelineWaits: number;
}

export interface Sample {
  atMs: number;
  fps: number | null;
  vramMb: number | null;
  committedMb: number | null;
}

export interface PluginView {
  connected: boolean;
  beats: number;
  titleImage: string | null;
}

export interface SessionView {
  phase: 'idle' | 'running';
  sinceMs: number | null;
  elapsedMs: number;
  /** The fake plugin (the checks' stand-in) rather than the game. */
  fake: boolean;
  telemetry: Telemetry;
  peaks: Peaks;
  notable: string[];
  samples: Sample[];
  plugin: PluginView | null;
}

export interface SessionSummary {
  startedMs: number;
  endedMs: number;
  elapsedMs: number;
  how: string;
  exitCode: number | null;
  warn: number;
  error: number;
  storyLoad: boolean;
  filesOpened: number;
  peaks: Peaks;
  filesWritten: string[];
  backup: string | null;
  fake: boolean;
  plugin: PluginView | null;
  /** The launch put our plugin in the mods folder (the game was offered the seam). */
  pluginOffered: boolean;
  log: string;
}

export interface RuntimeStatus {
  home: string;
  pipe: string;
  gameDir: string | null;
  entries: EntryView[];
  preflight: Preflight | null;
  profile: string | null;
  posture: Posture;
  mods: ModsView;
  session: SessionView;
  /** Every run that ended, newest first — the checks' stand-ins included (`fake`). */
  sessions: SessionSummary[];
  build: BuildRecord | null;
  buildProgress: BuildProgress | null;
  prewarm: PreWarmRecord | null;
  prewarmProgress: PreWarmProgress | null;
}
