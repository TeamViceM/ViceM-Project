import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameServer } from '../types/server';
import { RATING_TEXT, ratingTone } from '../types/server';
import { ShowcaseMedia } from './ShowcaseMedia';
import { Sparkline } from './Sparkline';
import { paletteFor } from './ServerAvatar';
import { BumpMark } from './Bumps';
import { loadSettings } from '../data/settings';
import { uiScale } from '../data/appearance';
import { isUnmeasured } from '../data/dataSource';

/**
 * One info card on screen at a time. The right-click menu and the pinned
 * "Show server info" card it spawns are manual surfaces; while any is up,
 * dwell peeks stay down (two cards stacked is pure noise) and a peek that
 * is already showing is dismissed.
 */
let manualInfo = 0;
const peekDismissers = new Set<() => void>();

/** True while a manually-opened info surface (right-click menu / pinned card) is up. */
export function peeksSuppressed(): boolean {
  return manualInfo > 0;
}

/** ServerMenu calls this for each manual surface's lifetime. */
export function setManualInfoOpen(open: boolean): void {
  manualInfo = Math.max(0, manualInfo + (open ? 1 : -1));
  if (open) peekDismissers.forEach((d) => d());
}

/** A surface with its own peek (the Servers list) registers here, so a manual
 *  surface opening closes its peek too. Returns the unregister function. */
export function addPeekDismisser(d: () => void): () => void {
  peekDismissers.add(d);
  return () => {
    peekDismissers.delete(d);
  };
}

/**
 * The Steam-style hover peek: a compact, non-interactive version of the
 * detail pane that appears after dwelling on a row (>1.2s) and follows the
 * cursor. Shows the "5 facts" — art, identity, rating, description, live
 * stats — without stealing the click (clicking the row still selects it).
 * pointer-events: none, so it can never get in the way.
 */
export function HoverCard({ server: s, x, y }: { server: GameServer; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null);
  // x/y arrive in VISUAL px (pointer coords); this card lives inside the
  // zoomed <html> under a UI scale, so its lengths are layout units — divide
  const [pos, setPos] = useState(() => {
    const k = uiScale();
    return { left: (x + 18) / k, top: (y + 16) / k };
  });

  // clamp into the viewport once measured — layout effect so the clamped
  // position lands BEFORE first paint (a passive effect flashed one frame
  // of the card at the raw x+18/y+16 position near viewport edges)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const k = uiScale();
    const vw = window.innerWidth / k;
    const vh = window.innerHeight / k;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = (x + 18) / k;
    let top = (y + 16) / k;
    if (left + w > vw - 10) left = Math.max(10, (x - w * k - 18) / k);
    if (top + h > vh - 10) top = Math.max(10, vh - h - 12);
    setPos({ left, top });
  }, [x, y]);

  const [a, b] = paletteFor(s.id);
  const facts: string[] = [];
  if (s.facts.whitelist) facts.push('whitelist');
  if (s.facts.micRequired) facts.push('mic');
  if (s.facts.modpack) facts.push(s.facts.modpack);

  return (
    <div ref={ref} className="vm-hovercard" style={pos} aria-hidden="true">
      <div className="vm-hc-banner">
        <ShowcaseMedia media={s.showcase} playing={false} drift={false} placeholder={`linear-gradient(115deg, ${a}, ${b})`} />
        {s.rating && <span className={`vm-ribbon vm-ribbon-${s.rating.label}`}>{s.rating.label}</span>}
        {s.region && <span className="vm-hc-region">{s.region}</span>}
      </div>
      <div className="vm-hc-body">
        <div>
          <div className="vm-hc-name">{s.name}</div>
          <div className="vm-hc-host">
            {s.host}:{s.port} · v{s.version}
            {s.owner && ` · by ${s.owner.handle}`}
          </div>
          {/* the row also exists for unrated-but-bumpable servers — a bump
              tier is a fact worth showing without a rating beside it */}
          {(s.rating || s.bumps) && (
            <div className="vm-hc-rating">
              {s.rating && (
                <>
                  <span className={`vm-microlabel vm-microlabel-${s.rating.label}`}>{s.rating.label}</span>
                  <span className={`vm-hc-steam vm-tone-${ratingTone(s.rating.label)}`}>
                    {RATING_TEXT[s.rating.label]} · {s.rating.recent.pctPositive}% ({s.rating.recent.count} votes)
                  </span>
                </>
              )}
              <BumpMark server={s} tier />
            </div>
          )}
        </div>
        <p className="vm-hc-desc">{s.description}</p>
        <div className="vm-hc-tags">
          {/* dedupe — owners also put facts in their tags; "whitelist whitelist" happened */}
          {[...new Set([...s.tags, ...facts])].slice(0, 5).map((t) => (
            <span key={t} className="vm-chip">
              {t}
            </span>
          ))}
        </div>
        <div className="vm-hc-stats">
          {isUnmeasured(s.id) ? (
            <span className="vm-hc-new">New — nothing measured yet</span>
          ) : (
            <>
              <span>
                <b>{s.players}</b>/{s.maxPlayers} online
              </span>
              <span>
                <b>{s.ping}</b> ms
              </span>
              <span>
                <b>{s.uptime30d.toFixed(1)}%</b> uptime
              </span>
              <span>
                <b>{(s.hoursPlayed30d / 1000).toFixed(1)}k</b> hrs
              </span>
            </>
          )}
        </div>
        <Sparkline data={s.playerHistory} width={296} height={36} />
      </div>
    </div>
  );
}

