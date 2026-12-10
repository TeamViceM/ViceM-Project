import { createContext, useContext } from 'react';

/** Where "View profile" and Enter go. App provides it; without a provider the
 *  links are inert. `from` lets App build the Back link — the server the card
 *  was opened on. */
export interface ProfileNav {
  open: (playerId: string, from?: { serverId: string }) => void;
}

export const ProfileNavContext = createContext<ProfileNav>({ open: () => undefined });

export const useProfileNav = (): ProfileNav => useContext(ProfileNavContext);
