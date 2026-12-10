import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { clampToViewport, viewport } from '../data/geometry';
import { uiScale } from '../data/appearance';

/** The tip appears once the pointer has RESTED this long on the child — a
 *  sweep across the pile on the way to the count shows nothing. */
export const TIP_REST_MS = 120;

/**
 * A name tag that follows the pointer while it rests on the child — the
 * pile's faces are 20px circles, a face alone is nobody. Portaled to <body>
 * (the pile sits inside the strip card's <button> and inside a scroller),
 * placed in layout px like every anchored surface (clientX/Y are visual px
 * under legacy zoom), clamped into the viewport, never taking the pointer.
 * Pointer-only by nature: the list the trigger opens is the keyboard path.
 */
export function CursorTip({ label, playerId, className = '', style, children }: { label: string; playerId?: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const tip = useRef<HTMLDivElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    const el = tip.current;
    if (!at || !el) return;
    const k = uiScale();
    const { width: vw, height: vh } = viewport();
    const [left, top] = clampToViewport(at.x / k + 12, at.y / k + 14, el.offsetWidth, el.offsetHeight, vw, vh, 8);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [at, label]);
  const rest = (x: number, y: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAt({ x, y }), TIP_REST_MS);
  };
  return (
    <span
      className={className}
      style={style}
      data-tip={label || undefined}
      data-player={playerId}
      onMouseEnter={(e) => rest(e.clientX, e.clientY)}
      onMouseMove={(e) => (at ? setAt({ x: e.clientX, y: e.clientY }) : rest(e.clientX, e.clientY))}
      onMouseLeave={() => {
        window.clearTimeout(timer.current);
        setAt(null);
      }}
    >
      {children}
      {at &&
        createPortal(
          <div ref={tip} className="vm-cursor-tip" role="tooltip" style={{ left: -9999, top: -9999 }}>
            {label}
          </div>,
          document.body,
        )}
    </span>
  );
}
