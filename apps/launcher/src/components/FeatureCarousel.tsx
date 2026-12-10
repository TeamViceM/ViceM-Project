import { useEffect, useState } from 'react';
import type { GameServer } from '../types/server';
import { Icon } from './Icon';
import { JoinGlyph } from './JoinGlyph';
import { ShowcaseMedia } from './ShowcaseMedia';
import { paletteFor } from './ServerAvatar';
import { regionInfo } from '../data/regions';
import { track } from '../data/instrument';

export interface CarouselSlide {
  server: GameServer;
  label: string;
  reason?: string;
}

/**
 * The big front-page capsule (Steam's main carousel): auto-rotates hot
 * servers, pauses on hover, plays each slide's showcase media while active.
 * First slide is the player's Continue server when one exists.
 */
export function FeatureCarousel({
  slides,
  onOpen,
  onJoin,
}: {
  slides: CarouselSlide[];
  onOpen: (id: string) => void;
  onJoin: (server: GameServer) => void;
}) {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % slides.length), 6500);
    return () => clearInterval(t);
  }, [paused, slides.length]);

  useEffect(() => {
    track(`home.carousel.view.${slides[idx]?.server.id ?? 'none'}`);
  }, [idx, slides]);

  if (slides.length === 0) return null;
  // idx can lag a synchronous slide shrink (data tick) — clamp, don't crash
  const s = slides[Math.min(idx, slides.length - 1)].server;

  return (
    <div
      // vm-onart: the slides sit on cover media under a fixed dark scrim in
      // every theme — light themes keep the Vice palette inside (themes.css)
      className="vm-carousel vm-onart"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="vm-carousel-slides">
        {slides.map((slide, i) => {
          const sv = slide.server;
          const [a, b] = paletteFor(sv.id);
          return (
            <div key={sv.id} className={`vm-carousel-slide${i === idx ? ' on' : ''}`}>
              <ShowcaseMedia media={sv.showcase} playing={i === idx} placeholder={`linear-gradient(115deg, ${a}, ${b})`} />
              <div className="vm-carousel-scrim" />
              <div className="vm-carousel-body">
                <div className="vm-carousel-label">{slide.label}</div>
                <div className="vm-carousel-name">{sv.name}</div>
                <p className="vm-carousel-desc">{slide.reason ?? sv.description}</p>
                <div className="vm-carousel-meta">
                  {sv.rating && (
                    <span className={`vm-microlabel vm-microlabel-${sv.rating.label}`}>
                      {sv.rating.label}
                    </span>
                  )}
                  <span>{[`${sv.players}/${sv.maxPlayers} online`, sv.gamemode, regionInfo(sv.region)?.location ?? sv.region].filter(Boolean).join(' · ')}</span>
                </div>
                <div className="vm-carousel-actions">
                  <button
                    type="button"
                    className="vm-btn vm-btn-primary vm-joinhost vm-joinhost-solid"
                    onClick={() => onJoin(sv)}
                  >
                    <JoinGlyph /> Join
                  </button>
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-carousel-ghost"
                    onClick={() => onOpen(sv.id)}
                  >
                    View server
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {slides.length > 1 && (
        <>
          <button
            type="button"
            className="vm-carousel-arrow prev"
            aria-label="Previous"
            onClick={() => setIdx((i) => (i - 1 + slides.length) % slides.length)}
          >
            <Icon name="chevronRight" size={18} />
          </button>
          <button
            type="button"
            className="vm-carousel-arrow next"
            aria-label="Next"
            onClick={() => setIdx((i) => (i + 1) % slides.length)}
          >
            <Icon name="chevronRight" size={18} />
          </button>
          <div className="vm-carousel-dots">
            {slides.map((slide, i) => (
              <button
                key={slide.server.id}
                type="button"
                aria-label={`Show ${slide.server.name}`}
                className={`vm-carousel-dot${i === idx ? ' on' : ''}`}
                onClick={() => setIdx(i)}
              />
            ))}
          </div>
        </>
      )}

      {/* keeps `s` referenced for type-narrowing clarity in future edits */}
      <span data-active={s.id} hidden />
    </div>
  );
}
