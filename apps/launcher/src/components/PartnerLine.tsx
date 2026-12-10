import { useEffect, useState } from 'react';
import { connectPartner, leavePartner, usePartner } from '../data/partner';
import type { PartnerSession } from '../types/partner';
import { partnerLive } from '../types/partner';
import { Icon } from './Icon';

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** What the session is called: the code when there is one, the server otherwise. */
export const partnerName = (s: PartnerSession) => (s.code ? `code ${s.code}` : s.server);

/** The line's words for a state — one place, for the box, the dialog, the strip and the check. */
export function partnerWords(s: PartnerSession, nowMs: number = Date.now()): { line: string; sub: string | null; control: 'leave' | 'again' | null } {
  const again = s.code ? `${s.code} · ${s.server}` : s.server;
  switch (s.state) {
    case 'waiting':
      return { line: `joining ${partnerName(s)}`, sub: `Start the game — it joins by itself. Waiting… (${clock(s.expiresMs - nowMs)})`, control: 'leave' };
    case 'connecting':
      return { line: `connecting · ${partnerName(s)}`, sub: null, control: 'leave' };
    case 'inSession':
      return { line: `in session · ${s.players} ${s.players === 1 ? 'player' : 'players'} · ${clock(nowMs - (s.inSessionMs ?? s.sinceMs))}`, sub: s.code || null, control: 'leave' };
    case 'expired':
      return { line: "The game didn't start in time.", sub: again, control: 'again' };
    case 'failed':
      return { line: `Couldn't join — ${s.detail || "the game couldn't join"}.`, sub: again, control: 'again' };
    case 'stopped':
      return { line: 'The game stopped reporting.', sub: again, control: 'again' };
    case 'left':
      return { line: 'The game left the session.', sub: again, control: 'again' };
    default:
      return { line: partnerName(s), sub: null, control: null };
  }
}

/**
 * The partner session's line — live (waiting, connecting, in session) with its
 * Leave, or ended with Join again and a dismiss. One component for the connect
 * box, the Direct Connect page, the Ctrl+D dialog and Home's strip.
 */
export function PartnerLine({ session, onDismiss }: { session: PartnerSession; onDismiss?: () => void }) {
  const { act } = usePartner();
  const [now, setNow] = useState(Date.now());
  const live = partnerLive(session);
  // the waiting countdown and the session's clock tick; an ended line has neither.
  // Stamped the moment the line goes live: the mount's time can be minutes old.
  useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [live]);
  const w = partnerWords(session, now);
  return (
    <div className={`vm-partner-line${live ? ' is-live' : ''}`} data-state={session.state} role="status">
      <span className="vm-partner-line-text">
        <span className="vm-partner-line-main">{w.line}</span>
        {w.sub && <span className="vm-partner-sub">{w.sub}</span>}
      </span>
      {w.control === 'leave' && (
        <button type="button" className="vm-btn vm-btn-ghost" title="Ends it here; the game keeps running" onClick={() => void act(leavePartner)}>
          Leave
        </button>
      )}
      {w.control === 'again' && (
        <>
          <button type="button" className="vm-btn vm-btn-primary" onClick={() => void act(() => connectPartner({ code: session.code, server: session.server }))}>
            Join again
          </button>
          <button
            type="button"
            className="vm-btn vm-btn-ghost vm-partner-dismiss"
            aria-label="Dismiss"
            title="Dismiss"
            onClick={onDismiss ?? (() => void act(leavePartner))}
          >
            <Icon name="x" size={12} />
          </button>
        </>
      )}
    </div>
  );
}
