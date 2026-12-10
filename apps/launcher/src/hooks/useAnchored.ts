import { useLayoutEffect, useState, type RefObject } from 'react';
import { clampToViewport, layoutBox, viewport } from '../data/geometry';

/** Position a fixed card under an anchor (above it when there is no room
 *  below), clamped into the viewport. Measured in a layout effect so the
 *  position lands before first paint; until then the card sits off-screen.
 *  `remeasure` is a counter: bump it to lay the card out again (the anchor
 *  moved under it without the card closing). */
export function useAnchored(anchor: RefObject<HTMLElement>, card: RefObject<HTMLElement>, open: boolean, gap = 6, remeasure = 0) {
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  useLayoutEffect(() => {
    const a = anchor.current;
    const c = card.current;
    if (!open || !a || !c) return;
    const box = layoutBox(a);
    const w = c.offsetWidth;
    const h = c.offsetHeight;
    const { width: vw, height: vh } = viewport();
    let left = box.left;
    let top = box.top + box.height + gap;
    if (top + h > vh - 10) top = box.top - h - gap;
    [left, top] = clampToViewport(left, top, w, h, vw, vh);
    setPos({ left, top });
  }, [open, anchor, card, gap, remeasure]);
  return pos;
}
