import { useState } from 'react';
import { dataSource } from '../../data/dataSource';
import { GAMEMODES, LANGUAGES, PROGRAM, checkApplication } from '../../data/creatorProgram';
import type { ApplicationAnswers } from '../../types/creator';
import type { Gamemode } from '../../types/server';
import { Icon } from '../Icon';
import { Field } from './Field';

export const CATEGORY_LABEL: Record<Gamemode, string> = {
  roleplay: 'Roleplay',
  freeroam: 'Freeroam',
  racing: 'Racing',
  deathmatch: 'Deathmatch',
  milsim: 'Milsim',
  creative: 'Creative',
};

type Answers = Omit<ApplicationAnswers, 'category'> & { category: Gamemode };

/**
 * The application's five questions. Nothing is said to be wrong until Send was
 * tried; then the first thing wrong shows under its own question, and a
 * refusal's words stay under the form until the next try.
 */
export function ApplicationForm({ onSent, onCancel }: { onSent: () => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Gamemode>('roleplay');
  const [language, setLanguage] = useState('en');
  const [address, setAddress] = useState('');
  const [pitch, setPitch] = useState('');
  const [tried, setTried] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const answers: Answers = { name, category, language, address, pitch };
  const problem = checkApplication(answers);
  const under = (re: RegExp) => (tried && problem && re.test(problem) ? problem : null);
  const send = async () => {
    setTried(true);
    if (problem) return;
    setRefusal(null);
    try {
      await dataSource.creatorBackend.apply(answers);
      onSent();
    } catch (e) {
      setRefusal(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <form className="vm-form vm-cp-form" noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <Field label="What will you call it?" problem={under(/name/)}>
        <input className="vm-input" autoFocus value={name} maxLength={PROGRAM.nameMax} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="vm-form-row">
        <Field label="What kind of server?">
          <select className="vm-select" value={category} onChange={(e) => setCategory(e.target.value as Gamemode)}>
            {GAMEMODES.map((g) => (
              <option key={g} value={g}>
                {CATEGORY_LABEL[g]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What language is it in?">
          <select className="vm-select" value={language} onChange={(e) => setLanguage(e.target.value)}>
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Do you already have a server?" hint="Its address — the port is 30120 when you leave it out." problem={under(/address/)}>
        <input className="vm-input" placeholder="play.example.com" value={address} onChange={(e) => setAddress(e.target.value)} />
      </Field>
      <Field label="Tell players what it is" hint={`${pitch.trim().length} of ${PROGRAM.pitchMax} characters`} problem={under(/Tell players/)}>
        <textarea className="vm-input vm-textarea" value={pitch} maxLength={PROGRAM.pitchMax} onChange={(e) => setPitch(e.target.value)} />
      </Field>
      {refusal && (
        <p className="vm-form-err">
          <Icon name="x" size={11} /> {refusal}
        </p>
      )}
      <div className="vm-form-actions">
        <button type="button" className="vm-btn vm-btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="vm-btn vm-btn-primary">
          <Icon name="check" size={14} /> Send application
        </button>
      </div>
    </form>
  );
}
