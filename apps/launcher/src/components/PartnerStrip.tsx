import { useEffect, useState } from 'react';
import { leavePartner, usePartner } from '../data/partner';
import { partnerLive } from '../types/partner';
import { Icon } from './Icon';
import { partnerWords } from './PartnerLine';

/** Home's second "now": a partner session in the game strip's grammar. Live states only — an ended one is the box's business. */
export function PartnerStrip() {
  const { session, act } = usePartner();
  const [now, setNow] = useState(Date.now());
  const live = partnerLive(session);
  // the countdown and the session's clock. Stamped the moment the strip goes
  // live: this component sits on Home from the page load, so the mount's `now`
  // can be minutes old, and a ten-minute life opened at "10:01".
  useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [live]);
  if (!session || !live) return null;
  const w = partnerWords(session, now);
  return (
    <section className="vm-status vm-partner-strip" data-state={session.state} aria-label="Partner session">
      <Icon name="bolt" size={16} />
      <div className="vm-game-strip-text">
        <span>
          <b>Partner session</b>
          {w.line}
        </span>
        {w.sub && <span className="vm-game-strip-sub">{w.sub}</span>}
      </div>
      <span className="vm-microlabel vm-microlabel-good">
        <span className="vm-pulse-dot vm-pulse-live" />
        live
      </span>
      <div className="vm-game-strip-btn">
        <button type="button" className="vm-btn vm-btn-ghost" title="Ends it here; the game keeps running" onClick={() => void act(leavePartner)}>
          Leave
        </button>
      </div>
    </section>
  );
}
