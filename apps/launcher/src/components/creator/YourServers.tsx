import { useState } from 'react';
import { dataSource } from '../../data/dataSource';
import { ME, useCreator } from '../../data/creator';
import { PROGRAM } from '../../data/creatorProgram';
import type { CreatorServer, CreatorStanding } from '../../types/creator';
import { ConfirmDialog } from '../ConfirmDialog';
import { ServerAvatar } from '../ServerAvatar';
import { useToast } from '../Toast';
import { ServerFormDialog } from './ServerFormDialog';

/**
 * The creator's servers, newest first — a row each, and the form that adds one.
 * A row opens its server as players see it; Edit, Hide and Delete sit at its
 * right. Hidden leaves the public list and stays here, dimmed.
 */
export function YourServers({ standing, onOpenServer }: { standing: CreatorStanding; onOpenServer: (id: string) => void }) {
  const doc = useCreator();
  const toast = useToast();
  const [editing, setEditing] = useState<CreatorServer | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CreatorServer | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const mine = doc.servers.filter((s) => s.owner.id === ME).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const full = mine.length >= PROGRAM.maxServers;
  const act = async (f: () => Promise<unknown>, said: string) => {
    setRefusal(null);
    try {
      await f();
      toast(said, 'info');
    } catch (e) {
      setRefusal(e instanceof Error ? e.message : String(e));
    }
  };
  // a new server starts from what the creator applied with
  const intent = standing.application?.intent;
  return (
    <section className="vm-cs-yours" aria-label="Your servers">
      <div className="vm-section-head">
        <h2 className="vm-section-title">Your servers</h2>
        <span className="vm-section-sub">
          {mine.length} of {PROGRAM.maxServers}
        </span>
        <button type="button" className="vm-btn vm-btn-primary vm-btn-sm" disabled={full} onClick={() => setEditing('new')}>
          New server
        </button>
      </div>
      {mine.length === 0 ? (
        <div className="vm-empty">
          <p>No server yet.</p>
          <p className="vm-empty-small">Start from the server you applied with — it takes a minute.</p>
        </div>
      ) : (
        <div className="vm-cs-rows">
          {mine.map((s) => (
            <div key={s.id} className={`vm-cs-row${s.hidden ? ' is-hidden' : ''}`} data-state={s.hidden ? 'hidden' : 'listed'}>
              <button type="button" className="vm-cs-row-main" title="Opens the server as players see it" onClick={() => onOpenServer(s.id)}>
                <ServerAvatar id={s.record.id} name={s.record.name} size={36} />
                <span className="vm-cs-row-text">
                  <b>{s.record.name}</b>
                  <span>
                    {s.record.gamemode} · {s.record.host}:{s.record.port} · cap {s.record.maxPlayers}
                  </span>
                </span>
              </button>
              <span className={`vm-microlabel${s.hidden ? '' : ' vm-microlabel-teal'}`}>{s.hidden ? 'hidden' : 'listed'}</span>
              <button type="button" className="vm-btn vm-btn-ghost vm-btn-sm" onClick={() => setEditing(s)}>
                Edit
              </button>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => void act(() => dataSource.creatorBackend.setServerHidden(s.id, !s.hidden), s.hidden ? `${s.record.name} is listed again.` : `${s.record.name} is hidden from the list.`)}
              >
                {s.hidden ? 'Show' : 'Hide'}
              </button>
              <button type="button" className="vm-btn vm-btn-ghost vm-btn-sm vm-cs-delete" onClick={() => setDeleting(s)}>
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
      {/* a dev build only: until a real backend holds what is created here, it is this device's own */}
      {import.meta.env.DEV && mine.length > 0 && <p className="vm-form-hint">A server created here shows on this device only, until the real backend holds it.</p>}
      {full && <p className="vm-form-hint">{PROGRAM.maxServers} is the most a creator runs.</p>}
      {refusal && <p className="vm-form-err">{refusal}</p>}
      {editing && (
        <ServerFormDialog
          server={editing === 'new' ? null : editing}
          prefill={intent ? { name: intent.name, category: intent.category, language: intent.language, address: intent.address ?? '' } : undefined}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.record.name}?`}
          body="Players who saved it lose it. This cannot be undone."
          confirm="Delete"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const { id } = deleting;
            const name = deleting.record.name;
            setDeleting(null);
            void act(() => dataSource.creatorBackend.deleteServer(id), `${name} is deleted.`);
          }}
        />
      )}
    </section>
  );
}
