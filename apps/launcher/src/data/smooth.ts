import { flushSync } from 'react-dom';

/**
 * Smooth list churn — hand-rolled FLIP over the Web Animations API.
 *
 * The View Transitions API was the first choice here, but it hard-crashes
 * Chrome 112 when compositing in software (--disable-gpu);
 * WAAPI transform animations take the same FLIP shape with none of the
 * snapshot machinery, and they degrade identically in old WebView2.
 *
 * How it works, per wrapped update:
 *   1. measure every `[data-flip]` element (id → rect + node),
 *   2. flushSync the state change so the DOM commits synchronously,
 *   3. re-measure; elements that moved animate the delta (FLIP), elements
 *      that appeared fade+rise in, elements that vanished leave behind a
 *      fixed-position ghost of themselves that fades out.
 *
 * Every animated element needs a UNIQUE `data-flip` value in the document
 * — Home scopes them per surface (`pop-…`, `pick-…`, `upd-…`) because the
 * same server legitimately renders in two places at once. Nesting is fine:
 * a flipped block (a rail section) and the flipped rows inside it can both
 * carry ids — when the block moves, enters or leaves, its rows ride along.
 *
 * `sweepScroll` is the one non-FLIP move here: a scroll container paged by
 * hand (the events strip's arrows), for the reasons on the function.
 */

const MOVE_MS = 280;
const ENTER_MS = 200;
const EXIT_MS = 220;
const EASE = 'cubic-bezier(0.2, 0, 0, 1)';

interface Snapshot {
  rect: DOMRect;
  el: HTMLElement;
  /** captured while attached: an exited element measures 0 once React
   *  unmounts it, and its ghost still needs the rect → layout conversion */
  k: number;
}

function measure(): Map<string, Snapshot> {
  const map = new Map<string, Snapshot>();
  for (const el of document.querySelectorAll<HTMLElement>('[data-flip]')) {
    const id = el.dataset.flip;
    if (id) map.set(id, { rect: el.getBoundingClientRect(), el, k: zoomRatio(el) });
  }
  return map;
}

/** How getBoundingClientRect relates to layout units for this element under
 *  the UI-scale zoom: 1 on legacy Chromium (rects unzoomed), the zoom on
 *  standardized zoom (rects visual). FLIP deltas are rect units; transforms
 *  and lengths inside a zoomed tree are layout units — divide by this. */
export function zoomRatio(el: HTMLElement): number {
  return el.offsetWidth > 0 ? el.getBoundingClientRect().width / el.offsetWidth : 1;
}

function isAlive(el: HTMLElement): boolean {
  return el.isConnected && !el.closest('.flip-ghost');
}

function ghost(snapshot: Snapshot): void {
  const { rect, el, k } = snapshot;
  const g = el.cloneNode(true) as HTMLElement;
  g.classList.add('flip-ghost');
  g.removeAttribute('data-flip');
  g.setAttribute('aria-hidden', 'true');
  // duplicated DOM ids inside a clone break ref lookups — strip them
  for (const n of [g, ...g.querySelectorAll('[id]')]) n.removeAttribute('id');
  g.style.left = `${rect.left / k}px`;
  g.style.top = `${rect.top / k}px`;
  g.style.width = `${rect.width / k}px`;
  g.style.height = `${rect.height / k}px`;
  document.body.appendChild(g);
  g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: EXIT_MS, easing: 'ease-out' }).finished.then(
    () => g.remove(),
    () => g.remove(),
  );
}

/** Is this element inside a flipped container that is animating too? Then
 *  the container's transform already carries it (a rail block and its rows
 *  move together) — animating both would travel the distance twice. */
function carried(el: HTMLElement, carriers: Set<HTMLElement>): boolean {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (p.dataset.flip && carriers.has(p)) return true;
  }
  return false;
}

export function reducedMotion(): boolean {
  return (
    document.documentElement.dataset.reduceMotion === '1' ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  );
}

export function withSmoothUpdate(update: () => void): void {
  if (reducedMotion()) {
    update();
    return;
  }
  const before = measure();
  flushSync(update);
  const after = measure();
  const afterIds = new Set(after.keys());

  const moves: { el: HTMLElement; dx: number; dy: number }[] = [];
  for (const [id, snap] of after) {
    const old = before.get(id);
    if (!old || !isAlive(old.el) || !isAlive(snap.el)) continue;
    // rect units → layout units (a translate inside a zoomed tree is layout)
    const { k } = snap;
    const dx = (old.rect.left - snap.rect.left) / k;
    const dy = (old.rect.top - snap.rect.top) / k;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    moves.push({ el: snap.el, dx, dy });
  }
  const moving = new Set(moves.map((m) => m.el));
  for (const { el, dx, dy } of moves) {
    if (carried(el, moving)) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
      duration: MOVE_MS,
      easing: EASE,
    });
  }
  const entered: HTMLElement[] = [];
  for (const [id, snap] of after) {
    if (!before.has(id)) entered.push(snap.el);
  }
  const entering = new Set(entered);
  for (const el of entered) {
    if (carried(el, entering)) continue;
    // entered — rise into place instead of popping
    el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], {
      duration: ENTER_MS,
      easing: 'ease-out',
    });
  }
  // exited — gone from the DOM (React unmounted it) or gone from the map:
  // either way its last rect is the ghost's
  const left: Snapshot[] = [];
  for (const [id, snap] of before) {
    if (!afterIds.has(id) && !snap.el.closest('.flip-ghost')) left.push(snap);
  }
  const leaving = new Set(left.map((s) => s.el));
  for (const snap of left) {
    if (carried(snap.el, leaving)) continue; // its container's ghost already shows it
    ghost(snap);
  }
}

