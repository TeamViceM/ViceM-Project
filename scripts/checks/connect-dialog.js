// Ctrl+D opens the connect dialog from anywhere (and cancels the browser's own
// shortcut); on its own page the key puts the cursor in the box instead; Esc, the scrim
// and the close button end it and focus goes back; a connect made in the dialog shows
// its live line there.
(async () => {
  const P = window.__vicem.partner;
  const S = window.__vicem.store;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  // the keys this check touches: the code server it sets, and the recents its own
  // connect writes through the page
  const KEYS = ['vicem.codeServer', 'vicem.recentCodes', 'vicem.recentAddrs'];
  const saved = Object.fromEntries(KEYS.map((k) => [k, S.getItem(k)]));
  const key = (init = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true, cancelable: true, ...init }));
  const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const dialog = () => document.querySelector('.vm-connect-dialog');
  const nav = (label) => document.querySelector(`.vm-topbar-item[title="${label}"], .vm-nav-item[title="${label}"]`);
  const type = async (el, t) => {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, t);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(150);
  };
  const line = () => document.querySelector('.vm-connect-dialog .vm-partner-line');
  try {
    S.setItem('vicem.codeServer', JSON.stringify('their-vps:30120'));
    await window.__vicem.store.settled();
    await P.leave();
    for (let i = 0; i < 30 && !nav('Home'); i++) await sleep(100);
    nav('Home').click();
    await sleep(400);
    nav('Home').focus();
    const before = document.activeElement;
    const notCancelled = key();
    await sleep(300);
    out.push(`${!!dialog() && notCancelled === false ? 'PASS' : 'FAIL'} Ctrl+D on Home opens the dialog and cancels the browser shortcut (defaultPrevented: ${notCancelled === false})`);
    out.push(`${document.activeElement === dialog()?.querySelector('input') ? 'PASS' : 'FAIL'} the cursor is in the box (${document.activeElement?.tagName})`);
    esc();
    await sleep(200);
    out.push(`${!dialog() ? 'PASS' : 'FAIL'} Esc closes it`);
    out.push(`${document.activeElement === before ? 'PASS' : 'FAIL'} and focus goes back to what had it (${document.activeElement?.title || document.activeElement?.tagName})`);
    nav('Servers').click();
    await sleep(400);
    key();
    await sleep(300);
    out.push(`${!!dialog() ? 'PASS' : 'FAIL'} Ctrl+D on Servers opens it too`);
    dialog().parentElement.click();
    await sleep(200);
    out.push(`${!dialog() ? 'PASS' : 'FAIL'} the scrim closes it`);
    key();
    await sleep(300);
    dialog().querySelector('.vm-connect-close').click();
    await sleep(200);
    out.push(`${!dialog() ? 'PASS' : 'FAIL'} the close button closes it`);
    key({ shiftKey: true });
    await sleep(200);
    out.push(`${!dialog() ? 'PASS' : 'FAIL'} Ctrl+Shift+D is not the shortcut`);
    nav('Direct Connect').click();
    await sleep(400);
    const pageInput = document.querySelector('.vm-direct-card input');
    pageInput.blur();
    key();
    await sleep(300);
    out.push(`${!dialog() && document.activeElement === pageInput ? 'PASS' : 'FAIL'} on its own page the key puts the cursor in the box, with no dialog`);
    nav('News').click();
    await sleep(400);
    key();
    await sleep(300);
    await type(dialog().querySelector('input'), 'K7QM2X');
    dialog().querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    for (let i = 0; i < 20 && line()?.dataset.state !== 'waiting'; i++) await sleep(100);
    out.push(`${line()?.dataset.state === 'waiting' ? 'PASS' : 'FAIL'} a connect made in the dialog shows its live line there (${line()?.dataset.state})`);
    [...dialog().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Leave').click();
    for (let i = 0; i < 20 && line(); i++) await sleep(100);
    out.push(`${!line() && !!dialog()?.querySelector('input') ? 'PASS' : 'FAIL'} Leave in the dialog ends it and the box is back`);
    esc();
    await sleep(200);
    out.push(`${!dialog() ? 'PASS' : 'FAIL'} closed`);
  } catch (e) {
    out.push(`FAIL the check threw: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    // every key this check touched goes back: the code server it set, and the
    // recents its connect wrote through the page
    for (const [k, v] of Object.entries(saved)) {
      if (v === null) S.removeItem(k);
      else S.setItem(k, v);
    }
    await P.leave();
    await window.__vicem.store.settled();
  }
  return out;
})()
