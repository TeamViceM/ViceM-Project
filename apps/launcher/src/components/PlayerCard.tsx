import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { Player } from '../types/player';
import { ME, monthYear, usePlayer, type PlayerKey } from '../data/players';
import { useAchievements } from '../hooks/useAchievements';
import { useSessionCounts } from '../data/sessions';
import { serverById, serverName, useServer, useServerName } from '../data/serverCache';
import { usePresence } from '../data/presence';
import { useJoin } from '../hooks/useJoin';
import { Icon } from './Icon';
import { JoinGlyph } from './JoinGlyph';
import { PlayerAvatar } from './PlayerAvatar';
import { ServerAvatar, paletteFor } from './ServerAvatar';
import { ShowcaseMedia } from './ShowcaseMedia';
import { useProfileNav } from './ProfileNav';
import { useAnchored } from '../hooks/useAnchored';
import { isRefocus, useSurfaceClose } from '../hooks/useSurfaceClose';
import { loadSettings } from '../data/settings';
import { track } from '../data/instrument';
import { nextFloor, recordXp, serverLevel, useProgression, XP } from '../data/progression';
import { AvatarRing, LevelChip } from './Level';
import { HandleBadges, rolesOf } from './RoleBadge';

/** Hover opens after a beat — names are precise targets you don't cross by
 *  accident (the server peek keeps its 1.2s). */
export const CARD_DWELL_MS = 600;
/** Leaving either box closes shortly — unless the pointer reaches the other. */
export const CARD_CLOSE_GRACE_MS = 150;

/** What a handle knows about where it sits — the card prints it. */
export interface HandleContext {
  serverId?: string;
  hoursOnServer?: number;
}

interface HandleProps {
  player: PlayerKey;
  context?: HandleContext;
  /** An avatar tile in front of the text, this many px (owners on rows). */
  avatar?: number;
  className?: string;
  /** Instrumentation source: review | owner | going. */
  source: string;
  /** Told when the card closes (any way) — a surface that hosts handles
   *  (who's going) finishes itself with it. */
  onClose?: () => void;
}

/**
 * The one hover target for a player. A real button: focus shows the card,
 * Tab reaches its footer, Esc closes and refocuses, Enter (or a click) opens
 * the profile. Hover dwells 0.6s. While open the card IS the manual info
 * surface — server peeks yield to it (HoverCard.tsx's counter) — and the
 * world closes it: pointerdown elsewhere, Esc, any scroll. The card is a
 * portal: nothing nests a button inside a button, nothing contains it.
 */
export function PlayerHandle({ player, context, avatar, className = '', source, onClose }: HandleProps) {
  const rec = usePlayer(player);
  const { open: openProfile } = useProfileNav();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const clearTimers = useCallback(() => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current = [];
  }, []);
  const later = useCallback(
    (fn: () => void, ms: number) => {
      timers.current.push(window.setTimeout(fn, ms));
    },
    [clearTimers],
  );
  const hide = useCallback(() => {
    clearTimers();
    setOpen(false);
  }, [clearTimers]);
  const show = useCallback(() => {
    if (!loadSettings().playerCards) return; // the player card has its own switch (a click still opens the profile)
    if (isRefocus()) return; // Esc's refocus of this handle, not a new focus
    clearTimers();
    setOpen(true);
  }, [clearTimers]);
  const hideSoon = useCallback(() => {
    clearTimers();
    later(() => setOpen(false), CARD_CLOSE_GRACE_MS);
  }, [clearTimers, later]);
  // the callback through a ref: an inline arrow from the host would otherwise
  // re-run the effect below (and fire onClose) on every render
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    track(`player.card.open.${source}`);
    return () => {
      clearTimers();
      onCloseRef.current?.();
    };
  }, [open, source, clearTimers]);

  const remeasure = useSurfaceClose(open, btn, card, hide);
  const pos = useAnchored(btn, card, open, 6, remeasure);
  const go = () => {
    hide();
    track('player.card.profile');
    openProfile(rec.id, context?.serverId ? { serverId: context.serverId } : undefined);
  };

  return (
    <span
      className={`vm-player${className ? ` ${className}` : ''}`}
      onMouseEnter={() => {
        clearTimers();
        later(show, CARD_DWELL_MS);
      }}
      onMouseLeave={hideSoon}
    >
      <button
        type="button"
        className={`vm-player-handle${avatar ? ' with-ava' : ''}`}
        ref={btn}
        data-player={rec.id}
        aria-expanded={open}
        aria-label={open ? rec.handle : `${rec.handle} — view profile`}
        onFocus={show}
        onBlur={(e) => {
          if (!card.current?.contains(e.relatedTarget as Node | null)) hide();
        }}
        onClick={(e) => {
          e.stopPropagation(); // the row/card behind must not act
          go();
        }}
        onKeyDown={(e) => {
          // the card is portaled, so Tab would skip it — steer focus in (to
          // the first footer target: Join them when they're online)
          if (e.key !== 'Tab' || e.shiftKey || !open) return;
          e.preventDefault();
          card.current?.querySelector<HTMLButtonElement>('.vm-pc-actions button')?.focus();
        }}
      >
        {avatar ? <PlayerAvatar player={rec} size={avatar} /> : null}
        {rec.handle}
      </button>
      {open &&
        createPortal(
          <PlayerCard player={rec} context={context} cardRef={card} pos={pos} onMouseEnter={clearTimers} onMouseLeave={hideSoon} onOpen={go} onClose={hide} onBackToHandle={() => btn.current?.focus()} />,
          document.body,
        )}
    </span>
  );
}

