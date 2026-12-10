import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { monthYear, useMe } from '../data/players';
import { storyWords, useRuntime } from '../data/runtime';
import { PlayerAvatar } from './PlayerAvatar';
import { AvatarRing, LevelChip } from './Level';
import { useProgression } from '../data/progression';
import { Icon } from './Icon';
import { useSurfaceClose } from '../hooks/useSurfaceClose';
import { track } from '../data/instrument';

/** "1 session" / "3 sessions" — the stats line reads as prose. */
export function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * The account slot — your tile — and its menu:
 * who you are, the derived stats, Profile and Settings. One component for
 * both shells: the top bar pins it far right (the only door to Settings
 * there), the left rail keeps it at the foot above Settings. Instant on click
 * (no dwell), a real menu: focus moves in, ↑↓ travel, Esc / outside click /
 * navigation closes and refocuses the slot. While open it is the manual info
 * surface — peeks yield.
 */
export function AccountMenu({
  active,
  variant,
  onProfile,
  onEdit,
  onSettings,
}: {
  active: boolean;
  variant: 'topbar' | 'rail';
  onProfile: () => void;
  onEdit: () => void;
  onSettings: () => void;
}) {
  const me = useMe();
  // the level on the tile's corner — Steam's avatar frame; one look from any page
  const progression = useProgression();
  // the game's state for the in-game line — the same polled copy the strip reads
  const { status: game } = useRuntime();
  const [open, setOpen] = useState(false);
  const slot = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (open) track('profile.menu.open');
  }, [open]);
  useSurfaceClose(open, slot, menu, close);

  // a menu item's shape: run the action, close, hand focus back to the slot
  const act = (fn: () => void) => {
    close();
    slot.current?.focus();
    fn();
  };
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=menuitem]')];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  return (
    // the wrapper's class is -slot: the rail BUTTON carries vm-account-rail,
    // and one selector must never mean both
    <div className={`vm-account vm-account-${variant}-slot`}>
      <button
        ref={slot}
        type="button"
        className={variant === 'topbar' ? `vm-topbar-account${active ? ' active' : ''}` : `vm-nav-item vm-account-rail${active ? ' active' : ''}`}
        aria-label={`Account · ${me.handle}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          // the keyboard door in: ↓ opens and lands on the first item
          if (e.key !== 'ArrowDown' || open) return;
          e.preventDefault();
          setOpen(true);
          requestAnimationFrame(() => menu.current?.querySelector<HTMLButtonElement>('[role=menuitem]')?.focus());
        }}
      >
        {variant === 'topbar' ? (
          // the ring AROUND the picture fills as you level; hovering thickens
          // the arc and lifts the number over the picture (the home corner)
          <AvatarRing level={progression.floor.level} fraction={progression.floor.into / (progression.floor.next - progression.floor.floor)} size={24} reveal>
            <PlayerAvatar player={me} size={24} />
          </AvatarRing>
        ) : (
          <PlayerAvatar player={me} size={18} />
        )}
        {variant === 'rail' && <span className="vm-nav-label">{me.handle}</span>}
        {variant === 'rail' && <LevelChip level={progression.floor.level} />}
      </button>
      {open && (
        <div ref={menu} className="vm-account-menu" role="menu" aria-label="Account" onKeyDown={onMenuKey}>
          <div className="vm-am-head">
            <PlayerAvatar player={me} size={36} />
            <div className="vm-am-id">
              <div className="vm-am-handle">
                <b>{me.handle}</b>
                <button type="button" className="vm-link vm-am-edit" role="menuitem" onClick={() => act(onEdit)}>
                  edit
                </button>
              </div>
              <div className="vm-am-meta">member since {monthYear(me.memberSince)}</div>
              {game?.session.phase === 'running' && (
                <div className="vm-pc-status on vm-am-ingame">
                  <i className="vm-presence-dot" aria-hidden="true" />
                  In game · {storyWords(game.session)}
                </div>
              )}
              <div className="vm-am-stats">
                {count(me.stats.sessions, 'session')} · {count(me.stats.servers, 'server')} · {count(me.stats.reviews, 'review')} · {count(me.stats.bumps, 'bump')}
                {me.stats.going > 0 ? ` · ${me.stats.going} going` : ''}
              </div>
            </div>
          </div>
          <div className="vm-am-items">
            <button type="button" className="vm-am-item" role="menuitem" onClick={() => act(onProfile)}>
              <Icon name="user" size={14} />
              Profile
            </button>
            <button type="button" className="vm-am-item" role="menuitem" onClick={() => act(onSettings)}>
              <Icon name="gear" size={14} />
              Settings
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
