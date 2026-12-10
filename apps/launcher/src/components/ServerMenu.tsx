import { useEffect, useState } from 'react';
import type { GameServer } from '../types/server';
import { HoverCard, setManualInfoOpen } from './HoverCard';
import { Icon } from './Icon';
import { useFavorites } from '../hooks/useFavorites';
import { useJoin } from '../hooks/useJoin';
import { uiScale } from '../data/appearance';

/**
 * The right-click server menu — one global instance, opened from any server
 * surface via openServerMenu(server, x, y) in onContextMenu. Actions:
 * join (THE gate, hooks/useJoin — same refusal/record/toast as every other
 * join button; a menu pick is deliberate, so no confirm step), favorite
 * toggle (kept in sync everywhere via the useFavorites broadcast),
 * "Show server info" (the manual path to the dwell card — the escape hatch
 * when the hover peek setting is off; stays until dismissed), and copy
 * address. Menu closes on any pointerdown outside it or Escape.
 */

interface MenuReq {
  server: GameServer;
  x: number;
  y: number;
}

type Listener = (m: MenuReq | null) => void;
let listener: Listener | null = null;

/** Open the server context menu at the pointer. */
export function openServerMenu(server: GameServer, x: number, y: number) {
  listener?.({ server, x, y });
}

export function ServerMenu() {
  const [menu, setMenu] = useState<MenuReq | null>(null);
  const [pinned, setPinned] = useState<MenuReq | null>(null);
  const { isFavorite, toggle } = useFavorites();
  // the one join path — a full server is refused with the toast from here
  // too, and the session lands in the shared store wherever this menu fired
  const join = useJoin('menu');

  useEffect(() => {
    listener = setMenu;
    return () => {
      listener = null;
    };
  }, []);

  // while the menu or its pinned info card is up, dwell peeks stay down —
  // one info card on screen at a time, the manual one wins
  useEffect(() => {
    if (!menu) return;
    setManualInfoOpen(true);
    return () => setManualInfoOpen(false);
  }, [menu]);

  useEffect(() => {
    if (!pinned) return;
    setManualInfoOpen(true);
    return () => setManualInfoOpen(false);
  }, [pinned]);

  // any click outside the menu / focus loss closes it; Escape also drops a
  // pinned info card. Pointerdowns INSIDE the menu must pass through — the
  // items act on click, which fires after pointerdown, so closing here would
  // unmount them before their handlers run (every action silently dead).
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      const t = (e as PointerEvent).target as Element | null;
      if (t && t.closest('.vm-menu')) return;
      setMenu(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(null);
        setPinned(null);
      }
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', key);
    };
  }, [menu]);

  // a pinned card dismisses on outside click, Escape, and scrolling — same
  // rule as the dwell peek. It's anchored to the pointer, not the content,
  // so the page sliding under it is the cue to go. scroll uses capture:
  // the app scrolls an inner container (.vm-content), and scroll events
  // don't bubble — only wheel does.
  useEffect(() => {
    if (!pinned) return;
    const close = () => setPinned(null);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPinned(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('wheel', close, { passive: true });
    window.addEventListener('scroll', close, { passive: true, capture: true });
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('wheel', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', key);
    };
  }, [pinned]);

  // NOTE: no early return on !menu — the pinned info card must survive the
  // menu closing (it opens exactly when the menu closes). Pointer coords are
  // VISUAL px; under a UI scale this menu's lengths are layout units, and so
  // is the viewport it clamps against — divide both by the scale.
  const k = menu ? uiScale() : 1;
  const left = menu ? Math.max(8, Math.min(menu.x / k, window.innerWidth / k - 216)) : 0;
  const top = menu ? Math.max(8, Math.min(menu.y / k, window.innerHeight / k - 132)) : 0;
  const fav = menu ? isFavorite(menu.server.id) : false;

  return (
    <>
      {menu && (
        <div
          className="vm-menu"
          style={{ left, top }}
          role="menu"
          onKeyDown={(e) => {
            // arrow-key travel between items — a menu role promises it
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('.vm-menu-item'));
            if (items.length === 0) return;
            const i = items.indexOf(document.activeElement as HTMLButtonElement);
            const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
            items[next].focus();
          }}
        >
        {/* the primary action leads the menu */}
        <button
          type="button"
          role="menuitem"
          className="vm-menu-item"
          onClick={() => {
            join(menu.server);
            setMenu(null);
          }}
        >
          <Icon name="playCircle" size={14} />
          Join server
        </button>
        <button
          type="button"
          role="menuitem"
          className="vm-menu-item"
          onClick={() => {
            toggle(menu.server.id);
            setMenu(null);
          }}
        >
          <Icon name="star" size={14} />
          {fav ? 'Remove from favorites' : 'Add to favorites'}
        </button>
        <button
          type="button"
          role="menuitem"
          className="vm-menu-item"
          onClick={() => {
            setPinned({ ...menu });
            setMenu(null);
          }}
        >
          <Icon name="info" size={14} />
          Show server info
        </button>
        <button
          type="button"
          role="menuitem"
          className="vm-menu-item"
          onClick={() => {
            navigator.clipboard?.writeText(`${menu.server.host}:${menu.server.port}`).catch(() => undefined);
            setMenu(null);
          }}
        >
          <Icon name="copy" size={14} />
          Copy address
        </button>
        </div>
      )}
      {pinned && <HoverCard server={pinned.server} x={pinned.x} y={pinned.y} />}
    </>
  );
}
