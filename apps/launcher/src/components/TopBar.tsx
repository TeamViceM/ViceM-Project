import type { Page, ServerTab } from '../types/nav';
import { Icon } from './Icon';
import { NAV_ITEMS, isNavItemActive } from './navItems';
import { AccountMenu } from './AccountMenu';

interface TopBarProps {
  page: Page;
  serversTab: ServerTab;
  onNavigate: (page: Page, tab?: ServerTab) => void;
  /** Your profile page and the Settings → Profile card (App owns both). */
  onOpenProfile: () => void;
  onEditProfile: () => void;
  /** The page with something waiting on it — a small dot on its item. */
  navDot?: Page | null;
}

/**
 * The top bar — the default shell (Appearance → Navigation). Laid out like a
 * program window: the brand corner (VI mark + title) sits where every
 * desktop app keeps its icon — the anchor the custom window chrome (v1)
 * will hang its drag region on — then the nav flows left-to-right beside it
 * (so future buttons just append), and the account slot — your tile and its
 * menu — pins the far right. Content scrolls under the glass. Shares
 * NAV_ITEMS with the left rail.
 */
export function TopBar({ page, serversTab, onNavigate, onOpenProfile, onEditProfile, navDot = null }: TopBarProps) {
  return (
    <header className="vm-topbar" role="banner">
      {/* static, like any window title: a mark and a name, not a control */}
      <div className="vm-topbar-brand">
        <img
          src="/brand/logo-128.png"
          srcSet="/brand/logo-128.png 1x, /brand/logo-256.png 2x"
          alt="ViceM Project"
          width={32}
          height={32}
          decoding="async"
        />
        <span className="vm-topbar-title">ViceM Project</span>
      </div>

      <nav className="vm-topbar-nav" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const active = isNavItemActive(item, page, serversTab);
          return (
            <button
              key={item.key}
              type="button"
              title={item.label}
              aria-current={active ? 'page' : undefined}
              className={`vm-topbar-item${active ? ' active' : ''}`}
              onClick={() => onNavigate(item.page, item.tab)}
            >
              <Icon name={item.icon} size={14} />
              {navDot === item.page && <span className="vm-nav-dot" aria-hidden="true" />}
              <span className="vm-topbar-label">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* the account slot — your tile; its menu is the door to Profile and
          Settings (the only one in this shell) */}
      <AccountMenu
        variant="topbar"
        active={page === 'profile'}
        onProfile={onOpenProfile}
        onEdit={onEditProfile}
        onSettings={() => onNavigate('settings')}
      />
    </header>
  );
}
