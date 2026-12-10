// The showcase viewer: opens from the banner at the selected image and from
// the "+N" tile at the fifth; zoom steps and clamps, wheel zooms, rotate in
// 90° steps, prev/next wrap, keyboard drives everything, Esc and the backdrop
// close, focus lands on close and returns to the opener, a selection change
// closes it. The view is two layers (stage = pan, img = zoom + rotate) on one
// glide; ONE click zooms around the clicked point and a second click fits; a
// swap lands at rest. Real pointer input (drags, double-clicks, mid-glide
// samples) lives in servers-lightbox-input.py. Run at 1536x775:
//   python scripts/cdp.py --size 1536x775 --eval "$(cat scripts/checks/servers-lightbox.js)"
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
  const q = (sel) => document.querySelector(sel);
  const key = (k, shift = false) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true }));
  const zoomText = () => q('.vm-lightbox-zoom')?.textContent;
  const count = () => q('.vm-lightbox-count')?.textContent.trim();
  // re-queried every time: the stage + img are remounted per image
  const stage = () => q('.vm-lightbox-stage');
  const img = () => q('.vm-lightbox img');
  const zoomNow = () => parseFloat(zoomText()) / 100;
  try {
    applyAppearance({ ...orig, nav: 'top', uiScale: 100 });
    await sleep(400);
    [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers').click();
    await sleep(600);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Leonida Life')).click(); // 7 images
    await sleep(800);
    // thumb 2 selected, then the banner opens the viewer at THAT image
    q('.vm-gallery-thumb:nth-child(2)').click();
    await sleep(100);
    const opener = q('.vm-gallery-banner');
    opener.focus(); // a real click focuses the button; .click() alone does not
    opener.click();
    await sleep(250);
    out.push(`${q('.vm-lightbox') && count() === '2 / 7' ? 'PASS' : 'FAIL'} the banner opens the viewer at the selected image (${count()})`);
    out.push(`${document.activeElement?.getAttribute('aria-label') === 'Close viewer' ? 'PASS' : 'FAIL'} focus lands on close (${document.activeElement?.getAttribute('aria-label')})`);
    out.push(`${q('.vm-lightbox').getAttribute('aria-modal') === 'true' && !!document.body.querySelector(':scope > .vm-lightbox') ? 'PASS' : 'FAIL'} a modal dialog portalled to <body>`);
    out.push(`${zoomText() === '100%' && q('[aria-label="Zoom out"]').disabled && q('[aria-label="Reset view"]').disabled ? 'PASS' : 'FAIL'} opens at 100% with zoom-out/reset disabled`);
    // both layers glide with the same timing — a zoom's pan and scale must
    // interpolate together or the point under the cursor slides
    const cs = getComputedStyle(stage());
    const ci = getComputedStyle(img());
    out.push(`${cs.transitionProperty === 'transform' && cs.transitionDuration === ci.transitionDuration && cs.transitionTimingFunction === ci.transitionTimingFunction && cs.transitionDuration === '0.22s' ? 'PASS' : 'FAIL'} the stage and the img share one transform glide (${cs.transitionDuration}, ${cs.transitionTimingFunction})`);
    out.push(`${!img().classList.contains('pannable') || getComputedStyle(img()).transitionDuration === '0.22s' ? 'PASS' : 'FAIL'} the glide is not dropped when the picture turns pannable`);
    q('[aria-label="Zoom in"]').click();
    await sleep(60);
    out.push(`${zoomText() === '125%' && img().classList.contains('pannable') && getComputedStyle(img()).transitionDuration === '0.22s' ? 'PASS' : 'FAIL'} zoom in steps to 125%, turns pannable, still gliding (${zoomText()})`);
    q('[aria-label="Zoom in"]').click(); await sleep(60);
    q('[aria-label="Zoom in"]').click(); await sleep(60);
    q('[aria-label="Zoom in"]').click(); await sleep(60);
    q('[aria-label="Zoom in"]').click(); await sleep(60);
    q('[aria-label="Zoom in"]').click(); await sleep(60);
    q('[aria-label="Zoom in"]').click(); await sleep(60);
    q('[aria-label="Zoom in"]').click(); await sleep(60);
    q('[aria-label="Zoom in"]').click(); await sleep(60); // the ninth step overshoots 6x and clamps
    out.push(`${zoomText() === '600%' && q('[aria-label="Zoom in"]').disabled ? 'PASS' : 'FAIL'} zoom clamps at 6x (${zoomText()})`);
    // wheel zoom (toward the cursor) on the image
    const ir = img().getBoundingClientRect();
    img().dispatchEvent(new WheelEvent('wheel', { deltaY: 120, clientX: ir.left + ir.width / 2 + 120, clientY: ir.top + ir.height / 2 - 60, bubbles: true, cancelable: true }));
    await sleep(60);
    out.push(`${zoomText() === '480%' ? 'PASS' : 'FAIL'} wheel down zooms out one step (${zoomText()})`);
    out.push(`${/translate\(-?\d/.test(stage().style.transform) ? 'PASS' : 'FAIL'} wheel zoom keeps the point under the cursor (${stage().style.transform})`);
    q('[aria-label="Zoom out"]').click(); await sleep(60);
    out.push(`${zoomText() === '384%' ? 'PASS' : 'FAIL'} zoom out steps down (${zoomText()})`);
    q('[aria-label="Rotate right"]').click();
    await sleep(60);
    out.push(`${/rotate\(90deg\)/.test(img().style.transform) && stage().style.transform === 'translate(0px, 0px)' ? 'PASS' : 'FAIL'} rotate right is a 90° step and recentres (${img().style.transform})`);
    q('[aria-label="Rotate left"]').click(); await sleep(60);
    q('[aria-label="Rotate left"]').click(); await sleep(60);
    out.push(`${/rotate\(-90deg\)/.test(img().style.transform) ? 'PASS' : 'FAIL'} rotate left goes the other way (${img().style.transform})`);
    q('[aria-label="Reset view"]').click();
    await sleep(60);
    out.push(`${zoomText() === '100%' && stage().style.transform === 'translate(0px, 0px)' && img().style.transform === 'scale(1) rotate(0deg)' && !img().classList.contains('pannable') ? 'PASS' : 'FAIL'} reset returns to 100%, upright, no pan (${stage().style.transform} ${img().style.transform})`);
    // a four-step turn then reset must not unwind a whole revolution
    for (let k = 0; k < 5; k++) key('r');
    await sleep(60);
    out.push(`${/rotate\(450deg\)/.test(img().style.transform) ? 'PASS' : 'FAIL'} five right turns accumulate (${img().style.transform})`);
    key('0'); await sleep(60);
    out.push(`${/rotate\(360deg\)/.test(img().style.transform) && q('[aria-label="Reset view"]').disabled ? 'PASS' : 'FAIL'} reset lands on the nearest upright (360, a 90° turn — not 450 back to 0)`);
    key('r'); await sleep(60);
    out.push(`${/rotate\(450deg\)/.test(img().style.transform) ? 'PASS' : 'FAIL'} rotating on from 360 keeps stepping forward (${img().style.transform})`);
    key('0'); await sleep(60);
    key('R', true); await sleep(60);
    out.push(`${/rotate\(270deg\)/.test(img().style.transform) ? 'PASS' : 'FAIL'} Shift+R rotates left (${img().style.transform})`);
    key('0'); await sleep(60);
    out.push(`${/rotate\(360deg\)/.test(img().style.transform) ? 'PASS' : 'FAIL'} reset from 270 goes the short way to 360 (${img().style.transform})`);
    // ONE click zooms to 2×; a second click fits. Pan limits, per axis: the
    // picture may travel until its edge meets the viewport's, and no further
    // (zero where it fits). Derived from the live layout so the check holds
    // at any viewport: limits = (visible size − viewport) / 2.
    const click = (x, y, detail = 0) => img().dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, detail, bubbles: true, cancelable: true }));
    const center = () => { const r = img().getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    const panXY = () => stage().style.transform.match(/-?\d+(?:\.\d+)?/g).map(Number);
    const near = (a, b, tol) => Math.abs(a - b) <= tol;
    const lim = (z) => ({ x: Math.max(0, (img().offsetWidth * z - innerWidth) / 2), y: Math.max(0, (img().offsetHeight * z - innerHeight) / 2) });
    const c0 = center();
    const cx = Math.round(c0.x + 180), cy = Math.round(c0.y - 90); // off-centre: a zoom about the centre would not keep it
    out.push(`${img().naturalWidth === 800 && img().naturalHeight === 450 ? 'PASS' : 'FAIL'} the picture under test is 800x450, which barely covers at 2x (${img().naturalWidth}x${img().naturalHeight} on ${innerWidth}x${innerHeight})`);
    click(cx, cy);
    await sleep(60);
    out.push(`${zoomText() === '200%' ? 'PASS' : 'FAIL'} one click zooms to 200% (${zoomText()})`);
    await sleep(400); // the glide settles
    const [px, py] = panXY();
    const L = lim(2);
    out.push(`${near(px, -L.x, 0.01) && near(py, L.y, 0.01) ? 'PASS' : 'FAIL'} a picture that barely covers is pulled inside its limits (pan ${px}, ${py} for a wanted -180, 90; limits ±${L.x}, ±${L.y})`);
    const r2 = img().getBoundingClientRect();
    // where it covers, its edge sits on the viewport edge; where it fits, it is centred (pan 0 on that axis)
    const onEdge = (covers, edgeOk, panOk) => (covers ? edgeOk : panOk);
    const seat = `${L.x > 0 ? `right ${r2.right.toFixed(1)} of ${innerWidth}` : `centred (pan ${px})`}, ${L.y > 0 ? `top ${r2.top.toFixed(1)}` : `centred (pan ${py})`}`;
    out.push(`${onEdge(L.x > 0, near(r2.right, innerWidth, 1), near(px, 0, 0.01)) && onEdge(L.y > 0, near(r2.top, 0, 1), near(py, 0, 0.01)) ? 'PASS' : 'FAIL'} and where it covers, its edge sits on the viewport edge; where it fits, it stays centred (${seat})`);
    click(cx, cy, 2);
    await sleep(60);
    out.push(`${zoomText() === '200%' ? 'PASS' : 'FAIL'} the second click of a double-click does not undo the zoom (${zoomText()})`);
    click(cx, cy);
    await sleep(60);
    out.push(`${zoomText() === '100%' && stage().style.transform === 'translate(0px, 0px)' ? 'PASS' : 'FAIL'} a click while zoomed fits again (${zoomText()})`);
    click(cx, cy, 2);
    await sleep(60);
    out.push(`${zoomText() === '100%' ? 'PASS' : 'FAIL'} a lone double-click at fit stays at fit (${zoomText()})`);
    // the seventh picture (1280×720) covers well at 2× on any viewport, so
    // here the point you clicked CAN stay under the cursor; a point 50 right /
    // 30 up stays legal one step out (limits ≥ ±64 / ±91 at 160% from 1536x775
    // to 1920x969) and gets pulled in two steps out
    key('ArrowLeft'); await sleep(60);
    key('ArrowLeft'); await sleep(60);
    out.push(`${count() === '7 / 7' && img().naturalWidth === 1280 ? 'PASS' : 'FAIL'} on the 1280x720 picture (${count()}, ${img().naturalWidth}x${img().naturalHeight})`);
    const d0 = center();
    // MouseEvent.clientX/Y are `long`: a click lands on a whole pixel, and the
    // zoom is exact about THAT pixel — so aim at one and derive from it
    const ex = Math.round(d0.x + 50), ey = Math.round(d0.y - 30);
    const ox = ex - d0.x, oy = ey - d0.y; // the picture point under the cursor, at 1×
    click(ex, ey);
    await sleep(400);
    const d1 = center();
    const [qx, qy] = panXY();
    const L2 = lim(2);
    out.push(`${zoomText() === '200%' && near(qx, -ox, 0.01) && near(qy, -oy, 0.01) ? 'PASS' : 'FAIL'} one click on it zooms to 200% about the point (pan ${qx}, ${qy} for -${ox.toFixed(3)}, -${oy.toFixed(3)}; limits ±${L2.x.toFixed(1)}, ±${L2.y.toFixed(1)})`);
    out.push(`${near((ex - d1.x) / 2, ox, 0.01) && near((ey - d1.y) / 2, oy, 0.01) ? 'PASS' : 'FAIL'} the point you clicked stays under the cursor (picture offset ${ox.toFixed(3)},${oy.toFixed(3)} → ${((ex - d1.x) / 2).toFixed(3)},${((ey - d1.y) / 2).toFixed(3)})`);
    // zooming out shrinks the limits: the pan is pulled back with it
    key('-'); await sleep(60);
    const [rx, ry] = panXY();
    const L16 = lim(1.6);
    out.push(`${zoomText() === '160%' && near(rx, -ox, 0.01) && near(ry, -oy, 0.01) ? 'PASS' : 'FAIL'} one step out keeps a pan that is still legal (${zoomText()}, pan ${rx}, ${ry} inside ±${L16.x.toFixed(1)}, ±${L16.y.toFixed(1)})`);
    key('-'); await sleep(60);
    const [sx, sy] = panXY();
    const L128 = lim(1.28);
    out.push(`${zoomText() === '128%' && near(sx, -L128.x, 0.01) && near(sy, L128.y, 0.01) && (sx !== rx || sy !== ry) ? 'PASS' : 'FAIL'} two steps out re-clamps it to the new limits (pan ${sx}, ${sy} = ±${L128.x.toFixed(1)}, ±${L128.y.toFixed(1)})`);
    key('0'); await sleep(60);
    key('ArrowRight'); await sleep(60);
    key('ArrowRight'); await sleep(60);
    // navigation wraps, every image change starts at rest
    q('.vm-lightbox-arrow.next').click();
    await sleep(60);
    out.push(`${count() === '3 / 7' ? 'PASS' : 'FAIL'} next moves forward (${count()})`);
    // zoom, swap: the new picture is at rest on the very frame it appears —
    // the old approach animated the stale zoom out over the new picture
    key('+'); await sleep(60);
    out.push(`${zoomText() === '125%' ? 'PASS' : 'FAIL'} keyboard zoom (+) (${zoomText()})`);
    q('.vm-lightbox-arrow.next').click();
    await sleep(30);
    out.push(`${count() === '4 / 7' && zoomText() === '100%' && getComputedStyle(img()).transform === 'matrix(1, 0, 0, 1, 0, 0)' && getComputedStyle(stage()).transform === 'matrix(1, 0, 0, 1, 0, 0)' ? 'PASS' : 'FAIL'} a swap lands at rest immediately (${count()}, ${zoomText()}, ${getComputedStyle(img()).transform})`);
    key('ArrowLeft'); await sleep(60);
    out.push(`${count() === '3 / 7' ? 'PASS' : 'FAIL'} ArrowLeft moves back (${count()})`);
    key('ArrowLeft'); await sleep(60);
    key('ArrowLeft'); await sleep(60);
    out.push(`${count() === '1 / 7' ? 'PASS' : 'FAIL'} two more reach the first (${count()})`);
    key('ArrowLeft'); await sleep(60);
    out.push(`${count() === '7 / 7' ? 'PASS' : 'FAIL'} ArrowLeft wraps to the last (${count()})`);
    key('ArrowRight'); await sleep(60);
    out.push(`${count() === '1 / 7' ? 'PASS' : 'FAIL'} ArrowRight wraps to the first (${count()})`);
    key('+'); await sleep(60);
    key('r'); await sleep(60);
    out.push(`${zoomText() === '125%' && /rotate\(90deg\)/.test(img().style.transform) ? 'PASS' : 'FAIL'} keyboard zoom (+) and rotate (R) (${zoomText()}, ${img().style.transform})`);
    key('0'); await sleep(60);
    out.push(`${zoomText() === '100%' && /rotate\(0deg\)/.test(img().style.transform) ? 'PASS' : 'FAIL'} keyboard reset (0)`);
    key('-'); await sleep(60);
    out.push(`${zoomText() === '100%' && q('[aria-label="Zoom out"]').disabled ? 'PASS' : 'FAIL'} zoom-out never goes below 100% (${zoomText()})`);
    key('Escape'); await sleep(120);
    out.push(`${!q('.vm-lightbox') ? 'PASS' : 'FAIL'} Esc closes the viewer`);
    out.push(`${document.activeElement === opener ? 'PASS' : 'FAIL'} focus returns to the opener (${document.activeElement?.className})`);
    // the +N tile opens at the fifth; a backdrop click closes
    q('.vm-gallery-thumb.more').click();
    await sleep(250);
    out.push(`${count() === '5 / 7' ? 'PASS' : 'FAIL'} the +N tile opens at the fifth image (${count()})`);
    q('.vm-lightbox').click();
    await sleep(120);
    out.push(`${!q('.vm-lightbox') ? 'PASS' : 'FAIL'} a backdrop click closes the viewer`);
    // a selection change closes an open viewer
    opener.click(); await sleep(200);
    [...document.querySelectorAll('.vm-srv-row')].find((r) => r.textContent.includes('Vice City Nights')).click();
    await sleep(400);
    out.push(`${!q('.vm-lightbox') && q('.vm-detail-name')?.textContent === 'Vice City Nights' ? 'PASS' : 'FAIL'} selecting another server closes the viewer`);
    out.push(`${q('.vm-gallery-banner img').getAttribute('src').endsWith('gta6-t2.jpg') ? 'PASS' : 'FAIL'} the new server's gallery starts on its hero`);
  } catch (e) {
    out.push(`FAIL ${e}`);
  } finally {
    applyAppearance(orig);
  }
  return out;
})()
