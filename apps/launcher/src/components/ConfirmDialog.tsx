import { useEffect, useRef } from 'react';

/**
 * A question with two answers, in the wizard's frame. The scrim, Esc and Cancel
 * end it; the confirm takes the focus, and focus goes back to what had it.
 */
export function ConfirmDialog({ title, body, confirm, onConfirm, onCancel }: { title: string; body: string; confirm: string; onConfirm: () => void; onCancel: () => void }) {
  const yes = useRef<HTMLButtonElement>(null);
  // the latest callbacks, so an effect that runs once never holds old ones
  const close = useRef(onCancel);
  close.current = onCancel;
  // what had focus, taken at the FIRST RENDER — by the time the effect runs the
  // confirm has it already
  const opener = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  useEffect(() => {
    yes.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener.current?.focus();
    };
  }, []);
  return (
    <div
      className="vm-modal"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) close.current();
      }}
    >
      <div className="vm-modal-card vm-confirm" role="alertdialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        <p>{body}</p>
        <div className="vm-modal-actions">
          <button type="button" className="vm-btn vm-btn-ghost" onClick={() => close.current()}>
            Cancel
          </button>
          <button ref={yes} type="button" className="vm-btn vm-btn-danger" onClick={onConfirm}>
            {confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
