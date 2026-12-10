import { dataSource } from '../data/dataSource';
import { storyWords, useRuntime } from '../data/runtime';
import type { SessionView } from '../types/runtime';
import type { SettingsSection } from '../pages/Settings';
import { Icon } from './Icon';

const dash = (v: number | null | undefined) => (v == null ? '—' : String(v));
const mss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The running line's numbers, shared with the check's reading of the strip. */
export function liveWords(view: SessionView): string {
  const t = view.telemetry;
  return `${storyWords(view)} · ${dash(t.fps)} fps · ${dash(t.frameMs)} ms · VRAM ${dash(t.cardUsedMb)}/${dash(t.cardBudgetMb)} MB · ${mss(view.elapsedMs)}`;
}

type State = 'loading' | 'not-set-up' | 'blocked' | 'ready' | 'running';

/** Home's status strip — the game in one line, five states from one status:
 *  not set up · ready · blocked · running · after a run (ready again; the
 *  summary lives in Settings → Game). The one control never moves. */
export function GameStrip({ onOpenSettings }: { onOpenSettings: (s: SettingsSection) => void }) {
  const { status, error, act } = useRuntime();
  const entry = status?.entries[0] ?? null;
  const block = status?.preflight?.findings.find((f) => f.level === 'block') ?? null;
  const state: State = !status
    ? 'loading'
    : status.session.phase === 'running'
      ? 'running'
      : !entry?.install
        ? 'not-set-up'
        : block
          ? 'blocked'
          : 'ready';
  const profile = entry ? entry.entry.profiles.find((p) => p.id === (status?.profile ?? entry.entry.profiles[0]?.id)) ?? null : null;
  const tone = state === 'ready' ? 'teal' : state === 'running' ? 'good' : 'amber';

  let line: string;
  let sub: string | null = null;
  switch (state) {
    case 'loading':
      line = error ?? 'reading the runtime manager…';
      break;
    case 'running':
      line = liveWords(status!.session);
      break;
    case 'not-set-up':
      line = 'set up the runtime in Settings → Game';
      break;
    case 'blocked':
      line = block!.text;
      break;
    default:
      line = `${entry!.entry.id} · ${profile?.name ?? ''}`;
      sub = profile?.expects ?? null;
  }

  return (
    <section className="vm-status vm-game-strip" data-state={state} aria-label="Grand Theft Auto VI">
      <Icon name="globe" size={16} />
      <div className="vm-game-strip-text">
        <span>
          <b>Grand Theft Auto VI</b>
          {line}
        </span>
        {sub && <span className="vm-game-strip-sub">{sub}</span>}
      </div>
      <span className={`vm-microlabel vm-microlabel-${tone}`}>
        <span className={`vm-pulse-dot${state === 'running' ? ' vm-pulse-live' : ''}`} />
        {state === 'not-set-up' ? 'not set up' : state}
      </span>
      <div className="vm-game-strip-btn">
        {state === 'running' ? (
          <button type="button" className="vm-btn vm-btn-ghost" onClick={() => void act(() => dataSource.runtime.stop())}>
            Stop
          </button>
        ) : state === 'ready' ? (
          <button type="button" className="vm-btn vm-btn-primary" onClick={() => void act(() => dataSource.runtime.launch())}>
            Play
          </button>
        ) : (
          <button type="button" className="vm-btn vm-btn-ghost" disabled={state === 'loading'} onClick={() => onOpenSettings('game')}>
            Settings
          </button>
        )}
      </div>
    </section>
  );
}
