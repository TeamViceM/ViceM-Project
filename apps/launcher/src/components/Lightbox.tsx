import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Icon } from './Icon';
import { deviceRect, deviceScale, uiScale } from '../data/appearance';

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const STEP = 1.25;
/** Where one click lands you — the quick "fill the screen" — and a second
 *  click takes you back to fit. */
const CLICK_ZOOM = 2;
/** A press that travels further than this (visual px) is a drag, not a click. */
const DRAG_SLOP = 4;
/** Rubber-band past a limit: this share of the over-drag shows, up to this
 *  many (layout) px — the picture keeps answering, then springs back. */
const GIVE = 0.35;
const GIVE_MAX = 80;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

type Pt = { x: number; y: number };

/**
 * Full-screen image viewer for a server's showcase (the gallery banner and
 * its "+N" tile open it). Discord's grammar: ONE click zooms to 2× — the
 * quick fill-the-screen — around the point you clicked, click again to fit;
 * wheel zooms toward the cursor in ×1.25 steps up to 6×; drag to pan once
 * zoomed, within limits (below); rotate in 90° steps; prev/next through the
 * set; Esc closes. Rendered through a portal: a `position: fixed` layer
 * inside the card would be trapped by the card's transform animation.
 * Pointer maths divide by the UI scale — client coords and rects only agree
 * at 100% under CSS zoom.
 *
 * Motion lives on two layers (ui.css): the stage carries the pan, the img
 * carries zoom + rotate, and both share one glide. A wheel/click zoom moves
 * pan and scale together — interpolating both with the same easing is what
 * keeps the point under the cursor pinned through the whole animation, not
 * just at its ends. A drag lifts only the stage's glide, so the pan tracks
 * the pointer 1:1 while a zoom still in flight finishes on its own layer.
 * Every image gets its own View (keyed): a swap remounts it at rest —
 * nothing to reset, no transform left to animate on the new picture.
 *
 * Pan limits, per axis: where the picture is larger than the viewport it
 * may travel until its edge meets the viewport's edge, and no further; where
 * it fits, it stays dead-centred (there is nothing to pan to). A drag past
 * a limit rubber-bands and springs back on release; every zoom re-clamps,
 * so zooming out from a panned view pulls the picture back inside. Because
 * the limit grows with the zoom and pan/scale share one easing, a glide
 * between two legal views stays legal at every frame.
 */
export function Lightbox({
  images,
  index,
  onIndex,
  onClose,
}: {
  images: string[];
  /** null = closed. */
  index: number | null;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const open = index !== null && images.length > 0;
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);

  // focus lands on close, goes back to the opener
  useEffect(() => {
    if (!open) return;
    restoreFocus.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => restoreFocus.current?.focus?.();
  }, [open]);

  // warm the whole set on open: a swap then paints from cache instead of
  // flashing blank while the next picture loads
  useEffect(() => {
    if (!open) return;
    for (const src of images) new Image().src = src;
  }, [open, images]);

  if (!open) return null;
  const i = index!;

  return createPortal(
    <div
      className="vm-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Image ${i + 1} of ${images.length}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <View
        key={i}
        src={images[i]}
        index={i}
        total={images.length}
        onNavigate={(dir) => onIndex((i + dir + images.length) % images.length)}
        onClose={onClose}
      />
      {images.length > 1 && (
        <>
          <button type="button" className="vm-lightbox-arrow prev" aria-label="Previous image" onClick={() => onIndex((i - 1 + images.length) % images.length)}>
            <Icon name="chevronLeft" size={22} />
          </button>
          <button type="button" className="vm-lightbox-arrow next" aria-label="Next image" onClick={() => onIndex((i + 1) % images.length)}>
            <Icon name="chevronRight" size={22} />
          </button>
        </>
      )}
      <button ref={closeRef} type="button" className="vm-lightbox-close" aria-label="Close viewer" onClick={onClose}>
        <Icon name="x" size={18} />
      </button>
    </div>,
    document.body,
  );
}

/** One picture's view: the stage (pan) + img (zoom, rotate) and the bar
 *  that reads it. Owns its state so the keyed mount above is the reset. */