function ServerChip({ id }: { id: string }) {
  return <span className="vm-chip">{useServerName(id)}</span>;
}

function RegularRow({ id, right }: { id: string; right: string }) {
  const name = useServerName(id);
  return (
    <div className="vm-pc-row vm-pc-regular">
      <ServerAvatar id={id} name={name} size={18} />
      <span>{name}</span>
      {right && <span>{right}</span>}
    </div>
  );
}

/**
 * The card — a vertical mini profile: the banner of the server they play most,
 * the ringed avatar over
 * its foot with the identity, the level and its bar, then the context line,
 * regulars, owns, their latest review, the footer. Interactive — unlike the
 * server peek, it takes the pointer.
 */
function PlayerCard({
  player,
  context,
  cardRef,
  pos,
  onMouseEnter,
  onMouseLeave,
  onOpen,
  onClose,
  onBackToHandle,
}: {
  player: Player;
  context?: HandleContext;
  cardRef: RefObject<HTMLDivElement>;
  pos: { left: number; top: number };
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onOpen: () => void;
  /** The card leaves on a join — the action is done, the surface is gone. */
  onClose: () => void;
  onBackToHandle: () => void;
}) {
  const ctxName = useServerName(context?.serverId ?? '');
  // the level: yours derived, theirs from the record (data/progression.ts) —
  // the ring, the plate and the bar read the same floor; theirs is an
  // estimate, and the words say so. The level HERE — yours by your actions on
  // this server, theirs by the hours their review says they have on it (an
  // hour there is about a session), nothing when the record is silent
  const progression = useProgression();
  const mine = player.id === ME;
  const floor = mine ? progression.floor : nextFloor(recordXp(player));
  const level = floor.level;
  const fraction = floor.next > floor.floor ? floor.into / (floor.next - floor.floor) : 0;
  const xp = mine ? progression.xp : recordXp(player);
  const hereLevel = mine
    ? context?.serverId
      ? progression.byServer.get(context.serverId)?.level
      : undefined
    : context && context.hoursOnServer !== undefined
      ? serverLevel(context.hoursOnServer * XP.join)
      : undefined;
  const since = player.memberSince ? `member since ${monthYear(player.memberSince)}` : '';
  const hours = player.hoursTotal !== undefined ? `${player.hoursTotal.toLocaleString()} hrs` : '';
  // achievements: yours derived, theirs from the record — a count in the meta
  const ach = useAchievements();
  const achCount = mine ? ach.earned.size : (player.earned?.length ?? 0);
  const achText = achCount > 0 ? `${achCount} ${achCount === 1 ? 'achievement' : 'achievements'}` : '';
  // 0 hours = unknown (your own reviews carry none) — print nothing, not "0 h"
  const hoursOn = (serverId: string) => {
    const h = player.reviews.find((r) => r.serverId === serverId)?.hours;
    return h ? h : undefined;
  };
  const latest = player.reviews[0];
  // presence: the live slice for this one player — the card is where a
  // stranger's "Online" is read, so it asks regardless of friendship
  const live = usePresence([player.id]).get(player.id);
  const onServer = useServerName(live?.serverId ?? '');
  const joinAction = useJoin('card');
  const joinThem = () => {
    const s = live?.serverId ? serverById(live.serverId) : undefined;
    if (s) joinAction(s);
    onClose();
  };
  // the banner: the server they play most — yours by sessions, theirs by the
  // record's regulars; none → the sunset
  const counts = useSessionCounts();
  const topId = useMemo(() => {
    if (!mine) return player.regulars[0];
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [mine, player.regulars, counts]);
  const top = useServer(topId ?? '');
  const [a, b] = paletteFor(topId ?? player.id);
  const grad = `linear-gradient(115deg, ${a}, ${b})`;
  const art = !!top?.showcase?.images.length;
  return (
    <div
      ref={cardRef}
      className="vm-player-card vm-onart"
      style={pos}
      role="dialog"
      aria-label={`${player.handle}'s card`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={(e) => e.stopPropagation()} // portaled: React still bubbles to the row behind
    >
      <div className="vm-pc-banner" style={art ? undefined : { background: grad }}>
        {art && <ShowcaseMedia media={top!.showcase} playing={false} placeholder={grad} />}
      </div>
      <div className="vm-pc-head">
        <AvatarRing level={level} fraction={fraction} size={56}>
          <PlayerAvatar player={player} size={56} />
        </AvatarRing>
        <div className="vm-pc-id">
          <div className="vm-pc-handle">
            {player.handle}
            <LevelChip level={level} />
            <HandleBadges roles={rolesOf(player)} badges={mine ? progression.badges : []} max={3} size={18} />
          </div>
          {/* the status line — Discord's row: a dot and where they are */}
          <div className={`vm-pc-status${live ? ' on' : ''}`}>
            <i className="vm-presence-dot" aria-hidden="true" />
            {live ? live.inGame && live.serverId ? <>On {onServer} · in game</> : live.inGame ? <>In game</> : <>On {onServer}</> : 'Offline'}
          </div>
          {(since || hours || achText) && <div className="vm-pc-meta">{[since, hours, achText].filter(Boolean).join(' · ')}</div>}
        </div>
      </div>
      {/* the level and its bar: the ring's fraction, in a line */}
      <div className="vm-pc-level">
        <div className="vm-pc-level-row">
          <span className="vm-pc-level-label">Level {level}</span>
          <span className="vm-pc-level-words">
            {mine ? '' : 'about '}
            {xp.toLocaleString()} XP · {floor.need.toLocaleString()} to level {level + 1}
          </span>
        </div>
        <div className="vm-lvl-bar vm-pc-level-bar" style={{ '--f': fraction } as CSSProperties}>
          <i />
        </div>
      </div>
      {(context?.hoursOnServer !== undefined || hereLevel !== undefined) && (
        <div className="vm-pc-context">
          {/* yours: the level here, the card already sits on that server's page; theirs: the hours their review says, and the level those hours mean */}
          {mine
            ? hereLevel !== undefined && `level ${hereLevel} here`
            : `${context?.hoursOnServer} hrs on ${ctxName}${hereLevel !== undefined ? ` · level ${hereLevel} there` : ''}`}
        </div>
      )}
      {player.owns.length > 0 && (
        <div className="vm-pc-owns">
          Owner of
          {player.owns.slice(0, 2).map((id) => (
            <ServerChip key={id} id={id} />
          ))}
        </div>
      )}
      {player.regulars.length > 0 && (
        <div className="vm-pc-sec">
          <div className="vm-pc-label">Regular on</div>
          {player.regulars.slice(0, 3).map((id) => (
            <RegularRow key={id} id={id} right={hoursOn(id) !== undefined ? `${hoursOn(id)} h` : ''} />
          ))}
        </div>
      )}
      {latest && (
        <blockquote className="vm-pc-review">
          <span className={`vm-cmt-verdict ${latest.up ? 'up' : 'down'}`}>
            <Icon name={latest.up ? 'thumbUp' : 'thumbDown'} size={12} />
            {latest.up ? 'Recommended' : 'Not recommended'}
          </span>
          <span className="vm-pc-review-server">{serverName(latest.serverId)}</span>
          <p>“{latest.text}”</p>
        </blockquote>
      )}
      {/* the footer is a bar of actions: Join them leads when they're online,
          View profile always — one path for the join (useJoin) */}
      <div className="vm-pc-actions">
        {live?.serverId && (
          <button
            type="button"
            className="vm-btn vm-btn-primary vm-pc-join"
            onClick={joinThem}
            onKeyDown={(e) => {
              if (e.key === 'Tab' && e.shiftKey) {
                e.preventDefault();
                onBackToHandle();
              }
            }}
          >
            <JoinGlyph /> Join them
          </button>
        )}
        <button
          type="button"
          className="vm-pc-foot"
          onClick={onOpen}
          onKeyDown={(e) => {
            // back to the handle from the FIRST target only — with Join them
            // present, Shift+Tab here goes to it (native order)
            if (e.key === 'Tab' && e.shiftKey && !live) {
              e.preventDefault();
              onBackToHandle();
            }
          }}
        >
          View profile
          <Icon name="chevronRight" size={12} />
        </button>
      </div>
    </div>
  );
}
