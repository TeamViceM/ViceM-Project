// Appearance — theme + sizing + life layer, pushed onto <html> the moment
// settings change.
//
// A theme is a set of CSS token overrides keyed on html[data-theme]
// (styles/themes.css), so applying one is a single attribute write: no
// reload, no flash. Same store shape as data/sessions — applyAppearance()
// is the only writer; Icon, HoverCard, ServerMenu, smooth.ts and Settings
// subscribe. It runs once at module load, BEFORE React renders, so the
// first paint already carries the saved theme.

import { useSyncExternalStore } from 'react';
import { loadSettings, saveSettings, DEFAULT_SETTINGS, type LauncherSettings, type Theme } from './settings';

export interface Appearance {
  /** Navigation shell: the top bar or the left rail (App renders one). */
  nav: 'top' | 'left';
  theme: Theme;
  /** CSS zoom factor (0.9 · 1 · 1.1 · 1.25) — pointer-driven overlays divide by it */
  uiScale: number;
  /** px added to every <Icon> */
  iconBump: number;
}

function fromSettings(s: LauncherSettings): Appearance {
  return {
    nav: s.nav ?? 'top',
    theme: s.theme ?? 'vice',
    uiScale: (s.uiScale ?? 100) / 100,
    iconBump: s.iconBump ?? 2,
  };
}

let snapshot: Appearance = fromSettings(loadSettings());
const listeners = new Set<() => void>();
const root = document.documentElement;

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Attribute writer: false removes it — the selector-only attributes have
 *  no "default" value to carry, their absence IS the default. */
function attr(name: string, value: string | false): void {
  if (value === false) delete root.dataset[name];
  else root.dataset[name] = value;
}

/** The one writer. Callers persist settings themselves; this pushes every
 *  appearance value onto <html> and re-renders subscribers. */
export function applyAppearance(s: LauncherSettings): void {
  snapshot = fromSettings(s);
  attr('nav', snapshot.nav);
  attr('theme', snapshot.theme);
  attr('uiScale', s.uiScale && s.uiScale !== 100 ? String(s.uiScale) : false);
  attr('textScale', s.textScale && s.textScale !== 100 ? String(s.textScale) : false);
  attr('density', s.density === 'compact' ? 'compact' : false);
  attr('grain', s.grain === false ? 'off' : false);
  attr('ambient', s.ambient === false ? 'off' : false);
  // reduce motion lives here too now — one place sets every html attribute
  root.dataset.reduceMotion = s.reduceMotion ? '1' : '0';
  // one DEVICE pixel as a CSS length (see deviceScale): rings and lifts that
  // must land on the device grid are written as multiples of this
  root.style.setProperty('--dev-px', `${1 / deviceScale()}px`);
  listeners.forEach((l) => l());
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, () => snapshot);
}

export function useUiScale(): number {
  return useAppearance().uiScale;
}

/** Non-react read for code outside the render tree (smooth.ts, event handlers). */
export function uiScale(): number {
  return snapshot.uiScale;
}

/** Device px per CSS px inside the zoomed tree: the UI scale times the DPI.
 *  A length of `1 / deviceScale()` CSS px is exactly one device pixel, so a
 *  ring or a hover lift written that way lands on the device grid at every
 *  zoom and DPI — a fractional device edge makes the compositor's integer
 *  clip and a layer's own anti-aliased edge disagree by half a pixel. */
export function deviceScale(): number {
  return snapshot.uiScale * (window.devicePixelRatio || 1);
}

/** An element's rect in device px. Pass an UNTRANSFORMED element: legacy-zoom
 *  Chromium (112) reports rects unzoomed while standardized zoom reports them
 *  visual, and the probe that tells the regimes apart (rect width vs
 *  offsetWidth) is only exact when no transform is in play. */
export function deviceRect(el: HTMLElement): { left: number; top: number; width: number; height: number } {
  const r = el.getBoundingClientRect();
  const s = snapshot.uiScale;
  const k = el.offsetWidth > 0 && Math.abs(r.width / el.offsetWidth - 1) < 0.02 ? s : 1;
  const d = window.devicePixelRatio || 1;
  return { left: r.left * k * d, top: r.top * k * d, width: r.width * k * d, height: r.height * k * d };
}

export function animatedMediaOn(): boolean {
  return loadSettings().animatedMedia !== false;
}

/** Boot: the saved theme goes on <html> before the first React render — called
 *  by main.tsx AFTER the stores hydrated (the settings live in the service's
 *  file now, not localStorage; an import-time read would find nothing). */
export function bootAppearance(): void {
  applyAppearance(loadSettings());
}

// a window dragged to a monitor with another DPI changes the device pixel —
// republish (--dev-px) by re-applying the current settings
let resolution = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
resolution.addEventListener('change', function onDpi() {
  resolution.removeEventListener('change', onDpi);
  resolution = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  resolution.addEventListener('change', onDpi);
  applyAppearance(loadSettings());
});

if (import.meta.env.DEV) {
  // live handles for the check scripts (scripts/checks/*.js): a bare
  // import() of this module under Vite's ?t= HMR stamps creates a SECOND
  // instance with its own listener set — the window namespace never lies
  const w = window as unknown as { __vicem?: Record<string, unknown> };
  w.__vicem = {
    ...(w.__vicem ?? {}),
    appearance: { applyAppearance },
    settings: { load: loadSettings, save: saveSettings, DEFAULTS: DEFAULT_SETTINGS },
  };
}
