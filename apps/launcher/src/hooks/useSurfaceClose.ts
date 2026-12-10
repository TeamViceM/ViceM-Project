import { useEffect, useState, type RefObject } from 'react';
import { setManualInfoOpen } from '../components/HoverCard';

/** A scroll this soon after opening is the focus's own scroll-into-view —
 *  it re-anchors the surface rather than closing it. */
export const OPEN_SCROLL_GRACE_MS = 150;

/** True while an Esc's refocus of the anchor is in flight. The focus event
 *  it fires reaches the anchor's onFocus — which opens the surface — so a
 *  surface's show() must ignore it, or Esc closes and reopens in one tick
 *  (and, inside who's going, bounces focus between list and card). */
let refocusing = false;
export function isRefocus(): boolean {
  return refocusing;
}

/**
 * The world closes an open info surface (the player card, who's going):
 * pointerdown elsewhere, Escape — which also refocuses the anchor — any
 * wheel, any scroll but the one the opening focus makes. While open the
 * surface is THE manual info surface: a showing dwell peek is dismissed and
 * new ones stay down (HoverCard.tsx's counter). Returns a counter that bumps
 * while the surface re-anchors — feed it to useAnchored.
 */
export function useSurfaceClose(open: boolean, anchor: RefObject<HTMLElement>, panel: RefObject<HTMLElement>, hide: () => void): number {
  const [remeasure, setRemeasure] = useState(0);
  useEffect(() => {
    if (!open) return;
    setManualInfoOpen(true);
    const openedAt = performance.now();
    const down = (e: Event) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !anchor.current?.contains(t)) hide();
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      hide();
      refocusing = true;
      try {
        anchor.current?.focus({ preventScroll: true });
      } finally {
        refocusing = false;
      }
    };
    // focus() scrolls its element into view, and that scroll lands a frame
    // later — closing the surface the focus just opened (a Tab to a review
    // near the pane's edge flashed its card). A scroll this soon is that
    // one: re-anchor instead of closing; anything later is the user's.
    const scroll = () => {
      if (performance.now() - openedAt < OPEN_SCROLL_GRACE_MS) setRemeasure((n) => n + 1);
      else hide();
    };
    const wheel = () => hide();
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('wheel', wheel, { passive: true });
    return () => {
      setManualInfoOpen(false);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('wheel', wheel);
    };
  }, [open, anchor, panel, hide]);
  return remeasure;
}
