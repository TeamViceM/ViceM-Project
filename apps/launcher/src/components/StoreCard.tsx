import { useState } from 'react';
import type { GameServer } from '../types/server';
import { surgeOf, SURGE_CHIP_MIN } from '../data/showcase';
import { paletteFor } from './ServerAvatar';
import { ShowcaseMedia } from './ShowcaseMedia';
import { useDwellHover } from './HoverCard';
import { Icon } from './Icon';
import { JoinGlyph } from './JoinGlyph';
import { openServerMenu } from './ServerMenu';
import { isUnmeasured } from '../data/dataSource';

/**
 * Steam capsule-grid card: full-bleed cover media, identity (name + live
 * players) bottom-right on a scrim — the price-tag position — rating as a
 * corner ribbon top-left, and a hover overlay carrying the enrichment
 * (description, tags, facts). One card grammar everywhere; `lg` is the
 * featured variant with bigger type and an engagement line.
 */

interface StoreCardProps {
  server: GameServer;
  variant?: 'md' | 'lg';
  /** Editorial label rendered as the fancy ribbon (e.g. "staff pick"). */
  pick?: string;
  /** Rank numeral rendered over the art (ranked shelves). */
  rank?: number;
  /** Square tile shape (compact grids). */
  square?: boolean;
  /** FLIP identity for this card (unique per document) — lets tier moves /
   *  re-sorts glide instead of snap (see data/smooth.ts). */
  vt?: string;
  /** Quick-join affordance — hover cap button, connects without navigating. */
  onJoin?: (server: GameServer) => void;
  onClick: () => void;
}

export function StoreCard({
  server: s,
  variant = 'md',
  pick,
  rank,
  square,
  vt,
  onJoin,
  onClick,
}: StoreCardProps) {
  const [a, b] = paletteFor(s.id);
  const [hover, setHover] = useState(false);
  const dwell = useDwellHover();
  const lg = variant === 'lg';

  const factTags: string[] = [];
  if (s.facts.whitelist) factTags.push('whitelist');
  if (s.facts.micRequired) factTags.push('mic');
  // dedupe — owners also put facts in their tags; "whitelist whitelist" happened
  const tags = [...new Set([...s.tags, ...factTags])].slice(0, 4);

  return (
    <>
      {dwell.node}
      <button
        type="button"
        // vm-onart: identity, ribbon and hover layer sit on cover media under
        // fixed dark scrims — light themes keep the Vice palette inside
        className={`vm-cover-card vm-onart${lg ? ' lg' : ''}${square ? ' sq' : ''}`}
        data-flip={vt}
        onClick={() => {
          dwell.leave();
          onClick();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          dwell.leave(); // the peek and the menu must never stack
          openServerMenu(s, e.clientX, e.clientY);
        }}
        onMouseEnter={(e) => {
          setHover(true);
          dwell.enter(s)(e);
        }}
        onMouseMove={dwell.move(s)}
        onMouseLeave={() => {
          setHover(false);
          dwell.leave();
        }}
      >
      {/* the palette gradient is the loading bed under the art — ShowcaseMedia
          owns it and drops it once the first picture decoded; it stays on the
          wrapper only for a server with no art at all */}
      <div className="vm-cover-media" style={s.showcase?.images?.length ? undefined : { background: `linear-gradient(115deg, ${a}, ${b})` }}>
        <ShowcaseMedia media={s.showcase} playing={hover} placeholder={`linear-gradient(115deg, ${a}, ${b})`} />
      </div>

      {/* ribbons — pick (fancy) outranks the rating ribbon */}
      <div className="vm-cover-ribbons">
        {pick && (
          <span className="vm-ribbon vm-ribbon-pick">
            <Icon name="star" size={10} />
            <span>{pick}</span>
          </span>
        )}
        {s.rating && <span className={`vm-ribbon vm-ribbon-${s.rating.label}`}>{s.rating.label}</span>}
        {s.players >= s.maxPlayers && <span className="vm-ribbon vm-ribbon-full">full</span>}
      </div>

      {s.region && <span className="vm-cover-region">{s.region}</span>}
      {rank !== undefined && <span className="vm-cover-rank">{rank}</span>}

      {/* hover enrichment — the "5 facts" hover-card layer */}
      <div className={`vm-cover-info${hover ? ' on' : ''}`}>
        <p className="vm-cover-desc">{s.description}</p>
        <div className="vm-cover-tags">
          {tags.map((t) => (
            <span key={t} className="vm-cover-tag">
              {t}
            </span>
          ))}
        </div>
        <div className="vm-cover-meta">
          {s.gamemode} · {s.language.toUpperCase()}
          {isUnmeasured(s.id) ? ' · new' : ` · ${s.ping} ms${lg ? ` · ${(s.hoursPlayed30d / 1000).toFixed(1)}k hrs · ${s.uptime30d.toFixed(1)}% uptime` : ''}`}
        </div>
      </div>

      {/* persistent identity — bottom right, price-tag position */}
      <div className="vm-cover-id">
        <span className="vm-cover-name">{s.name}</span>
        <span className="vm-cover-players">
          <i className="vm-dot-live" />
          {s.players}
          <em>/{s.maxPlayers} online</em>
          {surgeOf(s) >= SURGE_CHIP_MIN && (
            <span className="vm-cover-surge" title={`gained ${surgeOf(s)} players just now`}>
              ▲{surgeOf(s)}
            </span>
          )}
        </span>
        {lg && <span className="vm-cover-sub">{regionLabel(s)}</span>}
      </div>

      {/* quick-join — bottom-left mirror of the identity block, appears on
          hover. A span with role=button because the card root is a <button>
          and HTML forbids nesting interactive elements. */}
      {onJoin && (
        <span
          role="button"
          tabIndex={0}
          className="vm-cover-play vm-joinhost"
          title={`Join ${s.name} now`}
          onClick={(e) => {
            e.stopPropagation();
            onJoin(s);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              onJoin(s);
            }
          }}
        >
          <JoinGlyph />
        </span>
      )}
    </button>
    </>
  );
}

function regionLabel(s: GameServer): string {
  return s.version.startsWith('0.') ? 'early build' : `v${s.version} · updated ${s.updatedAt.slice(5, 10).replace('-', '/')}`;
}
