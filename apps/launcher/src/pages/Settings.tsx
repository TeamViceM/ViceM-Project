import { useEffect, useState } from 'react';
import { loadSettings, saveSettings, DEFAULT_SETTINGS, type LauncherSettings, type Theme } from '../data/settings';
import { applyAppearance } from '../data/appearance';
import { HANDLE_MAX, cleanHandle, saveProfile, useProfile } from '../data/profile';
import { monthYear, useMe } from '../data/players';
import { PLAYER_PALETTES } from '../data/mockPlayers';
import { Icon, type IconName } from '../components/Icon';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { useToast } from '../components/Toast';
import { Card, Row } from '../components/SettingRows';
import { GameSettings } from '../components/GameSettings';

const LANGS = ['en', 'es', 'pt-br', 'fr', 'de', 'it', 'pl', 'ru'];

export type SettingsSection = 'profile' | 'game' | 'storage' | 'updates' | 'appearance' | 'about';

const SECTIONS: { key: SettingsSection; label: string; icon: IconName }[] = [
  { key: 'profile', label: 'Profile', icon: 'user' },
  { key: 'game', label: 'Game', icon: 'globe' },
  { key: 'storage', label: 'Storage', icon: 'download' },
  { key: 'updates', label: 'Updates', icon: 'refresh' },
  { key: 'appearance', label: 'Appearance', icon: 'gear' },
  { key: 'about', label: 'About', icon: 'info' },
];

/** Swatch chips are the theme's own tokens — what you see is what lands. */
const THEMES: { key: Theme; label: string; hint: string; chips: string[] }[] = [
  { key: 'vice', label: 'Vice', hint: 'sunset on near-black', chips: ['#171A22', '#FF3D8A', '#2AD4C4', '#FFB454', '#F2F4F8'] },
  { key: 'noir', label: 'Noir', hint: 'true black, white acts', chips: ['#111113', '#F5F5F7', '#2AD4C4', '#FFB454', '#7C7C86'] },
  { key: 'neon', label: 'Neon', hint: 'violet night, magenta + cyan', chips: ['#181126', '#FF2FB3', '#2EE6FF', '#FFB454', '#A89FC0'] },
  { key: 'ocean', label: 'Ocean', hint: 'deep teal, cyan acts', chips: ['#101D26', '#22C8E6', '#5FE3C9', '#FFB454', '#93AEB6'] },
  { key: 'daylight', label: 'Daylight', hint: 'light mode', chips: ['#FFFFFF', '#D81B74', '#0F9C90', '#B86E00', '#15171C'] },
  { key: 'auto', label: 'Auto', hint: 'follows the OS', chips: ['#171A22', '#FFFFFF', '#FF3D8A', '#D81B74', '#2AD4C4'] },
];

/** Everything "Reset appearance" puts back. */
const APPEARANCE_KEYS: (keyof LauncherSettings)[] = ['nav', 'theme', 'uiScale', 'textScale', 'iconBump', 'density', 'grain', 'ambient', 'animatedMedia'];

function Switch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`vm-switch${on ? ' on' : ''}`} role="switch" aria-checked={on} onClick={onToggle}>
      <span />
    </button>
  );
}

function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="vm-seg" role="radiogroup">
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Your record: the name (saved on blur/Enter like every row), the avatar
 *  palette, and how the two read together. Everything else about you is
 *  derived elsewhere — nothing to edit here. */
function ProfileCard() {
  const profile = useProfile();
  const me = useMe();
  const [draft, setDraft] = useState(profile.handle);
  useEffect(() => setDraft(profile.handle), [profile.handle]);
  const shown = cleanHandle(draft) || profile.handle;
  const commit = () => {
    const next = cleanHandle(draft);
    if (next && next !== profile.handle) saveProfile({ handle: next }, 'profile.edit.name');
    else setDraft(profile.handle);
  };
  return (
    <Card title="Profile" icon="user">
      <Row label="Display name" hint="On your reviews, your bumps and your profile. 1–24 characters.">
        <input
          className="vm-input vm-profile-name"
          value={draft}
          maxLength={HANDLE_MAX}
          aria-label="Display name"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            }
          }}
        />
      </Row>
      <Row label="Avatar" hint="Your initials over the colour you pick.">
        <div className="vm-swatches" role="radiogroup" aria-label="Avatar colour">
          {PLAYER_PALETTES.map(([a, b], i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={profile.avatar === i}
              aria-label={`Colour ${i + 1}`}
              className={`vm-swatch${profile.avatar === i ? ' on' : ''}`}
              style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}
              onClick={() => saveProfile({ avatar: i }, 'profile.edit.avatar')}
            />
          ))}
        </div>
      </Row>
      <Row label="Preview" hint="How you appear on every surface.">
        <div className="vm-profile-preview">
          <PlayerAvatar player={{ ...me, avatar: profile.avatar, handle: shown }} size={40} />
          <div>
            <b>{shown}</b>
            <span>member since {monthYear(profile.createdAt)}</span>
          </div>
        </div>
      </Row>
    </Card>
  );
}

