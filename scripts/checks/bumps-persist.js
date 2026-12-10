// Run on Home right after a reload that follows bumps-ui.js: your bump must
// survive the reload, and tapping it again withdraws + refunds.
(async () => {
  const S = window.__vicem.store; // the personal stores' cache — localStorage's shape over the service's file (config layering)

  const stored = Object.keys(JSON.parse(S.getItem('vicem.bumps') ?? '{}'));
  const on = document.querySelector('.vm-bump-row .vm-bump-btn.on');
  const pips = () => document.querySelectorAll('.vm-bump-pips i.on').length;
  const out = { stored, onRow: !!on, pipsBefore: pips(), title: on?.title ?? null };
  if (on) {
    on.click();
    await new Promise((r) => setTimeout(r, 400));
    out.afterWithdraw = {
      pips: pips(),
      stored: Object.keys(JSON.parse(S.getItem('vicem.bumps') ?? '{}')),
      toast: document.querySelector('.vm-toast')?.textContent ?? null,
    };
  }
  return out;
})()
