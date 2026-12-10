import type { ReactNode } from 'react';
import { Icon } from '../Icon';

/**
 * One question of a form: its words above its control, and under it either the
 * first thing wrong with it (once Save was tried) or its hint. A `label`, so a
 * click on the words reaches the control.
 */
export function Field({ label, hint, problem, children }: { label: string; hint?: string; problem?: string | null; children: ReactNode }) {
  return (
    <label className="vm-form-field">
      <span className="vm-form-label">{label}</span>
      {children}
      {problem ? (
        <span className="vm-form-err">
          <Icon name="x" size={11} /> {problem}
        </span>
      ) : hint ? (
        <span className="vm-form-hint">{hint}</span>
      ) : null}
    </label>
  );
}
