import { useLayoutEffect, type RefObject } from 'react';
import { useAppearance } from '../data/appearance';

/**
 * Fits a sticky column (Home's right rail, Servers' server card) to the
 * visible content area, glued to the bottom of that area at every scroll
 * position: the column's height is the visible height minus wherever its
 * top currently is — its natural top at scroll 0, sliding up with the page,
 * the content top once pinned. That is one continuous function of the
 * scroll, so the pin engaging or releasing never snaps the box (a two-state
 * "rest height / pinned height" switch made the card retract by the whole
 * head-and-toolbar height in a single frame when you scrolled back up).
 *
 * `max-height: 100vh - …` could do none of this: the column starts below
 * whatever sits above it (page head, toolbar), and under legacy CSS zoom
 * `vh` is scaled while the window isn't (325 CSS px of the rail were
 * off-screen at 125%). Everything here is CSS px (clientHeight / offsetTop
 * are unzoomed on both zoom models), so the fit holds at every scale.
 * Re-fits on content-size changes, on any height change in the page, on
 * every scroll, and on appearance changes.
 */
export function useStickyFit(ref: RefObject<HTMLElement | null>) {
  const appearance = useAppearance();
  useLayoutEffect(() => {
    const el = ref.current;
    const content = document.querySelector<HTMLElement>('.vm-content');
    if (!el || !content) return;
    const page = el.closest<HTMLElement>('.vm-page') ?? el;

    const fit = () => {
      // hidden (detail pane under 1080px) or static (rail under 980px): the
      // page scrolls, the column just flows
      if (!el.offsetParent || getComputedStyle(el).position === 'static') {
        el.style.maxHeight = '';
        return;
      }
      const padTop = parseFloat(getComputedStyle(content).paddingTop) || 0;
      const padBottom = parseFloat(getComputedStyle(content).paddingBottom) || 0;
      const visible = content.clientHeight - padBottom;
      // the column's natural top = its grid row's top (both grids align items
      // to the start), as a layout value — unlike the sticky column itself,
      // the row's offsetTop ignores scroll and pin state. .vm-main is the
      // positioned ancestor and .vm-content starts at its top edge.
      const naturalTop = (el.parentElement ?? el).offsetTop;
      // where the column's top is NOW, in content coordinates: sliding up
      // with the page from its natural top, never higher than the pinned line
      // (sticky offsets are measured from the content box, so the pin is the
      // content's own padding-top). At the very end of a short page the row
      // pushes the column up past that line — the clamp keeps the box at the
      // pinned size there and the containing block shortens it, as before.
      const top = Math.max(padTop, naturalTop - content.scrollTop);
      el.style.maxHeight = `${Math.max(200, Math.round(visible - top))}px`;
    };

    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(content);
    ro.observe(page);
    content.addEventListener('scroll', fit, { passive: true });
    return () => {
      ro.disconnect();
      content.removeEventListener('scroll', fit);
    };
  }, [ref, appearance]);
}
