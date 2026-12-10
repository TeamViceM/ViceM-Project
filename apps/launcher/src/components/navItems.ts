import type { Page, ServerTab } from '../types/nav';
import type { IconName } from './Icon';

export interface NavItem {
  key: string;
  icon: IconName;
  label: string;
  page: Page;
  tab?: ServerTab;
}

/** One definition for both shells — the top bar lists it left to right,
 *  the left rail top to bottom. Discover / Favorites / History are tabs of
 *  the Servers page, not destinations: "Servers" is active on all of them
 *  and a click keeps the tab you were on. */
export const NAV_ITEMS: NavItem[] = [
  { key: 'home', icon: 'home', label: 'Home', page: 'home' },
  { key: 'servers', icon: 'grid', label: 'Servers', page: 'servers' },
  { key: 'news', icon: 'news', label: 'News', page: 'news' },
  { key: 'create', icon: 'joystick', label: 'Create', page: 'create' },
  { key: 'direct', icon: 'bolt', label: 'Direct Connect', page: 'direct' },
];

/** Active = same page. An item may pin one tab of the Servers page (then
 *  only that tab lights it); without a pin it is active on every tab. */
export function isNavItemActive(item: NavItem, page: Page, serversTab: ServerTab): boolean {
  if (item.page === 'servers' && page === 'servers') return item.tab === undefined || item.tab === serversTab;
  return item.page === page;
}
