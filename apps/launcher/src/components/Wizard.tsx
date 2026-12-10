import { useState } from 'react';
import { Icon } from './Icon';
import { loadSettings, saveSettings, type LauncherSettings } from '../data/settings';
import { applyAppearance } from '../data/appearance';

const LANGS = ['en', 'es', 'pt-br', 'fr', 'de', 'it', 'pl', 'ru'];

/** First-run onboarding. Shown once (vicem.onboarded flag). */
export function Wizard({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [prefs, setPrefs] = useState<LauncherSettings>(loadSettings);

  const set = <K extends keyof LauncherSettings>(key: K, value: LauncherSettings[K]) =>
    setPrefs((p) => ({ ...p, [key]: value }));

  const finish = () => {
    saveSettings(prefs);
    applyAppearance(prefs); // reduce motion etc. land on <html> without a reload
    onDone();
  };

  return (
    <div className="vm-modal">
      <div className="vm-modal-card">
        <div className="vm-modal-dots">
          {[0, 1, 2].map((i) => (
            <span key={i} className={`vm-dot${i === step ? ' on' : ''}`} />
          ))}
        </div>

        {step === 0 && (
          <>
            <div className="vm-wordmark">VICEM</div>
            <h2>Welcome to ViceM</h2>
            <p>
              The launcher for GTA VI multiplayer, built in the open. The interface you're looking at is real —
              the game side arrives when GTA VI reaches PC. Until then, everything runs on clearly-labeled mock data.
            </p>
            <div className="vm-modal-actions">
              <button type="button" className="vm-btn vm-btn-primary" onClick={() => setStep(1)}>
                Continue <Icon name="chevronRight" size={14} />
              </button>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h2>Game location</h2>
            <p>GTA VI isn't on PC yet. When it is, ViceM will find and validate your install automatically — nothing to set up now.</p>
            <div className="vm-setting-row">
              <div className="vm-setting-label">
                <span>Install location</span>
              </div>
              <div className="vm-inline">
                <input className="vm-input" disabled value="Detected automatically at release" readOnly />
                <span className="vm-microlabel vm-microlabel-amber">pending</span>
              </div>
            </div>
            <div className="vm-modal-actions">
              <button type="button" className="vm-btn vm-btn-ghost" onClick={() => setStep(0)}>
                Back
              </button>
              <button type="button" className="vm-btn vm-btn-primary" onClick={() => setStep(2)}>
                Next <Icon name="chevronRight" size={14} />
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2>Preferences</h2>
            <label className="vm-setting-row">
              <div className="vm-setting-label">
                <span>Language</span>
              </div>
              <select className="vm-select" value={prefs.language} onChange={(e) => set('language', e.target.value)}>
                {LANGS.map((l) => (
                  <option key={l} value={l}>
                    {l.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="vm-setting-row">
              <div className="vm-setting-label">
                <span>Reduce motion</span>
                <small>Disables animations and shimmer effects.</small>
              </div>
              <button
                type="button"
                className={`vm-switch${prefs.reduceMotion ? ' on' : ''}`}
                role="switch"
                aria-checked={prefs.reduceMotion}
                onClick={() => set('reduceMotion', !prefs.reduceMotion)}
              >
                <span />
              </button>
            </label>
            <div className="vm-modal-actions">
              <button type="button" className="vm-btn vm-btn-ghost" onClick={() => setStep(1)}>
                Back
              </button>
              <button type="button" className="vm-btn vm-btn-primary" onClick={finish}>
                <Icon name="check" size={14} /> Finish
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
