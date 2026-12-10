import { setCreatorView } from '../../data/creator';
import type { View } from '../../types/creator';

/** A dev build only: see the page as a plain player, or as an eligible one. A
 *  release build never renders it — there the role comes from the account. */
export function ViewAsRow({ view }: { view: View | null }) {
  const now: View = view ?? 'yourself';
  const one = (v: View, label: string) => (
    <button key={v} type="button" className={`vm-chip vm-chip-btn${now === v ? ' on' : ''}`} aria-pressed={now === v} onClick={() => setCreatorView(v === 'yourself' ? null : v)}>
      {label}
    </button>
  );
  return (
    <div className="vm-cs-viewas" aria-label="View as (dev)">
      <span className="vm-microlabel">View as</span>
      {one('yourself', 'Yourself')}
      {one('plain', 'A plain player')}
      {one('eligible', 'An eligible player')}
    </div>
  );
}
