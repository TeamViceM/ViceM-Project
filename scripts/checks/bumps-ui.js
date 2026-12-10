// Rail wiring on Home — a cast from the rail: count +1, pip spent, toast.
// Persistence across a reload is checked by bumps-persist.js afterwards.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rows = () => [...document.querySelectorAll('.vm-bump-row')];
  const pips = () => document.querySelectorAll('.vm-bump-pips i.on').length;
  const out = {
    titles: [...document.querySelectorAll('.vm-home-rail .vm-section-title')].map((e) => e.textContent),
    rows: rows().length,
    first: rows()[0]?.querySelector('.vm-srv-card-name')?.textContent ?? null,
  };
  const target = rows().find((r) => r.querySelector('.vm-bump-btn:not(:disabled)'));
  if (!target) return { ...out, skipped: 'no enabled bump button (budget spent, or nothing played)' };
  const mark = target.querySelector('.vm-bump-mark');
  // the mark reads "⇈41 · 24h" — take the first number only
  const count = () => Number(mark.textContent.match(/\d+/)?.[0] ?? -1);
  const before = count();
  const pipsBefore = pips();
  target.querySelector('.vm-bump-btn').click();
  await sleep(400);
  const id = target.getAttribute('data-flip');
  out.cast = {
    id,
    before,
    after: count(),
    on: !!target.querySelector('.vm-bump-btn.on'),
    pipsBefore,
    pipsAfter: pips(),
    toast: document.querySelector('.vm-toast')?.textContent ?? null,
    stored: Object.keys(JSON.parse(S.getItem('vicem.bumps') ?? '{}')),
  };
  return out;
})()
