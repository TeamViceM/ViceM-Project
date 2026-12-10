import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type ToastKind = 'info' | 'pending' | 'error' | 'achievement';
/** `tile` — an achievement's tile beside the message (the 'achievement'
 *  kind); `label` — the kind's small heading, when it is not an achievement
 *  (a level-up's). */
type PushToast = (msg: string, kind?: ToastKind, tile?: ReactNode, label?: string) => void;

const ToastCtx = createContext<PushToast>(() => undefined);

export const useToast = (): PushToast => useContext(ToastCtx);

let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: ToastKind; tile?: ReactNode; label?: string }[]>([]);

  const push = useCallback<PushToast>((msg, kind = 'info', tile, label) => {
    const id = ++seq;
    // capped so a runaway flow can't stack a wall of toasts
    setToasts((t) => [...t, { id, msg, kind, tile, label }].slice(-4));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="vm-toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`vm-toast vm-toast-${t.kind}`}>
            {t.tile && <span className="vm-toast-tile">{t.tile}</span>}
            {t.kind === 'achievement' ? (
              <span className="vm-toast-body">
                <span className="vm-toast-label">{t.label ?? 'Achievement unlocked'}</span>
                {t.msg}
              </span>
            ) : (
              t.msg
            )}
            <button type="button" className="vm-toast-x" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
