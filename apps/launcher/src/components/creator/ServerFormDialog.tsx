import { useEffect, useRef, useState } from 'react';
import { dataSource } from '../../data/dataSource';
import { seenServers } from '../../data/serverCache';
import { AGE_RATINGS, GAMEMODES, LANGUAGES, PROGRAM, blankDraft, checkDraft } from '../../data/creatorProgram';
import type { CreatorServer, ServerDraft } from '../../types/creator';
import type { Gamemode } from '../../types/server';
import { Icon } from '../Icon';
import { CATEGORY_LABEL } from './ApplicationForm';
import { Field } from './Field';

/** Three bullet slots, always three — an empty one is simply not shown on the card. */
const bullets = (list: string[]) => [...list, '', '', ''].slice(0, 3);

/**
 * The server form — new or edited — in the wizard's frame. One column. Nothing
 * is said to be wrong until Save was tried; then the first thing wrong shows
 * under its own question, and a refusal's words stay until the next try.
 */
export function ServerFormDialog({ server, prefill, onClose }: { server: CreatorServer | null; prefill?: Partial<ServerDraft>; onClose: () => void }) {
  const [draft, setDraft] = useState<ServerDraft>(() => {
    const start = server ? { ...server.draft, facts: { ...server.draft.facts } } : blankDraft(prefill);
    return { ...start, highlights: bullets(start.highlights) };
  });
  const [tried, setTried] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const set = <K extends keyof ServerDraft>(key: K, value: ServerDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setFact = <K extends keyof ServerDraft['facts']>(key: K, value: ServerDraft['facts'][K]) => setDraft((d) => ({ ...d, facts: { ...d.facts, [key]: value } }));
  const problem = checkDraft(draft);
  const under = (re: RegExp) => (tried && problem && re.test(problem) ? problem : null);
  const save = async () => {
    setTried(true);
    if (problem) return;
    setRefusal(null);
    try {
      if (server) await dataSource.creatorBackend.updateServer(server.id, draft);
      else await dataSource.creatorBackend.createServer(draft);
      close.current();
    } catch (e) {
      setRefusal(e instanceof Error ? e.message : String(e));
    }
  };
  // the tags the list already uses — this server's own first, so they never leave it
  const tags = [...new Set([...draft.tags, ...seenServers().flatMap((s) => s.tags)])];
  const toggleTag = (t: string) => setDraft((d) => ({ ...d, tags: d.tags.includes(t) ? d.tags.filter((x) => x !== t) : [...d.tags, t] }));
  const switchRow = (key: 'whitelist' | 'micRequired', label: string, hint: string) => (
    <label className="vm-setting-row vm-setting-stack">
      <div className="vm-setting-label">
        <span>{label}</span>
        <small>{hint}</small>
      </div>
      <button type="button" className={`vm-switch${draft.facts[key] ? ' on' : ''}`} role="switch" aria-checked={draft.facts[key]} onClick={() => setFact(key, !draft.facts[key])}>
        <span />
      </button>
    </label>
  );
  return (
    <div
      className="vm-modal"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) close.current();
      }}
    >
      <form
        className="vm-modal-card vm-cs-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={server ? 'Edit server' : 'New server'}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2>{server ? `Edit ${server.record.name}` : 'New server'}</h2>
        <div className="vm-form">
          <Field label="Name" problem={under(/name/)}>
            <input ref={first} className="vm-input" value={draft.name} maxLength={PROGRAM.nameMax} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <div className="vm-form-row">
            <Field label="Kind of server">
              <select className="vm-select" value={draft.category} onChange={(e) => set('category', e.target.value as Gamemode)}>
                {GAMEMODES.map((g) => (
                  <option key={g} value={g}>
                    {CATEGORY_LABEL[g]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Language">
              <select className="vm-select" value={draft.language} onChange={(e) => set('language', e.target.value)}>
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l.toUpperCase()}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Tell players what it is" hint={`${draft.description.trim().length} of ${PROGRAM.pitchMax} characters — “No description yet” shows while it is empty`}>
            <textarea className="vm-input vm-textarea" value={draft.description} maxLength={PROGRAM.pitchMax} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <div className="vm-form-row">
            <Field label="Server address" hint="The port is 30120 when you leave it out." problem={under(/address/)}>
              <input className="vm-input" placeholder="play.example.com" value={draft.address} onChange={(e) => set('address', e.target.value)} />
            </Field>
            <Field label="Player cap" problem={under(/player cap/i)}>
              <input
                className="vm-input"
                type="number"
                min={PROGRAM.playersMin}
                max={PROGRAM.playersMax}
                value={draft.maxPlayers}
                onChange={(e) => set('maxPlayers', Number(e.target.value))}
              />
            </Field>
          </div>
          <div className="vm-form-field">
            <span className="vm-form-label">Tags</span>
            <div className="vm-cs-chips">
              {tags.map((t) => (
                <button key={t} type="button" className={`vm-chip vm-chip-btn${draft.tags.includes(t) ? ' on' : ''}`} aria-pressed={draft.tags.includes(t)} onClick={() => toggleTag(t)}>
                  {t}
                </button>
              ))}
            </div>
            <span className="vm-form-hint">Up to {PROGRAM.maxTags} — what it is like.</span>
          </div>
          <div className="vm-form-field">
            <span className="vm-form-label">What's inside</span>
            {draft.highlights.map((h, i) => (
              <input
                key={i}
                className="vm-input"
                placeholder={['One thing a player gets here', 'And another', 'And one more'][i]}
                aria-label={`Bullet ${i + 1}`}
                value={h}
                maxLength={60}
                onChange={(e) => set('highlights', draft.highlights.map((x, j) => (j === i ? e.target.value : x)))}
              />
            ))}
            {under(/bullets/) && <span className="vm-form-err">{under(/bullets/)}</span>}
          </div>
          {switchRow('whitelist', 'Whitelist', 'Players ask to be let in.')}
          {switchRow('micRequired', 'Mic required', 'Voice, always.')}
          <div className="vm-form-row">
            <Field label="Age rating">
              <select className="vm-select" value={draft.facts.ageRating} onChange={(e) => setFact('ageRating', e.target.value as ServerDraft['facts']['ageRating'])}>
                {AGE_RATINGS.map((a) => (
                  <option key={a} value={a}>
                    {a[0].toUpperCase() + a.slice(1)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Modpack" hint="Its name, if players need one.">
              <input className="vm-input" value={draft.facts.modpack} maxLength={40} onChange={(e) => setFact('modpack', e.target.value)} />
            </Field>
          </div>
          {refusal && (
            <p className="vm-form-err">
              <Icon name="x" size={11} /> {refusal}
            </p>
          )}
          <div className="vm-modal-actions">
            <button type="button" className="vm-btn vm-btn-ghost" onClick={() => close.current()}>
              Cancel
            </button>
            <button type="submit" className="vm-btn vm-btn-primary">
              <Icon name="check" size={14} /> {server ? 'Save' : 'Create server'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
