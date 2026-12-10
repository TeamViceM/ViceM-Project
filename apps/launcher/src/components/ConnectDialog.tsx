import { useEffect, useRef } from 'react';
import { ConnectBox } from './ConnectBox';
import { Icon } from './Icon';

/**
 * The connect dialog — Ctrl+D from anywhere (App.tsx). The SAME box as the Direct
 * Connect page, over the wizard's modal frame. The scrim, Esc and the close button
 * end it, and focus goes back to what had it.
 */
export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  // the latest `onClose`, so an effect that runs once never holds an old one
  const close = useRef(onClose);
  close.current = onClose;
  // what had focus, taken at the FIRST RENDER — by the time the effect runs, the box's
  // autoFocus has already moved focus into the dialog
  const opener = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  useEffect(() => {
    // The box's input first. A live session's line has none — then the dialog ITSELF
    // takes the focus, on no control: an Enter meant for the box must arm nothing.
    // (The card's first button is the close mark, and the line's is Leave.)
    const box = card.current?.querySelector<HTMLElement>('input') ?? null;
    (box ?? card.current)?.focus();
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
      <div ref={card} className="vm-modal-card vm-connect-dialog" role="dialog" aria-modal="true" aria-label="Connect" tabIndex={-1}>
        <button type="button" className="vm-connect-close" aria-label="Close" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
        <h2>Connect</h2>
        {/* the dialog is the small one: the page's long placeholder does not fit its box */}
        <ConnectBox autoFocus placeholder="A code or a server address" />
      </div>
    </div>
  );
}
