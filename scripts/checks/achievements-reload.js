// Paired with achievements.js: run it right AFTER (runcheck.sh achievements
// achievements-reload) — that check leaves the earned history behind on
// purpose; a fresh load with history must toast NO unlock (the first derived
// set is the baseline). Resets the profile at its end.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  await sleep(2500); // every store has re-read and the first diff has run
  const out = [];
  try {
    const earned = window.__vicem.achievements.earned();
    out.push(`${earned.size >= 9 && document.querySelectorAll('.vm-toast-achievement').length === 0 ? 'PASS' : 'FAIL'} a fresh load with ${earned.size} earned toasts no unlock (${document.querySelectorAll('.vm-toast-achievement').length})`);
    out.push(`${[...document.querySelectorAll('.vm-toast')].filter((t) => /unlocked/i.test(t.textContent)).length === 0 ? 'PASS' : 'FAIL'} and no toast says unlocked`);
    // a reset empties the stores and fires nothing — friends survive it (like
    // the profile), so Social alone stays earned
    const before = document.querySelectorAll('.vm-toast').length;
    window.__vicem.players.reset();
    window.__vicem.players.sync();
    await sleep(400);
    const after = window.__vicem.achievements.earned();
    out.push(`${after.size === 1 && after.has('launcher:social') && document.querySelectorAll('.vm-toast').length <= before ? 'PASS' : 'FAIL'} a reset empties the set but Social (friends survive) and toasts nothing (${after.size} left, toasts ${before} → ${document.querySelectorAll('.vm-toast').length}: ${[...document.querySelectorAll('.vm-toast')].map((t) => t.textContent.trim().slice(0, 40)).join(' | ')})`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  }
  return out;
})()
