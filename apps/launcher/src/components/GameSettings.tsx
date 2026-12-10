import { useEffect, useState } from 'react';
import { dataSource } from '../data/dataSource';
import { storyWords, useRuntime } from '../data/runtime';
import type { BuildProgress, PreWarmProgress, Preflight, SessionSummary, SessionView } from '../types/runtime';
import { Icon } from './Icon';
import { Card, Row } from './SettingRows';
import { Sparkline } from './Sparkline';

const gb = (mb: number) => (mb / 1024).toFixed(mb >= 10_240 ? 0 : 1).replace(/\.0$/, '');
const short = (hex: string) => `${hex.slice(0, 10)}…`;
const dash = (v: number | null | undefined) => (v == null ? '—' : String(v));
const mss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour12: false, hourCycle: 'h23' });
const osName = (os: Preflight['os']) => `Windows ${os.major}.${os.minor} · build ${os.build}`;
/** The build's phases in plain words (the wire says `fetching`, `building`, …). */
const BUILD_PHASE: Record<string, string> = {
  fetching: 'fetching the pinned source',
  unpacking: 'unpacking it',
  building: 'building — about three minutes on this machine',
  installing: 'installing the build',
};

/** F2's progress under the Runtime row: the phase and its clock, the log's last lines, the stop. */
function BuildProgressView({ view, onStop }: { view: BuildProgress; onStop: () => void }) {
  return (
    <div className="vm-game-progress" role="status">
      <div className="vm-join-state indeterminate">
        <span className="vm-join-line">
          <span className="vm-join-label">{BUILD_PHASE[view.phase] ?? view.phase}</span>
          <b>{mss(Date.now() - view.sinceMs)}</b>
        </span>
        <span className="vm-join-bar">
          <i style={{ width: '34%' }} />
        </span>
      </div>
      {view.logTail.length > 0 && (
        <div className="vm-game-note">
          {view.logTail.slice(-4).map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
      )}
      <button type="button" className="vm-btn vm-btn-ghost" onClick={onStop}>
        Stop
      </button>
    </div>
  );
}

/** F6's progress in the Pre-warm row: the step's own number — the shaders' "of
 *  bytes", then the pipelines' done-of-total — or a sweep until one comes. */
function PreWarmProgressView({ view, onStop }: { view: PreWarmProgress; onStop: () => void }) {
  const [done, total] = view.pipelines ?? [null, null];
  const pct = done != null && total ? Math.round((done / Math.max(1, total)) * 100) : view.pct;
  const words =
    done != null && total
      ? `${done.toLocaleString()} of ${total.toLocaleString()} pipelines`
      : view.file
        ? `file ${view.file[0]} of ${view.file[1]}${view.shaders != null ? ` · ${view.shaders.toLocaleString()} shaders` : ''}`
        : 'starting';
  return (
    <>
      <div className={`vm-join-state${pct == null ? ' indeterminate' : ''}`} role="status">
        <span className="vm-join-line">
          <span className="vm-join-label">{words}</span>
          <b>{pct != null ? `${pct}%` : mss(view.elapsedMs)}</b>
        </span>
        <span className="vm-join-bar">
          <i style={{ width: `${pct ?? 34}%` }} />
        </span>
      </div>
      {view.notable.length > 0 && (
        <div className="vm-game-note">
          {view.notable.slice(-3).map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
      )}
      <button type="button" className="vm-btn vm-btn-ghost" onClick={onStop}>
        Stop
      </button>
    </>
  );
}

function PreflightFacts({ pf }: { pf: Preflight }) {
  return (
    <>
      <div className="vm-game-facts">
        {pf.gpu.name} · {gb(pf.gpu.vramMb)} GB VRAM · {gb(pf.ramMb)} GB RAM · page file {pf.pageFileMb > 0 ? 'on' : 'off'} · {osName(pf.os)} · shader model{' '}
        {pf.capability ? pf.capability.shaderModel : '—'}
      </div>
      {pf.findings.length > 0 && (
        <div className="vm-game-findings">
          {pf.findings.map((f) => (
            <span key={f.text} className={`vm-microlabel vm-microlabel-${f.level}`}>
              <Icon name={f.level === 'block' ? 'alert' : f.level === 'warn' ? 'alert' : 'info'} size={11} />
              {f.text}
            </span>
          ))}
          <span className="vm-microlabel vm-microlabel-teal">class {pf.class}</span>
        </div>
      )}
    </>
  );
}

function RunningCard({ view, onStop }: { view: SessionView; onStop: () => void }) {
  const t = view.telemetry;
  const line = (pick: (s: SessionView['samples'][number]) => number | null) => view.samples.flatMap((s) => {
    const v = pick(s);
    return v == null ? [] : [v];
  });
  const plugin = view.plugin;
  return (
    <Card title="Running" icon="play">
      <Row label={storyWords(view)} hint={view.fake ? 'the fake plugin — the checks’ stand-in for the game' : 'the game, launched by ViceM'}>
        <span className="vm-microlabel vm-microlabel-good">
          <span className="vm-pulse-dot vm-pulse-live" />
          running
        </span>
        <span className="vm-game-elapsed">{mss(view.elapsedMs)}</span>
        <button type="button" className="vm-btn vm-btn-ghost" onClick={onStop}>
          Stop
        </button>
      </Row>
      <div className="vm-game-rows">
        <span>
          <b>{dash(t.fps)}</b> fps
        </span>
        <span>
          <b>{dash(t.frameMs)}</b> ms
        </span>
        <span>
          <b>{dash(t.cardUsedMb)}</b> / {dash(t.cardBudgetMb)} MB VRAM
        </span>
        <span>
          <b>{dash(t.sharedMb)}</b> MB shared
        </span>
        <span>
          <b>{dash(t.committedMb)}</b> MB commit
        </span>
        <span>
          <b>{dash(t.texturesDue)}</b> textures due
        </span>
        <span>
          <b>{dash(t.pipelineWaitMs)}</b> ms pipeline wait
        </span>
        <span className="vm-game-opening">opening: {t.lastFile ?? '—'}</span>
      </div>
      <div className="vm-game-sparks">
        <div>
          <Sparkline data={line((s) => s.fps)} width={160} height={32} label="fps" />
          <span>fps</span>
        </div>
        <div>
          <Sparkline data={line((s) => s.vramMb)} width={160} height={32} label="VRAM" />
          <span>VRAM MB</span>
        </div>
        <div>
          <Sparkline data={line((s) => s.committedMb)} width={160} height={32} label="commit" />
          <span>commit MB</span>
        </div>
      </div>
      <div className="vm-game-note">
        <div>
          WARN {t.warn} · ERROR {t.error} · {plugin ? (plugin.connected ? `plugin connected · ${plugin.beats} beats` : 'plugin: waiting') : 'plugin: —'}
        </div>
        {t.trouble.slice(-5).map((l) => (
          <div key={l}>{l}</div>
        ))}
        {view.notable.slice(-5).map((l) => (
          <div key={l}>{l}</div>
        ))}
      </div>
    </Card>
  );
}

/** The plugin's words for a session that ended: what it did, or why it could not. */
function pluginWords(s: SessionSummary): string {
  if (s.plugin && s.plugin.beats > 0) return `plugin: ${s.plugin.beats} beats`;
  return s.pluginOffered ? 'plugin: no beats' : 'plugin: not installed';
}

const SHOW_FIRST = 15;
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
/** A run's moment: the clock today, the date before that. */
const when = (ms: number) => {
  const d = new Date(ms);
  return sameDay(d, new Date()) ? clock(ms) : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${clock(ms)}`;
};
const mb = (v: number) => `${v.toLocaleString()} MB`;

/** A run's details, open under its row: what the log said, what the game wrote, the peaks. */
function SessionDetail({ s, home }: { s: SessionSummary; home: string }) {
  const files = s.filesWritten.length === 0 ? 'no game file written' : `${s.filesWritten.length} file${s.filesWritten.length === 1 ? '' : 's'} written`;
  const log = s.log.startsWith(home) ? s.log.slice(home.length).replace(/^[\\/]/, '') : s.log;
  return (
    <div className="vm-sess-detail">
      <div>
        WARN {s.warn} · ERROR {s.error} · {s.storyLoad ? 'story load reached' : 'no story load'} · {files} · {s.backup ? 'saves backed up' : 'no saves yet'}
      </div>
      <div>
        peaks · VRAM {mb(s.peaks.maxCardUsedMb)} · shared {mb(s.peaks.maxSharedMb)} · commit {mb(s.peaks.maxCommittedMb)}
        {s.peaks.maxPipelineWaitMs != null ? ` · pipeline wait ${s.peaks.maxPipelineWaitMs} ms` : ''}
      </div>
      {s.filesWritten.length > 0 && (
        <ul className="vm-game-written">
          {s.filesWritten.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      <div className="vm-game-note">{log}</div>
    </div>
  );
}

/** One run's line: when, how long, how it ended, the exit, the floor, the plugin. The
 *  click opens the details under it. Every word is the wire's. */
function SessionRow({ s, home, open, onToggle }: { s: SessionSummary; home: string; open: boolean; onToggle: () => void }) {
  return (
    <>
      <button type="button" className={`vm-sess-row${open ? ' open' : ''}`} aria-expanded={open} onClick={onToggle}>
        <span className="vm-sess-when">{when(s.startedMs)}</span>
        <span>{mss(s.elapsedMs)}</span>
        <span className="vm-sess-how">{s.how}</span>
        <span>exit {dash(s.exitCode)}</span>
        <span>{s.peaks.minFps != null ? `lowest ${s.peaks.minFps.toFixed(1)} fps` : 'no fps read'}</span>
        <span>{pluginWords(s)}</span>
      </button>
      {open && <SessionDetail s={s} home={home} />}
    </>
  );
}

/** The history: every run that ended, newest first — the real ones listed, the checks'
 *  stand-ins behind one line (they ran too; the list is the file's, nothing is invented). */
function SessionsCard({ sessions, home }: { sessions: SessionSummary[]; home: string }) {
  // the open row, by its start (one at a time; a run's start is its own)
  const [open, setOpen] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const [checks, setChecks] = useState(false);
  const real = sessions.filter((s) => !s.fake);
  const checkRuns = sessions.filter((s) => s.fake);
  const shown = all ? real : real.slice(0, SHOW_FIRST);
  const row = (s: SessionSummary) => (
    <SessionRow key={s.startedMs} s={s} home={home} open={open === s.startedMs} onToggle={() => setOpen(open === s.startedMs ? null : s.startedMs)} />
  );
  return (
    <Card title="Sessions" icon="clock">
      {real.length === 0 ? (
        <div className="vm-game-summary">No sessions yet — the first play shows up here.</div>
      ) : (
        <div className="vm-sess-list">{shown.map(row)}</div>
      )}
      {real.length > shown.length && (
        <button type="button" className="vm-link vm-sess-more" onClick={() => setAll(true)}>
          Show {real.length - shown.length} more
        </button>
      )}
      {checkRuns.length > 0 && (
        <>
          <button type="button" className="vm-link vm-sess-more" aria-expanded={checks} onClick={() => setChecks(!checks)}>
            {checks ? 'hide the check runs' : `also ${checkRuns.length} check run${checkRuns.length === 1 ? '' : 's'} — the checks’ stand-ins`}
          </button>
          {checks && <div className="vm-sess-list">{checkRuns.map(row)}</div>}
        </>
      )}
    </Card>
  );
}

/** Settings → Game: the compat layer as a first-class object — the folder, the
 *  runtime, the Agility SDK, the preflight, the profile, the posture, and while
 *  a session runs, its numbers. Every word here is the wire's; nothing is
 *  invented in the component. */
export function GameSettings() {
  const { status, error, act } = useRuntime();
  const [gameDir, setGameDir] = useState('');
  const [buildOpen, setBuildOpen] = useState(false);
  const [buildFrom, setBuildFrom] = useState('');
  const [agilityOpen, setAgilityOpen] = useState(false);
  const [agilityFrom, setAgilityFrom] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => setGameDir(status?.gameDir ?? ''), [status?.gameDir]);
  const run = (name: string, f: () => Promise<unknown>) => {
    setBusy(name);
    void act(f).finally(() => setBusy(null));
  };

  if (!status) {
    return (
      <Card title="Game" icon="globe">
        <div className="vm-game-note">{error ?? 'reading the runtime manager…'}</div>
      </Card>
    );
  }
  const { entry, install, agility } = status.entries[0];
  const profileId = status.profile ?? entry.profiles[0]?.id ?? '';
  const profile = entry.profiles.find((p) => p.id === profileId) ?? null;
  const pf = status.preflight;
  const block = pf?.findings.find((f) => f.level === 'block') ?? null;
  const running = status.session.phase === 'running';
  // F2 and F6: the two long jobs, their records, and whether the pre-warm was made
  // for the exe that is installed now (the shader cache is keyed per build)
  const build = status.build;
  const building = status.buildProgress;
  const prewarm = status.prewarm;
  const prewarming = status.prewarmProgress;
  const prewarmStale = !!prewarm && !!install?.buildStamp && prewarm.buildStamp !== install.buildStamp;

  return (
    <>
      <Card title="Game" icon="globe">
        <Row label="Game folder" hint="Read-only — ViceM never writes here; verified after every run.">
          <input className="vm-input vm-input-wide" aria-label="Game folder" value={gameDir} placeholder="F:\games\GTA6" onChange={(e) => setGameDir(e.target.value)} />
          <button type="button" className="vm-btn vm-btn-ghost" disabled={busy !== null || !gameDir} onClick={() => run('game-dir', () => dataSource.runtime.setGameDir(gameDir))}>
            Save
          </button>
        </Row>
        <Row label="Runtime" stack hint="Built and launched as a separate process — never linked into ViceM.">
          <div className="vm-game-state">
            <span>
              {entry.id} · {entry.pin.tag} · {entry.license}
            </span>
            <span className="vm-game-sub">
              {install ? (install.buildStamp ? `built from source ${clock(install.installedMs)} · stamp ${short(install.buildStamp)}` : 'installed from a local build') : 'not installed'}
            </span>
            {install && <span className="vm-game-sub">exe sha256 {short(install.exeSha256)}</span>}
          </div>
          <button type="button" className="vm-btn vm-btn-ghost" disabled={busy !== null || !!building} onClick={() => setBuildOpen(!buildOpen)}>
            {buildOpen ? 'Cancel' : 'Install from a build folder…'}
          </button>
          {building ? (
            <button type="button" className="vm-btn vm-btn-ghost" onClick={() => void act(() => dataSource.runtime.stopBuild())}>
              Stop
            </button>
          ) : (
            <button type="button" className="vm-btn vm-btn-ghost" disabled={busy !== null || running} onClick={() => void act(() => dataSource.runtime.buildFromSource())}>
              Build from source
            </button>
          )}
        </Row>
        {building && <BuildProgressView view={building} onStop={() => void act(() => dataSource.runtime.stopBuild())} />}
        {!building && build?.error && (
          <div className="vm-game-error" role="alert">
            <Icon name="alert" size={12} /> the last build did not finish: {build.error} · <code>{build.log}</code>
          </div>
        )}
        {!building && build && !build.error && !install?.buildStamp && (
          <div className="vm-game-sub">built {clock(build.finishedMs)} · stamp {short(build.stamp)} — install it with the build folder above</div>
        )}
        {buildOpen && (
          <Row label="Build folder" hint="The build folder, its release folder, or victory.exe — the catalog's artifact.">
            <input className="vm-input vm-input-wide" aria-label="Build folder" value={buildFrom} onChange={(e) => setBuildFrom(e.target.value)} />
            <button type="button" className="vm-btn vm-btn-primary" disabled={busy !== null || !buildFrom.trim()} onClick={() => run('install', () => dataSource.runtime.install(buildFrom.trim()))}>
              Install
            </button>
          </Row>
        )}
        <Row label="Agility SDK" stack hint="Windows 10's in-box runtime stops at shader model 6.5; the layer needs 6.6.">
          <div className="vm-game-state vm-game-state-row">
            <span>{agility ? `${agility.version} · ${agility.signer === 'unverified' ? 'unverified' : 'verified'}` : 'not installed'}</span>
            <span className="vm-game-sub">{agility ? `sha256 ${short(agility.dllSha256)} · ${agility.signer}` : `the catalog pins ${entry.agility.version}`}</span>
          </div>
          <button type="button" className="vm-btn vm-btn-ghost" onClick={() => setAgilityOpen(!agilityOpen)}>
            {agilityOpen ? 'Cancel' : 'Install from a file…'}
          </button>
          {!agilityOpen && !agility && (
            <button type="button" className="vm-btn vm-btn-ghost" disabled={busy !== null} onClick={() => run('agility', () => dataSource.runtime.installAgility(null))}>
              Download
            </button>
          )}
        </Row>
        {agilityOpen && (
          <Row label="Package" hint="The .nupkg — verified against both pinned hashes, then its signature read.">
            <input className="vm-input vm-input-wide" aria-label="Agility package" autoFocus value={agilityFrom} placeholder="D:\downloads\microsoft.direct3d.d3d12.1.614.1.nupkg" onChange={(e) => setAgilityFrom(e.target.value)} />
            <button type="button" className="vm-btn vm-btn-primary" disabled={busy !== null || !agilityFrom.trim()} onClick={() => run('agility', () => dataSource.runtime.installAgility(agilityFrom.trim()))}>
              Install
            </button>
          </Row>
        )}
        <Row label="Preflight" hint="This machine, read now; the probe runs the installed runtime — three lines, no game.">
          <button type="button" className="vm-btn vm-btn-ghost" disabled={busy !== null} onClick={() => run('preflight', () => dataSource.runtime.preflight())}>
            Run
          </button>
        </Row>
        {pf && (
          <div className={`vm-game-preflight${block ? ' blocked' : ''}`}>
            <PreflightFacts pf={pf} />
          </div>
        )}
        <Row label="Profile" stack hint="The command the layer runs with — picked for the card's memory class; change it if you know better.">
          <div className="vm-game-profiles" role="radiogroup" aria-label="Profile">
            {entry.profiles.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={p.id === profileId} className={`vm-game-profile${p.id === profileId ? ' on' : ''}`} onClick={() => run('profile', () => dataSource.runtime.setProfile(p.id))}>
                <span>{p.name}</span>
                <span className="vm-microlabel">{p.measured ? 'measured here' : 'not measured here'}</span>
              </button>
            ))}
          </div>
        </Row>
        {profile && <p className="vm-game-expects">{profile.expects}</p>}
        {install && (
          <Row label="Pre-warm" stack hint="Translates every shader and builds the pipelines earlier runs used, ahead of the first play. Minutes — a fresh build or driver starts it over; what is done is kept.">
            <div className="vm-game-state">
              <span>
                {prewarm
                  ? `pre-warmed ${clock(prewarm.atMs)} · ${mss(prewarm.elapsedMs)}${prewarm.exit == null ? ' · stopped' : ''}${prewarm.buildStamp ? ` · for build ${short(prewarm.buildStamp)}` : ''}`
                  : 'not yet'}
              </span>
              {prewarmStale && <span className="vm-microlabel vm-microlabel-amber">another build is installed — run it again</span>}
            </div>
            {prewarming ? (
              <PreWarmProgressView view={prewarming} onStop={() => void act(() => dataSource.runtime.stopPrewarm())} />
            ) : (
              <button type="button" className="vm-btn vm-btn-ghost" disabled={busy !== null || running || !!building} onClick={() => run('prewarm', () => dataSource.runtime.prewarm())}>
                {prewarm ? 'Pre-warm again' : 'Pre-warm'}
              </button>
            )}
            {prewarm && !prewarming && <span className="vm-game-sub">run it again after a session that reached new scenes — the pipeline list grows</span>}
          </Row>
        )}
        {error && (
          <div className="vm-game-error" role="alert">
            <Icon name="alert" size={12} /> {error}
          </div>
        )}
      </Card>

      <Card title="Launch checklist" icon="check">
        <ul className="vm-game-posture">
          {status.posture.lines.map((l) => (
            <li key={l.text} className={l.ok ? 'ok' : 'warn'}>
              <Icon name={l.ok ? 'check' : 'alert'} size={12} />
              <span>{l.text}</span>
            </li>
          ))}
        </ul>
      </Card>

      {running && <RunningCard view={status.session} onStop={() => run('stop', () => dataSource.runtime.stop())} />}
      <SessionsCard sessions={status.sessions} home={status.home} />

      <Card title="Mods folder" icon="download">
        <div className="vm-game-summary">
          <code>{status.mods.dir}</code>
          {status.mods.built
            ? status.mods.installed
              ? ' — vicem-sixm.dll is in place; the layer loads every DLL here before the title.'
              : ' — vicem-sixm.dll is installed here at the next launch; the layer loads every DLL here before the title.'
            : ` — no plugin built yet: the game runs without the ViceM seam until ${status.home}\\plugin\\vicem-sixm.dll exists.`}
        </div>
        <div className="vm-game-summary">
          {status.mods.foreign.length === 0 ? 'No other mods.' : (
            <span className="vm-microlabel vm-microlabel-amber">
              also loads: {status.mods.foreign.join(', ')}
            </span>
          )}
        </div>
      </Card>
    </>
  );
}