function View({
  src,
  index,
  total,
  onNavigate,
  onClose,
}: {
  src: string;
  index: number;
  total: number;
  onNavigate: (dir: 1 | -1) => void;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [rot, setRot] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  /** The latest view for listeners that bind once (wheel, keys, resize);
   *  written here after every commit and eagerly by the zoom helpers, which
   *  a repeated key can call again before that commit. */
  const latest = useRef({ zoom, rot, pan });
  useLayoutEffect(() => {
    latest.current = { zoom, rot, pan };
  });
  const press = useRef<{ px: number; py: number } | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number; lim: Pt } | null>(null);
  /** The press travelled: its release must not read as a click. */
  const dragged = useRef(false);

  const pannable = zoom > MIN_ZOOM;

  /** How far the picture may sit off-centre on each axis (symmetric) at a
   *  given zoom and angle: its visible size less the viewport, halved — zero
   *  where it fits. Layout units throughout (offsetWidth, innerWidth / UI
   *  scale, the pan). */
  const limitsAt = (z: number, r: number): Pt => {
    const el = imgRef.current;
    const s = uiScale();
    if (!el || !el.offsetWidth) return { x: 0, y: 0 };
    const a = (r * Math.PI) / 180;
    const c = Math.abs(Math.cos(a));
    const n = Math.abs(Math.sin(a));
    const w = (c * el.offsetWidth + n * el.offsetHeight) * z;
    const h = (n * el.offsetWidth + c * el.offsetHeight) * z;
    return { x: Math.max(0, (w - window.innerWidth / s) / 2), y: Math.max(0, (h - window.innerHeight / s) / 2) };
  };
  const within = (p: Pt, lim: Pt): Pt => ({ x: Math.min(lim.x, Math.max(-lim.x, p.x)), y: Math.min(lim.y, Math.max(-lim.y, p.y)) });
  const rubber = (p: Pt, lim: Pt): Pt => {
    const band = (v: number, m: number) => (v > m ? m + Math.min((v - m) * GIVE, GIVE_MAX) : v < -m ? -m - Math.min((-m - v) * GIVE, GIVE_MAX) : v);
    return { x: band(p.x, lim.x), y: band(p.y, lim.y) };
  };

  /** Commit a zoom with the pan it implies, pulled inside the new limits. */
  const zoomTo = (next: number, p: Pt) => {
    const kept = within(p, limitsAt(next, latest.current.rot));
    latest.current = { ...latest.current, zoom: next, pan: kept };
    setZoom(next);
    setPan(kept);
  };
  /** Zoom to `next` keeping the point under (clientX, clientY) still:
   *  p' = p + (1 − k)·d — d the cursor's offset from the picture's
   *  (transformed) center, k = next / zoom. The centre comes from the
   *  stage's rect in device px (deviceRect — the stage is never scaled, which
   *  its zoom-regime probe needs), the cursor too, and the result is divided
   *  back into CSS px. */
  const zoomAbout = (next: number, clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const { zoom: z, pan: p } = latest.current;
    const s = deviceScale();
    const d = window.devicePixelRatio || 1;
    const r = deviceRect(stage);
    const k = next / z;
    const dx = (clientX * d - (r.left + r.width / 2)) / s;
    const dy = (clientY * d - (r.top + r.height / 2)) / s;
    zoomTo(next, { x: p.x + (1 - k) * dx, y: p.y + (1 - k) * dy });
  };

  const step = (k: number) => zoomTo(clampZoom(latest.current.zoom * k), latest.current.pan);
  const rotate = (dir: 1 | -1) => {
    const r = latest.current.rot + dir * 90;
    latest.current = { ...latest.current, rot: r, pan: { x: 0, y: 0 } };
    setRot(r);
    setPan({ x: 0, y: 0 });
  };
  /** Back to fit. The angle goes to the nearest upright, so a reset never
   *  unwinds a whole turn someone stepped through on purpose. */
  const reset = () => {
    const r = Math.round(latest.current.rot / 360) * 360 || 0;
    latest.current = { zoom: MIN_ZOOM, rot: r, pan: { x: 0, y: 0 } };
    setZoom(MIN_ZOOM);
    setRot(r);
    setPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') onNavigate(1);
      else if (e.key === 'ArrowLeft') onNavigate(-1);
      else if (e.key === '+' || e.key === '=') step(STEP);
      else if (e.key === '-' || e.key === '_') step(1 / STEP);
      else if (e.key === '0') reset();
      else if (e.key === 'r' || e.key === 'R') rotate(e.shiftKey ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // wheel zooms toward the cursor. A native listener — React's onWheel is
  // passive, and this one has to block the page scroll.
  useEffect(() => {
    const el = imgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAbout(clampZoom(latest.current.zoom * (e.deltaY < 0 ? STEP : 1 / STEP)), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a resize moves the limits (the fit size is vw/vh-bound too): a panned
  // view may now sit outside them
  useEffect(() => {
    const onResize = () => {
      if (!drag.current) setPan(within(latest.current.pan, limitsAt(latest.current.zoom, latest.current.rot)));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLImageElement>) => {
    if (e.button !== 0) return;
    dragged.current = false;
    press.current = { px: e.clientX, py: e.clientY };
    // capture keeps the drag alive past the picture's edge. Only the
    // capture: a glide in flight runs on untouched until the drag is real.
    if (pannable) e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLImageElement>) => {
    const p = press.current;
    if (!p) return;
    // a drag writes the pan straight through to the DOM: pointermove renders
    // at continuous priority, and the release's commit would otherwise carry
    // the last step together with the restored glide — animating it
    if (!drag.current) {
      if (Math.hypot(e.clientX - p.px, e.clientY - p.py) <= DRAG_SLOP) return;
      dragged.current = true;
      if (!pannable) return; // nothing to pan at fit — only swallow the click
      // pick up from what is on screen: a glide may still be in flight
      const m = new DOMMatrixReadOnly(getComputedStyle(stageRef.current!).transform);
      const lim = limitsAt(latest.current.zoom, latest.current.rot); // fixed for the drag's life
      drag.current = { x: m.m41, y: m.m42, px: e.clientX, py: e.clientY, lim };
      flushSync(() => {
        setPan({ x: m.m41, y: m.m42 });
        setDragging(true);
      });
      return;
    }
    const s = uiScale();
    const d = drag.current;
    // the reference follows the pointer unclamped, so reversing answers at
    // once; only what is shown gives past a limit
    const raw = { x: d.x + (e.clientX - d.px) / s, y: d.y + (e.clientY - d.py) / s };
    flushSync(() => setPan(rubber(raw, d.lim)));
  };
  const endDrag = () => {
    const d = drag.current;
    press.current = null;
    drag.current = null;
    // past a limit: spring back on the glide restored by this same commit
    if (d) setPan(within(latest.current.pan, d.lim));
    setDragging(false);
  };

  const onClick = (e: ReactMouseEvent<HTMLImageElement>) => {
    // the second click of a double-click would undo the first; a drag's
    // release is not a click
    const swallow = e.detail > 1 || dragged.current;
    dragged.current = false;
    if (swallow) return;
    if (pannable) zoomTo(MIN_ZOOM, { x: 0, y: 0 });
    else zoomAbout(CLICK_ZOOM, e.clientX, e.clientY);
  };

  return (
    <>
      <div
        ref={stageRef}
        className={`vm-lightbox-stage${dragging ? ' dragging' : ''}`}
        style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}
      >
        <img
          ref={imgRef}
          src={src}
          alt=""
          draggable={false}
          className={pannable ? 'pannable' : undefined}
          style={{ transform: `scale(${zoom}) rotate(${rot}deg)` }}
          onClick={onClick}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        />
      </div>
      <div className="vm-lightbox-bar" onClick={(e) => e.stopPropagation()}>
        <span className="vm-lightbox-count">
          {index + 1} / {total}
        </span>
        <span className="vm-lightbox-group">
          <button type="button" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => step(1 / STEP)}>
            <Icon name="zoomOut" size={16} />
          </button>
          <span className="vm-lightbox-zoom">{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => step(STEP)}>
            <Icon name="zoomIn" size={16} />
          </button>
        </span>
        <span className="vm-lightbox-group">
          <button type="button" aria-label="Rotate left" onClick={() => rotate(-1)}>
            <Icon name="rotateLeft" size={16} />
          </button>
          <button type="button" aria-label="Rotate right" onClick={() => rotate(1)}>
            <Icon name="rotateRight" size={16} />
          </button>
          <button type="button" aria-label="Reset view" onClick={reset} disabled={!pannable && rot % 360 === 0}>
            <Icon name="fit" size={16} />
          </button>
        </span>
      </div>
    </>
  );
}