/**
 * Dwell-hover behavior for any server surface: arm a 1.2s timer on enter,
 * follow the cursor while shown, dismiss on leave/click/unmount. Spread the
 * handlers over the interactive element and render `node` beside it.
 */
export function useDwellHover() {
  const [hover, setHover] = useState<{ server: GameServer; x: number; y: number } | null>(null);
  const [armed, setArmed] = useState(false);
  const timer = useRef<number>(0);
  const pending = useRef<{ server: GameServer; x: number; y: number } | null>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const leave = useCallback(() => {
    window.clearTimeout(timer.current);
    pending.current = null;
    setHover(null);
    setArmed(false);
  }, []);

  // a manual info surface opening (right-click menu / pinned card) closes
  // this peek wherever it is showing
  useEffect(() => {
    peekDismissers.add(leave);
    return () => {
      peekDismissers.delete(leave);
    };
  }, [leave]);

  // scrolling doesn't move the cursor, so no mouseleave fires when the card
  // slides out from under it — any wheel/scroll event closes the peek at once
  useEffect(() => {
    if (!armed) return;
    window.addEventListener('wheel', leave, { passive: true });
    window.addEventListener('scroll', leave, { passive: true });
    return () => {
      window.removeEventListener('wheel', leave);
      window.removeEventListener('scroll', leave);
    };
  }, [armed, leave]);

  const enter =
    (server: GameServer) =>
    (e: { clientX: number; clientY: number }) => {
      // peeks are a setting — off means the right-click menu's
      // "Show server info" is the manual path to this same card. And when
      // a manual surface is already up, the peek yields to it.
      if (!loadSettings().hoverCards || peeksSuppressed()) return;
      pending.current = { server, x: e.clientX, y: e.clientY };
      setArmed(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        // the menu/pinned card may have opened while we were dwelling
        if (pending.current && !peeksSuppressed()) setHover({ ...pending.current });
      }, 1200);
    };

  const move =
    (server: GameServer) =>
    (e: { clientX: number; clientY: number }) => {
      // track the cursor during the dwell window too — otherwise the card
      // spawns at the entry point, away from where the cursor is now
      if (pending.current && pending.current.server.id === server.id) {
        pending.current = { server, x: e.clientX, y: e.clientY };
      }
      setHover((h) => (h && h.server.id === server.id ? { server, x: e.clientX, y: e.clientY } : h));
    };

  const node = hover ? <HoverCard server={hover.server} x={hover.x} y={hover.y} /> : null;
  return { enter, move, leave, node };
}
