import { useEffect, useRef, useState } from 'react';
import { dataSource } from '../../data/dataSource';
import { useCreator } from '../../data/creator';
import { GAMEMODES, PROGRAM, blankDraft, checkDraft } from '../../data/creatorProgram';
import type { CreatorApplication, FirstServer } from '../../types/creator';
import type { Gamemode } from '../../types/server';
import type { PlayerRef } from '../../types/player';
import { PlayerHandle } from '../PlayerCard';
import { useToast } from '../Toast';
import { CATEGORY_LABEL } from './ApplicationForm';
import { Field } from './Field';

/**
 * Staff's band on the Create page: the review queue (a row per waiting
 * application — the applicant as a real player handle, what they intend to run,
 * their pitch, how the three stood — Approve or Decline), what was decided
 * underneath, and the launch tool.
 */
export function StaffPanel() {
  const doc = useCreator();
  const toast = useToast();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [refusal, setRefusal] = useState<string | null>(null);
  const [granting, setGranting] = useState(false);
  const all = [...doc.applications].reverse();
  const waiting = all.filter((a) => a.state === 'inReview');
  const decided = all.filter((a) => a.state === 'approved' || a.state === 'declined');
  const decide = async (a: CreatorApplication, decision: 'approved' | 'declined') => {
    setRefusal(null);
    try {
      await dataSource.creatorBackend.review(a.id, decision, notes[a.id] ?? '');
      toast(decision === 'approved' ? `${a.intent.name} has its creator.` : 'Declined, with your note.', 'info');
    } catch (e) {
      setRefusal(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="vm-cs-staff" aria-label="Staff">
      <div className="vm-section-head">
        <h2 className="vm-section-title">Review</h2>
        <span className="vm-section-sub">{waiting.length} waiting</span>
        <button type="button" className="vm-btn vm-btn-primary vm-btn-sm" onClick={() => setGranting(true)}>
          New creator
        </button>
      </div>
      {waiting.length === 0 ? (
        <div className="vm-empty">
          <p>Nothing waiting.</p>
        </div>
      ) : (
        waiting.map((a) => (
          <div key={a.id} className="vm-cs-review" data-state={a.state}>
            <div className="vm-cs-review-head">
              <PlayerHandle player={a.playerId} source="creator.review" avatar={28} />
              <span className="vm-cs-review-intent">
                {CATEGORY_LABEL[a.intent.category]} · {a.intent.language.toUpperCase()}
                {a.intent.address ? ` · ${a.intent.address}` : ''}
              </span>
              <span className="vm-cs-review-when">{new Date(a.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
            </div>
            <p className="vm-cs-review-pitch">
              <b>{a.intent.name}.</b> {a.pitch}
            </p>
            <p className="vm-cs-review-stood">
              When they applied: {Math.floor(a.stood.hours)} h · {a.stood.accountDays} days · {a.stood.clean ? 'clean' : 'banned'}
            </p>
            <div className="vm-cs-review-actions">
              <input
                className="vm-input vm-cs-note"
                placeholder="A word for the applicant — required to decline"
                aria-label="A note for the applicant"
                value={notes[a.id] ?? ''}
                onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))}
              />
              <button type="button" className="vm-btn vm-btn-primary vm-btn-sm" onClick={() => void decide(a, 'approved')}>
                Approve
              </button>
              <button type="button" className="vm-btn vm-btn-ghost vm-btn-sm" onClick={() => void decide(a, 'declined')}>
                Decline
              </button>
            </div>
          </div>
        ))
      )}
      {refusal && <p className="vm-form-err">{refusal}</p>}
      {decided.length > 0 && (
        <>
          <h3 className="vm-detail-label vm-cs-decided-title">Decided</h3>
          <ul className="vm-cs-decided">
            {decided.map((a) => (
              <li key={a.id}>
                <PlayerHandle player={a.playerId} source="creator.decided" avatar={20} />
                <span className={`vm-microlabel ${a.state === 'approved' ? 'vm-microlabel-teal' : 'vm-microlabel-amber'}`}>{a.state}</span>
                <span className="vm-cs-decided-note">{a.note ?? 'No note.'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {granting && <GrantDialog onClose={() => setGranting(false)} />}
    </section>
  );
}

/** The launch tool: who, and the four essentials of their first server. */
function GrantDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [who, setWho] = useState('');
  const [found, setFound] = useState<PlayerRef[]>([]);
  const [first, setFirst] = useState<FirstServer>({ name: '', category: 'freeroam', address: '', maxPlayers: 32 });
  const [tried, setTried] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const whoField = useRef<HTMLInputElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    whoField.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // the roster comes up as the handle is typed
  useEffect(() => {
    let live = true;
    if (!who.trim()) {
      setFound([]);
      return;
    }
    void dataSource.creatorBackend.searchPlayers(who).then((r) => {
      if (live) setFound(r);
    });
    return () => {
      live = false;
    };
  }, [who]);
  const problem: string = !who.trim() ? 'Who is this creator? Type a handle.' : (checkDraft(blankDraft(first)) ?? '');
  const under = (re: RegExp) => (tried && re.test(problem) ? problem : null);
  const save = async () => {
    setTried(true);
    if (problem) return;
    setRefusal(null);
    try {
      const r = await dataSource.creatorBackend.grantCreator(who, first);
      toast(`${r.creator.handle} is a creator — ${r.server.record.name} is listed.`, 'info');
      close.current();
    } catch (e) {
      setRefusal(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div
      className="vm-modal"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) close.current();
      }}
    >
      <form
        className="vm-modal-card vm-cs-dialog vm-cs-grant"
        role="dialog"
        aria-modal="true"
        aria-label="New creator"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2>New creator</h2>
        <div className="vm-form">
          <div>
            <Field label="Who" hint="A player's handle — the roster comes up as you type." problem={under(/Who is this/)}>
              <input ref={whoField} className="vm-input" placeholder="vacay_mike" value={who} onChange={(e) => setWho(e.target.value)} />
            </Field>
            {found.length > 0 && (
              <div className="vm-cs-suggest">
                {found.map((p) => (
                  <button key={p.id} type="button" className="vm-cs-suggest-item" onClick={() => setWho(p.handle)}>
                    {p.handle}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Field label="Name" problem={under(/name/)}>
            <input className="vm-input" value={first.name} maxLength={PROGRAM.nameMax} onChange={(e) => setFirst((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <div className="vm-form-row">
            <Field label="Kind of server">
              <select className="vm-select" value={first.category} onChange={(e) => setFirst((f) => ({ ...f, category: e.target.value as Gamemode }))}>
                {GAMEMODES.map((g) => (
                  <option key={g} value={g}>
                    {CATEGORY_LABEL[g]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Player cap" problem={under(/player cap/i)}>
              <input
                className="vm-input"
                type="number"
                min={PROGRAM.playersMin}
                max={PROGRAM.playersMax}
                value={first.maxPlayers}
                onChange={(e) => setFirst((f) => ({ ...f, maxPlayers: Number(e.target.value) }))}
              />
            </Field>
          </div>
          <Field label="Server address" hint="The port is 30120 when you leave it out." problem={under(/address/)}>
            <input className="vm-input" placeholder="play.example.com" value={first.address} onChange={(e) => setFirst((f) => ({ ...f, address: e.target.value }))} />
          </Field>
          <p className="vm-form-hint">They fill in the rest — the description, the tags, the rules — from their own dashboard.</p>
          {refusal && <p className="vm-form-err">{refusal}</p>}
          <div className="vm-modal-actions">
            <button type="button" className="vm-btn vm-btn-ghost" onClick={() => close.current()}>
              Cancel
            </button>
            <button type="submit" className="vm-btn vm-btn-primary">
              Create creator
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
