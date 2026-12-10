import { useEffect, type RefObject } from 'react';
import { tween } from '../data/smooth';

/**
 * The detail card's entrance — a 10px nudge back to rest while it fades up —
 * tweened on the MAIN thread, never a CSS animation. A CSS animation
 * composites the card for its whole 430ms, and the compositor draws the
 * card's content at the sliding fractional x while an `overflow: hidden`
 * inside it is an integer scissor: the showcase banner's left and right
 * edges flashed lines for the length of every card's entrance at 125% (the
 * same hand-back class as the hover zoom, see useHoverZoom). Written per
 * frame, the card paints its own ride, picture and clip together. At the end
 * both properties are '' — the resting card carries no transform at all.
 * Reduced motion: the tween jumps to rest.
 *
 * `key` re-runs the entrance when the card remounts for another server (the
 * ref object survives the remount; the effect must not).
 */
export function useSlideIn(ref: RefObject<HTMLElement>, key: string, ms = 430) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return tween(ms, (p) => {
      el.style.transform = p >= 1 ? '' : `translateX(${(10 * (1 - p)).toFixed(2)}px)`;
      el.style.opacity = p >= 1 ? '' : String(0.4 + 0.6 * p);
      // the ride displaced everything inside: what measures the card's
      // geometry (useHoverZoom's device snap) re-reads once it rests — the
      // event that a CSS animation sends by itself
      if (p >= 1) el.dispatchEvent(new CustomEvent('vicem:settled', { bubbles: true }));
    });
  }, [ref, key, ms]);
}
