import { useRef, useState } from 'react';
import { Icon } from './Icon';
import { useHoverZoom } from '../hooks/useHoverZoom';

/**
 * Steam-style media strip on the server card: the selected image as a 16:9
 * banner (click → the lightbox viewer) over a 4-up thumbnail row. With more
 * than four images the fourth tile dims and carries "+N" — it opens the
 * viewer at the fifth instead of selecting. The selection is local state;
 * the card keys it per server so a new server always starts on its hero.
 * The hover zoom is tweened on the main thread (useHoverZoom), never a CSS
 * transition — see the hook for the demotion snap it avoids.
 */
export function ShowcaseGallery({
  images,
  fallback,
  label,
  onOpen,
}: {
  images: string[];
  /** CSS background for a server with no showcase (its palette gradient). */
  fallback: string;
  /** Region · relay chip, bottom-right of the banner. */
  label: string;
  onOpen: (index: number) => void;
}) {
  const [selected, setSelected] = useState(0);
  const bannerRef = useRef<HTMLButtonElement>(null);
  useHoverZoom(bannerRef);
  const hasMedia = images.length > 0;
  const thumbs = images.length > 4 ? images.slice(0, 4) : images;
  const more = images.length - 4;

  return (
    <div className="vm-gallery">
      <button
        ref={bannerRef}
        type="button"
        className="vm-gallery-banner"
        style={{ background: fallback }}
        disabled={!hasMedia}
        onClick={() => onOpen(selected)}
        aria-label={hasMedia ? `Open image ${selected + 1} in the viewer` : undefined}
        title={hasMedia ? 'View larger' : undefined}
      >
        {hasMedia && <img key={images[selected]} src={images[selected]} alt="" decoding="async" />}
        {label && <span>{label}</span>}
        {hasMedia && <Icon name="expand" size={16} className="vm-gallery-expand" />}
      </button>
      {images.length > 1 && (
        <div className="vm-gallery-thumbs" style={{ gridTemplateColumns: `repeat(${thumbs.length}, minmax(0, 1fr))` }}>
          {thumbs.map((src, i) => {
            const isMore = i === 3 && more > 0;
            return (
              <button
                key={src}
                type="button"
                className={`vm-gallery-thumb${i === selected ? ' on' : ''}${isMore ? ' more' : ''}`}
                aria-label={isMore ? `${more} more images` : `Show image ${i + 1}`}
                aria-pressed={!isMore && i === selected}
                onClick={() => (isMore ? onOpen(4) : setSelected(i))}
              >
                <img src={src} alt="" decoding="async" />
                {isMore && <b>+{more}</b>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