/** cubic-bezier(x1, y1, x2, y2) as a function of progress — WAAPI takes the
 *  curve, a rAF tween needs numbers. Newton on x, like the engine does it. */
function bezier(x1: number, y1: number, x2: number, y2: number): (p: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  return (p) => {
    let t = p;
    for (let i = 0; i < 6; i++) {
      const x = ((ax * t + bx) * t + cx) * t - p;
      if (Math.abs(x) < 1e-5) break;
      const d = (3 * ax * t + 2 * bx) * t + cx;
      if (d === 0) break;
      t -= x / d;
    }
    return ((ay * t + by) * t + cy) * t;
  };
}

const SWEEP_EASE = bezier(0.2, 0, 0, 1);
const SWEEP_MIN_MS = 300;
const SWEEP_MAX_MS = 600;

/** A main-thread tween: `step(easedProgress)` each frame from 0 to 1 over
 *  `ms`; returns its cancel. Reduced motion: step(1) at once. The point is
 *  the MAIN thread — a CSS transition on a transform is animated by the
 *  compositor, which promotes the element for the ride and demotes it when
 *  the animation ends, and the two rasterizers place a fractional box
 *  differently (the gallery banner's picture snapped a pixel sideways at the
 *  end of every leave at 125%). Written per frame, nothing is ever promoted. */
export function tween(ms: number, step: (p: number) => void, ease: (p: number) => number = SWEEP_EASE): () => void {
  if (reducedMotion()) {
    step(1);
    return () => undefined;
  }
  const t0 = performance.now();
  let raf = 0;
  let live = true;
  const frame = (t: number) => {
    if (!live) return;
    const p = Math.min(1, (t - t0) / ms);
    step(ease(p));
    if (p < 1) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => {
    live = false;
    cancelAnimationFrame(raf);
  };
}

interface Sweep {
  /** the inline snap value to put back — captured before the first sweep */
  snap: string;
  end: (restore: boolean) => void;
}
const sweeps = new WeakMap<HTMLElement, Sweep>();

/** Move a scroll container to `to` px, animated by us — NOT with
 *  `scrollBy({ behavior: 'smooth' })`. The native programmatic animation is
 *  cancelled by ANY layout inside the scroller and Chromium then commits the
 *  target: the hovered card's lift is a layout, so the pointer crossing the
 *  strip mid-sweep skipped the whole page (40px → 931px in one frame,
 *  measured). scrollLeft written per frame survives layout. Mandatory
 *  scroll-snap pulls every written offset back to the nearest card (writes
 *  20…100 all read back 0), so it is suspended for the ride and restored at
 *  the end — callers aim at a rest position (a card edge or the end), so
 *  that is a no-op. A real scroll input (wheel, touch, key, pointer) ends
 *  the sweep and the user's scroll wins; a second sweep retargets from where
 *  the first one is. Reduced motion: the jump, no ride. */
export function sweepScroll(el: HTMLElement, to: number): void {
  const target = Math.max(0, Math.min(to, el.scrollWidth - el.clientWidth));
  const prev = sweeps.get(el);
  const snap = prev ? prev.snap : el.style.scrollSnapType;
  prev?.end(false);
  if (reducedMotion()) {
    el.scrollTo({ left: target });
    return;
  }
  const from = el.scrollLeft;
  if (Math.abs(target - from) < 1) {
    el.style.scrollSnapType = snap;
    return;
  }
  el.style.scrollSnapType = 'none';
  let raf = 0;
  let live = true;
  const end = (restore: boolean) => {
    if (!live) return;
    live = false;
    if (restore) el.style.scrollSnapType = snap;
    for (const t of ['wheel', 'touchstart', 'keydown', 'pointerdown']) el.removeEventListener(t, onInput);
    sweeps.delete(el);
    cancelAnimationFrame(raf);
  };
  const onInput = () => end(true);
  for (const t of ['wheel', 'touchstart', 'keydown', 'pointerdown']) el.addEventListener(t, onInput, { passive: true });
  sweeps.set(el, { snap, end });
  const ms = Math.min(SWEEP_MAX_MS, Math.max(SWEEP_MIN_MS, 160 + Math.abs(target - from) * 0.35));
  const t0 = performance.now();
  const step = (t: number) => {
    const p = Math.min(1, (t - t0) / ms);
    el.scrollLeft = from + (target - from) * SWEEP_EASE(p);
    if (p < 1) raf = requestAnimationFrame(step);
    else end(true);
  };
  raf = requestAnimationFrame(step);
}
