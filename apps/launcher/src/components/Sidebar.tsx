import type { Page, ServerTab } from '../types/nav';
import { Icon } from './Icon';
import { NAV_ITEMS, isNavItemActive } from './navItems';
import { AccountMenu } from './AccountMenu';

interface SidebarProps {
  page: Page;
  serversTab: ServerTab;
  compact: boolean;
  onToggleCompact: () => void;
  onNavigate: (page: Page, tab?: ServerTab) => void;
  /** Your profile page and the Settings → Profile card (App owns both). */
  onOpenProfile: () => void;
  onEditProfile: () => void;
  /** The page with something waiting on it — a small dot on its item. */
  navDot?: Page | null;
}

/**
 * The left rail — the optional shell (Appearance → Navigation → Left rail;
 * the top bar is the default). Shares NAV_ITEMS with the top bar. Compact
 * mode collapses it to an icon rail with tooltips. The foot carries the
 * account slot above Settings — the same component the top bar pins right.
 */
export function Sidebar({ page, serversTab, compact, onToggleCompact, onNavigate, onOpenProfile, onEditProfile, navDot = null }: SidebarProps) {
  return (
    <aside className="vm-sidebar">
      <div className="vm-brand-row">
        <div className="vm-wordmark" title="ViceM">
          {compact ? 'V' : 'VICEM'}
        </div>
        <button
          type="button"
          className="vm-iconbtn vm-rail-toggle"
          title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={onToggleCompact}
        >
          <Icon name="panelLeft" size={15} className={compact ? 'vm-flip' : undefined} />
        </button>
      </div>
      <nav className="vm-nav">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.key}
            type="button"
            title={item.label}
            className={`vm-nav-item${isNavItemActive(item, page, serversTab) ? ' active' : ''}`}
            onClick={() => onNavigate(item.page, item.tab)}
          >
            <Icon name={item.icon} size={16} />
            {navDot === item.page && <span className="vm-nav-dot" aria-hidden="true" />}
            <span className="vm-nav-label">{item.label}</span>
          </button>
        ))}
      </nav>
      <div className="vm-sidebar-foot">
        <AccountMenu
          variant="rail"
          active={page === 'profile'}
          onProfile={onOpenProfile}
          onEdit={onEditProfile}
          onSettings={() => onNavigate('settings')}
        />
        <button
          type="button"
          title="Settings"
          className={`vm-nav-item${page === 'settings' ? ' active' : ''}`}
          onClick={() => onNavigate('settings')}
        >
          <Icon name="gear" size={16} />
          <span className="vm-nav-label">Settings</span>
        </button>
      </div>
    </aside>
  );
}
