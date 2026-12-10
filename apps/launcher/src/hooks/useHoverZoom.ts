import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { tween } from '../data/smooth';
import { deviceRect, deviceScale } from '../data/appearance';

/**
 * The hover zoom for a clipped picture (the gallery banner) — two rules:
 *
 * 1. The zoom is tweened on the MAIN thread: an inline transform written per
 *    frame, no CSS transition. A transitioned transform is animated by the
 *    compositor, which promotes the picture for the ride and demotes it when
 *    the leave animation ends — and the compositor and the painter place a
 *    fractional box differently, so the picture snapped a pixel sideways at
 *    the end of every hover (at 125 % the banner sits on .05 / .31 px).
 *
 * 2. The BANNER's box is snapped to the DEVICE grid (inline width/height and
 *    margins in whole device px, kept across resizes and picture swaps); the
 *    picture (inset: 0) fills it exactly. The painter pixel-snaps an
 *    untransformed layout box but draws a transformed one at its exact
 *    fractional position — even at scale(1.0001) — so with a fractional box
 *    the last frame of the ride and the first frame of rest disagreed by the
 *    fraction (a line as the transform came off); and a fractional clip left
 *    an anti-aliased edge row that showed the palette bed at rest or the
 *    picture's own top edge as a hairline. On whole device px the clip, the
 *    bed and the picture all land on the same grid in every state.
 *
 * At rest the transform is '' — the idle picture carries no transform at all.
 */
export function useHoverZoom(hoverEl: RefObject<HTMLElement>, to = 1.015, ms = 320) {
  // rule 2: the box, snapped and re-snapped (the banner keys its <img> on the
  // selected picture, so the element can be new between hovers). Shared with
  // the ride, which re-snaps right before it starts — the one moment the
  // exact box matters
  const snapRef = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    const host = hoverEl.current;
    if (!host) return;
    const put = (el: HTMLElement, prop: 'width' | 'height' | 'marginLeft' | 'marginTop', value: string) => {
      if (el.style[prop] !== value) el.style[prop] = value; // a no-op write still dirties layout
    };
    const snap = () => {
      const parent = host.parentElement; // the gallery's grid: the column's natural box
      if (!parent || !host.querySelector('img')) return;
      const s = deviceScale(); // device px per CSS px
      // read the PARENT, never the host: the host's own box carries the
      // inline values written below (and a read mid-slide-in is the moving
      // box) — the parent is the untouched column the banner is laid out in
      const box = deviceRect(parent);
      // the BANNER goes on the device grid: the clip then lands on whole
      // pixels and the picture (inset: 0) fills it exactly, so there is no
      // anti-aliased edge row for anything to show through — not the palette
      // bed (a line at rest), not the picture's own edge (a hairline) — and
      // the hover zoom's ride ends on the same whole box it started from.
      // Near edges floor (outward), far edges round to the NEAREST pixel: an
      // outward far edge pushed the banner up to 1px past its column at some
      // widths (the leak sweep rightly flagged it); nearest keeps the
      // overhang under half a pixel, and the picture fills the box either
      // way. Height from the 16:9 ratio (the CSS's 400px cap). A hair under
      // a whole pixel so an exact edge stays put.
      const e = 0.001;
      const l = Math.floor(box.left + e);
      const t = Math.floor(box.top + e);
      const r = Math.round(box.left + box.width);
      const b = t + Math.round(((r - l) * 9) / 16);
      put(host, 'marginLeft', `${(l - box.left) / s}px`);
      put(host, 'marginTop', `${(t - box.top) / s}px`);
      put(host, 'width', `${(r - l) / s}px`);
      put(host, 'height', `${(b - t) / s}px`);
    };
    snap();
    snapRef.current = snap;
    // watch the PARENT's box: a zoom change moves the column without changing
    // the host's CSS size (its inline width is whole device px either way),
    // so a ResizeObserver on the host alone never re-snapped the margins.
    // Twice per resize: the card's sticky fit re-lays it out a frame later
    const ro = new ResizeObserver(() => {
      snap();
      requestAnimationFrame(snap);
    });
    if (host.parentElement) ro.observe(host.parentElement);
    ro.observe(host);
    // the sticky card moves with the page scroll while its size holds — the
    // banner's y lands on a new fraction; keep the box whole (capture: any
    // scroller above)
    document.addEventListener('scroll', snap, true);
    const mo = new MutationObserver(snap);
    mo.observe(host, { childList: true });
    // the first snap can land mid-flight: the card slides in under a 430ms
    // transform (vm-detail-in) and a rect read then is the moving box. That
    // animation ends on an ANCESTOR, so its event bubbles past the host —
    // listen at the document, but only for the card's own settling: anything
    // else animating on the page (the lightbox's glides, mid-drag) must not
    // cost a layout here
    const settled = (e: Event) => {
      const target = e.target as Element | null;
      if (target && (host.contains(target) || target.contains?.(host))) snap();
    };
    document.addEventListener('animationend', settled);
    document.addEventListener('transitionend', settled);
    document.addEventListener('vicem:settled', settled); // the card's entrance (useSlideIn)
    return () => {
      snapRef.current = () => undefined;
      ro.disconnect();
      mo.disconnect();
      document.removeEventListener('scroll', snap, true);
      document.removeEventListener('animationend', settled);
      document.removeEventListener('transitionend', settled);
      document.removeEventListener('vicem:settled', settled);
    };
  }, [hoverEl]);

  // rule 1: the ride
  useEffect(() => {
    const host = hoverEl.current;
    if (!host) return;
    let cancel = () => undefined as void;
    let at = 1;
    const set = (k: number) => {
      at = k;
      const img = host.querySelector<HTMLElement>('img');
      if (img) img.style.transform = k === 1 ? '' : `scale(${k})`;
    };
    const go = (goal: number) => {
      cancel();
      const from = at;
      cancel = tween(ms, (p) => set(from + (goal - from) * p));
    };
    const enter = () => {
      snapRef.current(); // a ride starts from a whole box, whatever moved since
      go(to);
    };
    const leave = () => go(1);
    // a click opens the viewer: the overlay takes the pointer and the ride
    // back would run behind it for 320ms of main-thread repaint — nothing to
    // animate, so the picture simply rests
    const click = () => {
      cancel();
      set(1);
    };
    host.addEventListener('pointerenter', enter);
    host.addEventListener('pointerleave', leave);
    host.addEventListener('click', click);
    return () => {
      cancel();
      host.removeEventListener('pointerenter', enter);
      host.removeEventListener('pointerleave', leave);
      host.removeEventListener('click', click);
    };
  }, [hoverEl, to, ms]);
}
