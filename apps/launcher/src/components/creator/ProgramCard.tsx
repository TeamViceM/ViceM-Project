import { useState } from 'react';
import { dataSource } from '../../data/dataSource';
import type { CreatorStanding } from '../../types/creator';
import { Icon } from '../Icon';
import { useToast } from '../Toast';
import { ApplicationForm } from './ApplicationForm';

/**
 * Where a player stands, as one card: what it takes (a tick on each line, or
 * what is missing), the way in once they qualify, the application while staff
 * have it, and the staff's words after a decline. What is true decides what is
 * shown — never a setting.
 */
export function ProgramCard({ standing }: { standing: CreatorStanding }) {
  const [applying, setApplying] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const toast = useToast();
  const a = standing.application;
  const shown = standing.isCreator ? 'creator' : a?.state === 'inReview' ? 'inReview' : a?.state === 'declined' ? 'declined' : standing.canApply ? 'eligible' : 'not-yet';
  const withdraw = async () => {
    setRefusal(null);
    try {
      await dataSource.creatorBackend.withdraw();
      toast('Application withdrawn.', 'info');
    } catch (e) {
      setRefusal(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="vm-cp-card" data-state={shown} aria-label="The creator program">
      <h2 className="vm-cp-title">Become a server creator</h2>
      <p className="vm-cp-sub">Run your own server on ViceM. Three things open the application:</p>
      {standing.conditions.map((c) => (
        <div key={c.key} className={`vm-cp-cond${c.met ? ' met' : ''}`}>
          <span className="vm-cp-mark">{c.met ? <Icon name="check" size={12} /> : <Icon name="x" size={12} />}</span>
          <span className="vm-cp-text">{c.text}</span>
          <span className="vm-cp-now">{c.now}</span>
        </div>
      ))}
      {shown === 'inReview' && a && (
        <div className="vm-cp-review">
          <p>
            <b>We have your application.</b> Staff read every one; the answer lands here.
          </p>
          <p className="vm-cp-quote">“{a.pitch}”</p>
          <p className="vm-cp-when">Sent {new Date(a.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</p>
          <div className="vm-cp-actions">
            <button type="button" className="vm-btn vm-btn-ghost" onClick={() => void withdraw()}>
              Withdraw
            </button>
          </div>
        </div>
      )}
      {shown === 'declined' && a && (
        <div className="vm-cp-declined">
          <p>
            <b>Not this time.</b> {a.note ?? 'Staff left no note.'}
          </p>
          {!standing.canApply && <p>Meet the three above and you can apply again.</p>}
        </div>
      )}
      {applying ? (
        <ApplicationForm onSent={() => setApplying(false)} onCancel={() => setApplying(false)} />
      ) : shown === 'eligible' || (shown === 'declined' && standing.canApply) ? (
        <div className="vm-cp-actions">
          <button type="button" className="vm-btn vm-btn-primary" onClick={() => setApplying(true)}>
            {shown === 'declined' ? 'Apply again' : 'Apply to become a creator'}
          </button>
        </div>
      ) : shown === 'not-yet' ? (
        <p className="vm-cp-wait">Every hour you play counts. The way in opens when the three are ticked.</p>
      ) : null}
      {refusal && (
        <p className="vm-form-err">
          <Icon name="x" size={11} /> {refusal}
        </p>
      )}
    </section>
  );
}
