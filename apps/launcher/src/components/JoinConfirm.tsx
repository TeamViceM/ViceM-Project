import { useEffect, useRef } from 'react';
import type { GameServer } from '../types/server';
import { ServerAvatar } from './ServerAvatar';
import { isUnmeasured } from '../data/dataSource';

/**
 * Join confirmation for the jump-back-in chips. A chip is a resume
 * affordance sitting in a busy strip — a mis-click shouldn't fling you
 * into a server, so it asks first: yes joins, no closes, nothing changes.
 * Reuses the wizard's modal frame (backdrop, sunset seam, actions row).
 */
export function JoinConfirm({
  server,
  onConfirm,
  onCancel,
}: {
  server: GameServer;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirmRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div
      className="vm-modal"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="vm-modal-card vm-joinconfirm" role="dialog" aria-modal="true" aria-label={`Join ${server.name}`}>
        <h2>Join {server.name}?</h2>
        <div className="vm-joinconfirm-server">
          <ServerAvatar id={server.id} name={server.name} size={42} />
          <div className="vm-joinconfirm-id">
            <b>{server.name}</b>
            <span>
              {server.host} · {server.players}/{server.maxPlayers} online{isUnmeasured(server.id) ? '' : ` · ${server.ping} ms`}
            </span>
          </div>
        </div>
        <p>Picking up your last session on this server — the connect flow rehearses the full join chain (mock).</p>
        <div className="vm-modal-actions">
          <button type="button" className="vm-btn vm-btn-ghost" onClick={onCancel}>
            Not now
          </button>
          <button ref={confirmRef} type="button" className="vm-btn vm-btn-primary" onClick={onConfirm}>
            Join server
          </button>
        </div>
      </div>
    </div>
  );
}
