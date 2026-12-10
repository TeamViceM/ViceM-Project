// Local launcher settings — one of the personal stores, kept under the ViceM
// home by the service (data/storage.ts); the LauncherSettings shape stays the
// contract.

import * as storage from './storage';

export type Theme = 'vice' | 'noir' | 'neon' | 'ocean' | 'daylight' | 'auto';

export interface LauncherSettings {
  language: string;
  cachePath: string;
  updateChannel: 'stable' | 'beta';
  autoUpdate: boolean;
  reduceMotion: boolean;
  /** Icon-only sidebar rail — more room for content. */
  compactSidebar: boolean;
  /** Dwell peeks: hold a server ~1.2s to see its info card. Off = the card
   *  is still available manually via the right-click server menu. */
  hoverCards: boolean;
  /** Player cards: hold a player's name ~0.6s (or focus it) to see their
   *  card. Its own switch — coupling it to the server peek was cheap in the
   *  code and confusing to use. A click always opens
   *  the profile either way. */
  playerCards: boolean;

  // --- appearance — applied to <html> by data/appearance.ts ---
  /** Navigation shell: the glass top bar (default) or the left rail. */
  nav: 'top' | 'left';
  /** Palette: CSS token overrides keyed on html[data-theme] (styles/themes.css). */
  theme: Theme;
  /** Global UI scale in percent — CSS zoom on <html>. */
  uiScale: 90 | 100 | 110 | 125;
  /** Body-text scale in percent — the --fs-* tokens. */
  textScale: 100 | 108 | 111;
  /** Icon size offset in px (added inside <Icon>). 2 is the house default. */
  iconBump: 0 | 2 | 4;
  density: 'comfortable' | 'compact';
  /** Life layer: film grain, ambient glows, animated showcase media. */
  grain: boolean;
  ambient: boolean;
  animatedMedia: boolean;
}

export const DEFAULT_SETTINGS: LauncherSettings = {
  language: 'en',
  cachePath: '%LOCALAPPDATA%\\ViceM\\cache',
  updateChannel: 'stable',
  autoUpdate: true,
  reduceMotion: false,
  compactSidebar: false,
  hoverCards: true,
  playerCards: true,
  nav: 'top',
  theme: 'vice',
  uiScale: 100,
  textScale: 100,
  iconBump: 2,
  density: 'comfortable',
  grain: true,
  ambient: true,
  animatedMedia: true,
};

const KEY = 'vicem.settings';

export function loadSettings(): LauncherSettings {
  return { ...DEFAULT_SETTINGS, ...(storage.read<Partial<LauncherSettings>>(KEY) ?? {}) };
}

export function saveSettings(settings: LauncherSettings): void {
  storage.write(KEY, settings);
  // one broadcast for every listener that keeps its own copy in sync (App's
  // rail state, the appearance store's callers)
  window.dispatchEvent(new Event('vicem:settings'));
}
