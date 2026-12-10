import { useEffect, useRef, useState } from 'react';
import type { Showcase } from '../types/server';
import { animatedMediaOn } from '../data/appearance';

/**
 * Steam-capsule media behavior: static first image at rest; when `playing`
 * is true, the first video plays (muted, looped — gif-style) if the owner
 * supplied one, otherwise the images crossfade with a slow Ken Burns drift.
 *
 * Loading strategy (no flash of empty gradient): cover images load EAGERLY
 * with async decoding — they're small local assets, and lazy loading let
 * the palette gradient placeholder bleed back through during fast scrolls
 * (img at full opacity with no bitmap yet = transparent = gradient shows).
 * The placeholder is the FIRST child of the clip box and unmounts once the
 * first picture has decoded: anything left under a loaded picture shows
 * through its corner arcs, where the clip's anti-aliasing leaves partial
 * pixels — the palette gradient was doing exactly that, a bright halo inside
 * the ring at every corner of a dark picture.
 * The <video> element is
 * mounted persistently with preload="auto" while its card is on screen —
 * it buffers invisibly beneath the static image. It only fades in once it
 * reports canplaythrough; until then the images keep rendering (and keep
 * drifting), so hover never swaps to a not-yet-ready video. Un-hover pauses
 * and returns to the static frame.
 *
 * v1 note: when masterlists get heavy, gate mounting on an
 * IntersectionObserver (only preload media near the viewport).
 */
export function ShowcaseMedia({
  media,
  playing,
  drift = true,
  placeholder,
}: {
  media?: Showcase;
  playing: boolean;
  drift?: boolean;
  /** CSS background shown under the pictures until the first one has decoded. */
  placeholder?: string;
}) {
  const [frame, setFrame] = useState(0);
  const [videoReady, setVideoReady] = useState(false);
  const [ready, setReady] = useState(false);
  const firstRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // a cached picture is complete before any load event — and decode() settles
  // only once the bitmap can actually paint, so the placeholder never leaves
  // a dark frame behind it
  useEffect(() => {
    const im = firstRef.current;
    if (!im || !im.complete) return;
    const done = () => setReady(true);
    if (im.decode) im.decode().then(done, done);
    else done();
  }, [media]);

  // Settings → Appearance → Animated showcase media: off pins the first
  // frame everywhere (no crossfade, no Ken Burns, no hover video)
  const live = playing && animatedMediaOn();
  const hasVideo = !!media?.videos?.length;
  const videoOn = hasVideo && videoReady && live;

  // image crossfade — runs while playing, but a ready video takes over
  useEffect(() => {
    if (!live || videoOn || !media || media.images.length < 2) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % media.images.length), 1900);
    return () => clearInterval(t);
  }, [live, videoOn, media]);

  useEffect(() => {
    if (!live) setFrame(0);
  }, [live]);

  // play/pause the persistent (already-buffered) element
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (videoOn) {
      v.play().catch(() => undefined);
    } else {
      v.pause();
    }
  }, [videoOn]);

  if (!media || media.images.length === 0) return null;

  return (
    <>
      {/* kb (Ken Burns) runs ONLY while playing/hover. An at-rest transform
          animation promotes every banner to its own compositor layer — during
          fast scrolls those layers rasterize late and the palette gradient
          underneath leaks through as a colored "shadow" at the edges. Static
          at rest = media scrolls in the page's paint layer, can never lag. */}
      <div className={`vm-show-imgs${live && drift && !videoOn ? ' kb' : ''}`}>
        {!ready && placeholder && <span className="vm-show-ph" style={{ background: placeholder }} />}
        {media.images.map((src, i) => (
          <img
            key={src}
            ref={i === 0 ? firstRef : undefined}
            src={src}
            alt=""
            decoding="async"
            className={i === frame ? 'on' : ''}
            onLoad={
              i === 0
                ? (e) => {
                    const im = e.currentTarget;
                    if (im.decode) im.decode().then(() => setReady(true), () => setReady(true));
                    else setReady(true);
                  }
                : undefined
            }
          />
        ))}
      </div>
      {hasVideo && (
        <video
          ref={videoRef}
          className={`vm-show-video${videoOn ? ' on' : ''}`}
          src={media.videos![0]}
          muted
          loop
          playsInline
          preload="auto"
          onCanPlayThrough={() => setVideoReady(true)}
          onError={() => setVideoReady(false)}
        />
      )}
    </>
  );
}
