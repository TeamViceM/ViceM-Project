// Sticky columns are FIT to the visible area from where they start
// (hooks/useStickyFit): the Home rail and the Servers detail pane must end
// where the content box does at scroll 0 — their own scrollbars reach the
// end of their content without scrolling the page — and pin at the content
// top (20px under the bar / the rail) once the page scrolls. Both shells,
// 100% and 125% UI scale (vh-based caps ran off-screen under legacy zoom).
// The fit is one continuous function of the scroll: swept in 20px steps, the
// box's bottom stays glued to the content box and the height never jumps by
// more than the scroll itself (a two-state switch retracted the card by the
// whole head-and-toolbar height in one frame on the way back up).
// Restores the player's settings.
(async () => {
  // wait for the app (a fresh --goto is still mounting), then take the LIVE
  // store — window.__vicem (a bare import() would be a second module instance
  // under Vite's ?t= stamps)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  const { applyAppearance } = window.__vicem.appearance;
  const { load: loadSettings } = window.__vicem.settings;
  const orig = loadSettings();
  const out = [];
  const go = async (label) => {
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === label).click();
    await sleep(600);
  };
  // rect units per CSS px (legacy Chromium reports rects unzoomed)
  const rectScale = (el) => el.getBoundingClientRect().width / el.offsetWidth || 1;
  const boxes = () => {
    const content = document.querySelector('.vm-content');
    const z = rectScale(content);
    const cs = getComputedStyle(content);
    const cr = content.getBoundingClientRect();
    return {
      content,
      boxBottom: cr.bottom - parseFloat(cs.paddingBottom) * z,
      boxTop: cr.top + parseFloat(cs.paddingTop) * z,
    };
  };
  const probe = (name, sel, scrollerSel, lastSel) => {
    const { content, boxBottom, boxTop } = boxes();
    const el = document.querySelector(sel);
    content.scrollTop = 0; // measure from the top of the page
    const r = el.getBoundingClientRect();
    out.push(`${r.bottom <= boxBottom + 1 ? 'PASS' : 'FAIL'} ${name}: ends at ${Math.round(r.bottom)} inside the content box (${Math.round(boxBottom)}) — nothing hidden below`);
    out.push(`${/px/.test(el.style.maxHeight) ? 'PASS' : 'FAIL'} ${name}: fitted by the hook (max-height ${el.style.maxHeight || 'none'})`);
    const scroller = document.querySelector(scrollerSel);
    if (scroller && scroller.scrollHeight > scroller.clientHeight + 1) {
      scroller.scrollTop = scroller.scrollHeight;
      const lr = document.querySelector(lastSel).getBoundingClientRect();
      const sr = scroller.getBoundingClientRect();
      out.push(`${lr.bottom <= sr.bottom + 1 ? 'PASS' : 'FAIL'} ${name}: its own scrollbar reaches the end (${Math.round(lr.bottom)} ≤ ${Math.round(sr.bottom)})`);
      scroller.scrollTop = 0;
    } else out.push(`SKIP ${name}: nothing to scroll inside at this size`);
    // mid-page: at the very bottom a sticky column is pushed up by its own
    // grid row ending (the list is shorter than the page) — that's sticky, not a bug
    content.scrollTop = Math.min(300, content.scrollHeight - content.clientHeight);
    return sleep(250).then(() => {
      const r2 = el.getBoundingClientRect();
      content.scrollTop = 0;
      out.push(`${Math.abs(r2.top - boxTop) <= 1 ? 'PASS' : 'FAIL'} ${name}: scrolled, pins at the content top (${Math.round(r2.top)} ≈ ${Math.round(boxTop)})`);
      out.push(`${Math.abs(r2.bottom - boxBottom) <= 1 ? 'PASS' : 'FAIL'} ${name}: pinned, it takes the whole side (${Math.round(r2.height)}px, bottom ${Math.round(r2.bottom)} ≈ ${Math.round(boxBottom)})`);
    });
  };
  // the retract: step the page scroll from 0 to well past the pin and back;
  // the bottom stays glued and the height follows the scroll 1:1
  const sweep = async (name, sel) => {
    const { content, boxBottom } = boxes();
    const el = document.querySelector(sel);
    const max = content.scrollHeight - content.clientHeight;
    let prevH = null;
    let drift = 0;
    let step = 0;
    const path = [0];
    for (let s = 20; s <= 360 && s <= max; s += 20) path.push(s);
    for (const s of [...path, ...path.slice(0, -1).reverse()]) {
      content.scrollTop = s;
      // the scroll event dispatches — and the fit runs — in the next rendering
      // update, BEFORE its rAF callbacks: wait for that frame, not a fixed
      // sleep. (A 40 ms sleep read the PREVIOUS fit once the software-rendered
      // headless dropped to ~14 fps under the hero's Ken Burns; the fit itself
      // is continuous — a 120 ms sweep measured drift 0.5, step 20.)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const r = el.getBoundingClientRect();
      drift = Math.max(drift, Math.abs(r.bottom - boxBottom));
      if (prevH !== null) step = Math.max(step, Math.abs(Math.round(r.height) - prevH));
      prevH = Math.round(r.height);
    }
    out.push(`${drift <= 1.5 ? 'PASS' : 'FAIL'} ${name}: swept down and back up, the bottom stays glued to the content box (max drift ${drift.toFixed(1)}px)`);
    out.push(`${step <= 21 ? 'PASS' : 'FAIL'} ${name}: the height follows the scroll, no snap (largest step ${step}px per 20px)`);
    content.scrollTop = 0;
    await sleep(60);
  };
  try {
    for (const nav of ['top', 'left']) {
      for (const uiScale of [100, 125]) {
        applyAppearance({ ...orig, nav, uiScale });
        await sleep(500);
        await go('Home');
        for (let i = 0; i < 50 && !document.querySelector('.vm-home-rail .vm-rail-list'); i++) await sleep(100);
        await probe(`${nav}/${uiScale} home rail`, '.vm-home-rail', '.vm-home-rail', '.vm-home-rail > div:last-child > *:last-child');
        await sweep(`${nav}/${uiScale} home rail`, '.vm-home-rail');
        await go('Servers');
        // the card only exists with a selection — the empty state is a short box
        for (let i = 0; i < 50 && !document.querySelector('.vm-srv-row'); i++) await sleep(100);
        document.querySelector('.vm-srv-row').click();
        for (let i = 0; i < 50 && !document.querySelector('.vm-detail'); i++) await sleep(100);
        await sleep(300);
        await probe(`${nav}/${uiScale} detail pane`, '.vm-detail-col', '.vm-detail', '.vm-detail > *:last-child');
        await sweep(`${nav}/${uiScale} detail pane`, '.vm-detail-col');
      }
    }
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    applyAppearance(orig);
  }
  return out;
})()
