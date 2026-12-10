import { useEffect, useMemo, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { Footer } from './components/Footer';
import { Splash } from './components/Splash';
import { Wizard } from './components/Wizard';
import { ToastProvider } from './components/Toast';
import { AchievementUnlockWatcher } from './hooks/useAchievements'; // .tsx: it renders the unlock toast's tile
import { LevelUpWatcher } from './hooks/useLevelUps'; // the level-up toast's emblems
import { ServerMenu } from './components/ServerMenu';
import { ConnectDialog } from './components/ConnectDialog';
import { ProfileNavContext } from './components/ProfileNav';
import Home from './pages/Home';
import Servers from './pages/Servers';
import Announcements from './pages/Announcements';
import DirectConnect from './pages/DirectConnect';
import Create from './pages/Create';
import SettingsPage, { type SettingsSection } from './pages/Settings';
import ProfilePage from './pages/Profile';
import type { Page, ServerSort, ServerTab } from './types/nav';
import { loadSettings, saveSettings } from './data/settings';
import { applyAppearance, useAppearance } from './data/appearance';
import * as storage from './data/storage';
import { serverName } from './data/serverCache';
import { track } from './data/instrument';
import { creatorWaiting, useCreator } from './data/creator';
import { isStaff } from './data/creatorBackend';

export default function App() {
  const [page, setPage] = useState<Page>('home');
  const [serversTab, setServersTab] = useState<ServerTab>('discover');
  // lifted out of Servers: the Community-bumps rail's "see all" sets it, and
  // the choice survives navigation exactly like the tab does
  const [serversSort, setServersSort] = useState<ServerSort>('players');
  // which Settings section is open — lives here so it survives navigation
  // (Home → Settings lands back where you were, like the Servers tab does)
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('game');
  // which shell renders — live from the appearance store, so flipping
  // Navigation in Settings swaps the bar/rail without a reload
  const nav = useAppearance().nav;
  const [focusServer, setFocusServer] = useState<string | null>(null);
  const [focusNews, setFocusNews] = useState<string | null>(null);
  // whose profile is open, and where Back goes — a server's name when you
  // came from a card on its page, else the page you were on
  const [profile, setProfile] = useState<{ id: string; back: { page: Page; label?: string; focus?: string } | null } | null>(null);
  const pageRef = useRef(page);
  pageRef.current = page;
  const [rail, setRail] = useState(() => loadSettings().compactSidebar);
  const [booting, setBooting] = useState(true);
  // the wizard's flag is a store key too (it was localStorage's bare `'1'`)
  const [onboarded, setOnboarded] = useState(() => !!storage.read('vicem.onboarded'));

  const toggleRail = () => {
    setRail((r) => {
      const next = !r;
      saveSettings({ ...loadSettings(), compactSidebar: next });
      track(`ui.sidebar.${next ? 'collapse' : 'expand'}`);
      return next;
    });
  };

  useEffect(() => {
    // theme, scale, density, life layer and reduce motion — one writer for
    // every html attribute (the store already applied them before first
    // paint; this catches anything saved while the app was closed)
    applyAppearance(loadSettings());
    const t = setTimeout(() => setBooting(false), 1500);
    return () => clearTimeout(t);
  }, []);

  // the Settings page's "Compact sidebar" switch writes the setting behind
  // this state's back — follow the broadcast like every other reader
  useEffect(() => {
    const sync = () => setRail(loadSettings().compactSidebar);
    window.addEventListener('vicem:settings', sync);
    return () => window.removeEventListener('vicem:settings', sync);
  }, []);

  const [connectOpen, setConnectOpen] = useState(false);
  // the waiting dot on Create: a decision on the player's application, or — for
  // staff — an application waiting
  const creatorDoc = useCreator();
  const navDot = creatorWaiting(creatorDoc, isStaff(creatorDoc.view)) ? 'create' : null;
  // Ctrl+D (⌘D on a Mac keyboard) opens the connect dialog from anywhere; on its
  // own page the key just puts the cursor in the box (a live session has no box
  // there — then the dialog, which carries the session's line). The browser's
  // bookmark shortcut is prevented. Anything may open it with
  // `window.dispatchEvent(new Event('vicem:connect'))`.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'd' && e.key !== 'D') || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const box = pageRef.current === 'direct' ? document.querySelector<HTMLInputElement>('.vm-direct-card input') : null;
      if (box) {
        box.focus();
        return;
      }
      setConnectOpen(true);
    };
    const open = () => setConnectOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('vicem:connect', open);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('vicem:connect', open);
    };
  }, []);

  const navigate = (p: Page, tab?: ServerTab, sort?: ServerSort) => {
    if (tab) setServersTab(tab);
    if (sort) setServersSort(sort);
    setPage(p);
  };

  /** Home storefront card → open that server's detail on the Servers page. */
  const openServer = (id: string) => {
    setFocusServer(id);
    setPage('servers');
  };

  /** Home rail news card → open that announcement on the News page. */
  const openNews = (id: string) => {
    setFocusNews(id);
    setPage('news');
  };

  /** Every card's "View profile" / Enter, and the menu's Profile. From a
   *  server, Back names it and returns with it selected (the deep link). */
  const openProfile = (id: string, from?: { serverId: string }) => {
    setProfile({ id, back: from ? { page: 'servers', label: serverName(from.serverId), focus: from.serverId } : { page: pageRef.current === 'profile' ? 'home' : pageRef.current } });
    setPage('profile');
    track('profile.open');
  };
  const profileBack = () => {
    const b = profile?.back;
    if (!b) {
      setPage('home');
      return;
    }
    if (b.focus) setFocusServer(b.focus);
    setPage(b.page);
  };
  /** Settings, landed on a section (the account menu's "edit" → Profile; the
   *  game strip's control → Game). */
  const openSettings = (section: SettingsSection) => {
    setSettingsSection(section);
    setPage('settings');
  };
  const editProfile = () => openSettings('profile');
  // stable: openProfile closes over setters, a ref and a pure lookup only
  const profileNav = useMemo(() => ({ open: openProfile }), []);

  return (
    <ToastProvider>
      {/* the unlock moment: the diff between renders of your derived set */}
      <AchievementUnlockWatcher />
      {/* the level-up moment — the same diff, over the derived levels */}
      <LevelUpWatcher />
      {/* shared paint server — the sunset gradient used to fill hovered play
          arrows (Home caps). Defined once; referenced via CSS fill: url(). */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="vm-play-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ff3d8a" />
            <stop offset="100%" stopColor="#ff8a4d" />
          </linearGradient>
          {/* user-space twin of the gradient above, mapped to the fill's
              on-screen diagonal (8.5,5.5 → 18.5,18.5 in the 24-unit glyph
              box): strokes and fill paint ONE continuous field — the letters
              don't each restart the gradient in their own bounding box */}
          <linearGradient
            id="vm-play-grad-u"
            gradientUnits="userSpaceOnUse"
            x1="8.5"
            y1="5.5"
            x2="18.5"
            y2="18.5"
          >
            <stop offset="0%" stopColor="#ff3d8a" />
            <stop offset="100%" stopColor="#ff8a4d" />
          </linearGradient>
        </defs>
      </svg>
      {booting && <Splash />}
      {/* every PlayerHandle's "View profile" comes through here; memoized so
          the handles don't all re-render with every App render */}
      <ProfileNavContext.Provider value={profileNav}>
      <div className="vm-app" data-boot={booting} data-rail={rail ? 'compact' : 'full'}>
        {nav === 'left' && (
          <Sidebar
            page={page}
            serversTab={serversTab}
            compact={rail}
            onToggleCompact={toggleRail}
            onNavigate={navigate}
            onOpenProfile={() => openProfile('me')}
            onEditProfile={editProfile}
            navDot={navDot}
          />
        )}
        <div className="vm-main">
          {nav === 'top' && (
            <TopBar page={page} serversTab={serversTab} onNavigate={navigate} onOpenProfile={() => openProfile('me')} onEditProfile={editProfile} navDot={navDot} />
          )}
          <div className="vm-content">
            {page === 'home' && (
              <Home onNavigate={navigate} onOpenServer={openServer} onOpenNews={openNews} onOpenSettings={openSettings} />
            )}
            {page === 'servers' && (
              <Servers
                tab={serversTab}
                onTabChange={setServersTab}
                focusId={focusServer}
                sort={serversSort}
                onSortChange={setServersSort}
              />
            )}
            {page === 'news' && <Announcements focusId={focusNews} onOpenServer={openServer} />}
            {page === 'direct' && <DirectConnect />}
            {page === 'create' && <Create onOpenServer={openServer} />}
            {page === 'settings' && (
              <SettingsPage section={settingsSection} onSectionChange={setSettingsSection} />
            )}
            {page === 'profile' && profile && (
              <ProfilePage
                id={profile.id}
                back={profile.back?.label ? { label: profile.back.label } : undefined}
                onBack={profileBack}
                onEdit={editProfile}
                onBrowse={() => setPage('servers')}
                onOpenServer={openServer}
              />
            )}
          </div>
          <Footer />
        </div>
      </div>
      </ProfileNavContext.Provider>
      <ServerMenu />
      {connectOpen && <ConnectDialog onClose={() => setConnectOpen(false)} />}
      {!onboarded && !booting && (
        <Wizard
          onDone={() => {
            storage.write('vicem.onboarded', true);
            setOnboarded(true);
          }}
        />
      )}
    </ToastProvider>
  );
}
