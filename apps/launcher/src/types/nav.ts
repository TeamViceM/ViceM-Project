/** `profile` is a page but not a nav destination (reached from the account
 *  menu and every player card) — it has no NAV_ITEMS entry. */
export type Page = 'home' | 'servers' | 'news' | 'create' | 'direct' | 'settings' | 'profile';

export type ServerTab = 'discover' | 'favorites' | 'history';

/** Servers page sort — lives in App so the Community-bumps rail's "see all"
 *  can land here sorted, and the choice survives navigation like the tab. */
export type ServerSort = 'players' | 'ping' | 'rating' | 'name' | 'bumps';