export default function Settings({ section, onSectionChange }: { section: SettingsSection; onSectionChange: (s: SettingsSection) => void }) {
  const [settings, setSettings] = useState<LauncherSettings>(loadSettings);
  const toast = useToast();

  const set = <K extends keyof LauncherSettings>(key: K, value: LauncherSettings[K]) => {
    // merge from a FRESH read, not this component's snapshot — the sidebar
    // rail toggle writes compactSidebar straight to localStorage while this
    // page stays mounted, and a stale spread would silently revert it
    const next = { ...loadSettings(), [key]: value };
    setSettings(next);
    saveSettings(next);
    applyAppearance(next); // theme/scale/density/life layer land on <html> now
  };

  const resetAppearance = () => {
    const next = { ...loadSettings() };
    for (const k of APPEARANCE_KEYS) Object.assign(next, { [k]: DEFAULT_SETTINGS[k] });
    setSettings(next);
    saveSettings(next);
    applyAppearance(next);
    toast('Appearance reset to defaults');
  };

  return (
    <div className="vm-page vm-page-wide vm-page-fill">
      <header className="vm-page-head">
        <h1>Settings</h1>
        <span className="vm-page-sub">stored locally · nothing leaves your machine</span>
      </header>

      <div className="vm-settings">
        <nav
          className="vm-settings-nav"
          role="tablist"
          aria-orientation="vertical"
          onKeyDown={(e) => {
            // arrow-key travel between sections — a tablist promises it (WAI-ARIA)
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            const i = SECTIONS.findIndex((s) => s.key === section);
            const next = e.key === 'ArrowDown' ? (i + 1) % SECTIONS.length : (i - 1 + SECTIONS.length) % SECTIONS.length;
            onSectionChange(SECTIONS[next].key);
            e.currentTarget.querySelectorAll<HTMLButtonElement>('.vm-settings-tab')[next]?.focus();
          }}
        >
          {SECTIONS.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={section === s.key}
              className={`vm-settings-tab${section === s.key ? ' on' : ''}`}
              onClick={() => onSectionChange(s.key)}
            >
              <Icon name={s.icon} size={14} />
              {s.label}
            </button>
          ))}
        </nav>

        {/* keyed per section: a swap starts the pane at its top, and the pane
            — not the page — is what scrolls, so the nav never moves */}
        <div className="vm-settings-body" role="tabpanel" key={section}>
          {section === 'profile' && <ProfileCard />}

          {section === 'game' && <GameSettings />}

          {section === 'storage' && (
            <Card title="Storage" icon="download">
              <Row label="Server files cache" hint="Downloaded server assets live here.">
                <input className="vm-input vm-input-wide" value={settings.cachePath} onChange={(e) => set('cachePath', e.target.value)} />
              </Row>
              <Row label="Cache usage" hint="Per-server usage breakdown arrives with the backend.">
                <span className="vm-microlabel">mock · 0 B</span>
              </Row>
            </Card>
          )}

          {section === 'updates' && (
            <Card title="Updates" icon="refresh">
              <Row label="Update channel">
                <Seg
                  value={settings.updateChannel}
                  options={[
                    { value: 'stable', label: 'Stable' },
                    { value: 'beta', label: 'Beta' },
                  ]}
                  onChange={(v) => set('updateChannel', v)}
                />
              </Row>
              <Row label="Update automatically" hint="ViceM keeps itself current before launching.">
                <Switch on={settings.autoUpdate} onToggle={() => set('autoUpdate', !settings.autoUpdate)} />
              </Row>
            </Card>
          )}

          {section === 'appearance' && (
            <>
              <Card title="Theme" icon="gear">
                <div className="vm-theme-grid">
                  {THEMES.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      className={`vm-theme-card${settings.theme === t.key ? ' on' : ''}`}
                      aria-pressed={settings.theme === t.key}
                      onClick={() => set('theme', t.key)}
                    >
                      <span className="vm-theme-chips">
                        {t.chips.map((c) => (
                          <i key={c} style={{ background: c }} />
                        ))}
                      </span>
                      <span className="vm-theme-name">
                        {t.label}
                        {settings.theme === t.key && <Icon name="check" size={11} />}
                      </span>
                      <span className="vm-theme-hint">{t.hint}</span>
                    </button>
                  ))}
                </div>
              </Card>

              <Card title="Sizing" icon="bolt">
                <Row label="UI scale" hint="Everything grows together — text, icons, layout.">
                  <Seg
                    value={settings.uiScale}
                    options={[
                      { value: 90, label: '90%' },
                      { value: 100, label: '100%' },
                      { value: 110, label: '110%' },
                      { value: 125, label: '125%' },
                    ]}
                    onChange={(v) => set('uiScale', v)}
                  />
                </Row>
                <Row label="Text size" hint="Body copy only; micro-labels and headings stay put.">
                  <Seg
                    value={settings.textScale}
                    options={[
                      { value: 100, label: '100%' },
                      { value: 108, label: '108%' },
                      { value: 111, label: '111%' },
                    ]}
                    onChange={(v) => set('textScale', v)}
                  />
                </Row>
                <Row label="Icon size" hint="Glyph size relative to text.">
                  <Seg
                    value={settings.iconBump}
                    options={[
                      { value: 0, label: 'normal' },
                      { value: 2, label: '+2' },
                      { value: 4, label: '+4' },
                    ]}
                    onChange={(v) => set('iconBump', v)}
                  />
                </Row>
                <Row label="Density" hint="Compact fits more servers per screen.">
                  <Seg
                    value={settings.density}
                    options={[
                      { value: 'comfortable', label: 'Comfortable' },
                      { value: 'compact', label: 'Compact' },
                    ]}
                    onChange={(v) => set('density', v)}
                  />
                </Row>
              </Card>

              <Card title="Navigation & motion" icon="panelLeft">
                <Row label="Navigation" hint="The top bar, or the classic left rail.">
                  <Seg
                    value={settings.nav}
                    options={[
                      { value: 'top', label: 'Top bar' },
                      { value: 'left', label: 'Left rail' },
                    ]}
                    onChange={(v) => set('nav', v)}
                  />
                </Row>
                {settings.nav === 'left' && (
                  <Row label="Compact sidebar" hint="Icon-only rail — more room for content. Same as the rail toggle.">
                    <Switch on={settings.compactSidebar} onToggle={() => set('compactSidebar', !settings.compactSidebar)} />
                  </Row>
                )}
                <Row label="Reduce motion" hint="Disables animations and live counters.">
                  <Switch on={settings.reduceMotion} onToggle={() => set('reduceMotion', !settings.reduceMotion)} />
                </Row>
                <Row label="Server info cards on hover" hint="Hold a server ~1.2s to see its info card. Right-click → Show server info always works too.">
                  <Switch on={settings.hoverCards} onToggle={() => set('hoverCards', !settings.hoverCards)} />
                </Row>
                <Row label="Player cards on hover" hint="Hold a player's name ~0.6s, or focus it, to see their card. Clicking a name always opens the profile.">
                  <Switch on={settings.playerCards} onToggle={() => set('playerCards', !settings.playerCards)} />
                </Row>
              </Card>

              <Card title="Life layer" icon="bolt">
                <Row label="Film grain">
                  <Switch on={settings.grain} onToggle={() => set('grain', !settings.grain)} />
                </Row>
                <Row label="Ambient glows" hint="The pink and teal light behind the app.">
                  <Switch on={settings.ambient} onToggle={() => set('ambient', !settings.ambient)} />
                </Row>
                <Row label="Animated showcase media" hint="Cover crossfade and hover video on cards. Off = static first frame.">
                  <Switch on={settings.animatedMedia} onToggle={() => set('animatedMedia', !settings.animatedMedia)} />
                </Row>
              </Card>

              <Card title="Language" icon="globe">
                <Row label="Language">
                  <select className="vm-select" value={settings.language} onChange={(e) => set('language', e.target.value)}>
                    {LANGS.map((l) => (
                      <option key={l} value={l}>
                        {l.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </Row>
                <Row label="Appearance defaults" hint="Theme, sizing, density and life layer back to their defaults.">
                  <button type="button" className="vm-btn vm-btn-ghost" onClick={resetAppearance}>
                    Reset appearance
                  </button>
                </Row>
              </Card>
            </>
          )}

          {section === 'about' && (
            <Card title="About" icon="info">
              <div className="vm-about">
                <p>
                  <b>ViceM</b> 0.1.0 pre-alpha — an independent community project. Not affiliated with Rockstar Games
                  or Cfx.re; contains no FiveM code.
                </p>
                <p>
                  Everything in this build runs on mock data.{' '}
                  <button type="button" className="vm-link" onClick={() => toast('You are already up to date (mock)')}>
                    Check for updates
                  </button>
                </p>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
