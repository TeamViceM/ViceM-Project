// Layout geometry for the anchored cards (player card, who's-going list).
// Two zoom regimes exist: legacy CSS zoom (Chrome < 128 — our headless 112)
// reports getBoundingClientRect() UNZOOMED, standardized zoom reports VISUAL
// px. The rect/offsetWidth ratio tells them apart, so a box can always be
// had in layout px.

import { uiScale } from './appearance';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** An element's box in LAYOUT px, whatever the regime. */
export function layoutBox(el: HTMLElement): Box {
  const r = el.getBoundingClientRect();
  const k = el.offsetWidth > 0 ? r.width / el.offsetWidth : 1;
  return { left: r.left / k, top: r.top / k, width: r.width / k, height: r.height / k };
}

/** The viewport in layout px (the app's UI scale is a zoom on <html>). */
export function viewport(): { width: number; height: number } {
  const k = uiScale();
  return { width: window.innerWidth / k, height: window.innerHeight / k };
}

/** Pull a box back inside the viewport, keeping a margin. */
export function clampToViewport(left: number, top: number, w: number, h: number, vw: number, vh: number, margin = 10): [number, number] {
  return [Math.max(margin, Math.min(left, vw - w - margin)), Math.max(margin, Math.min(top, vh - h - margin))];
}
