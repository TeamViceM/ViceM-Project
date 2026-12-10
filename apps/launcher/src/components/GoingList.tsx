import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ServerEvent } from '../types/server';
import type { PlayerRef } from '../types/player';
import { ME, goingOrder } from '../data/players';
import { useFriends } from '../data/friends';
import { usePresence } from '../data/presence';
import { CARD_CLOSE_GRACE_MS, CARD_DWELL_MS, PlayerHandle } from './PlayerCard';
import { CursorTip } from './CursorTip';
import { PlayerAvatar } from './PlayerAvatar';
import { useAnchored } from '../hooks/useAnchored';
import { isRefocus, useSurfaceClose } from '../hooks/useSurfaceClose';
import { track } from '../data/instrument';

/**
 * Who's going: the count — with its pile, the list's first faces under a
 * cursor tip naming each — is the trigger: dwell, focus or tap opens the
 * list, whatever the info-cards setting says (a control, not a peek). The
 * list leads with you (once you're going) and a FRIENDS section, then
 * everyone else behind "View all · N others", expanded in place; with no
 * friend going the others ARE the list, so they show at once. Either way the
 * rows are the wire's names, the rest as "+N more". Each row is a
 * PlayerHandle, so its card opens beside the list; the list and the cards
 * are one surface: leaving the list onto a card does not close it, and a
 * card closing off-list closes the list. While open it is the manual info
 * surface — the strip card's own peek yields. Portaled like the card:
 * nothing interactive ends up nested inside the strip's <button>.
 */
export function GoingList({ event, count, mine, pileSize = 20 }: { event: ServerEvent; count: number; mine: boolean; pileSize?: number }) {
  const friends = useFriends();
  const order = goingOrder(event, mine, friends);
  const faces: PlayerRef[] = order.slice(0, 3);
  const mates = order.filter((p) => p.id !== ME && friends.has(p.id));
  const others = order.filter((p) => p.id !== ME && !friends.has(p.id));
  // who's online right now wears the dot — on their row tile and on their
  // face in the pile (one batched ask for everyone in the order)
  const presence = usePresence(order.map((p) => p.id));
  // in the menus there is no server — in-game alone is still online
  const online = (p: PlayerRef) => !!(presence.get(p.id)?.serverId || presence.get(p.id)?.inGame);

  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const trig = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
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
  // a closed list is a folded one: the next open starts at Friends
  useEffect(() => {
    if (!open) setAll(false);
  }, [open]);
  const show = useCallback(() => {
    if (isRefocus()) return; // Esc's refocus of the trigger, not a new focus
    clearTimers();
    track('going.open');
    setOpen(true);
  }, [clearTimers]);
  const hideSoon = useCallback(() => {
    clearTimers();
    later(() => setOpen(false), CARD_CLOSE_GRACE_MS);
  }, [clearTimers, later]);

  const remeasure = useSurfaceClose(open, trig, list, hide);
  const pos = useAnchored(trig, list, open, 6, remeasure);

  // nobody on the wire and you're not going: a plain count, no trigger
  if ((event.goingPlayers ?? []).length === 0 && !mine) return <span className="vm-ev-going">{count.toLocaleString()} going</span>;

  // rows the wire can name: you, your friends, and the others once "View
  // all" is open (or at once, when no friend is going); the rest is +N
  const othersShown = all || mates.length === 0;
  const more = count - (mine ? 1 : 0) - mates.length - (othersShown ? others.length : 0);
  const hidden = count - (mine ? 1 : 0) - mates.length; // what "View all" stands for
  const row = (p: PlayerRef, you = false) => (
    <div key={p.id} className="vm-who-row">
      <PlayerAvatar player={p} size={18} className={online(p) ? 'vm-on' : undefined} />
      <PlayerHandle player={p} source="going" onClose={() => void (list.current?.matches(':hover') || hide())} />
      {you && <span className="vm-who-you">you</span>}
    </div>
  );

  return (
    <span
      className="vm-who"
      onMouseEnter={() => {
        clearTimers();
        later(show, CARD_DWELL_MS);
      }}
      onMouseLeave={hideSoon}
    >
      <span
        ref={trig}
        role="button"
        tabIndex={0}
        className="vm-ev-going vm-who-trigger"
        aria-expanded={open}
        aria-label={`Who's going — ${count}`}
        onFocus={show}
        onBlur={(e) => {
          if (!list.current?.contains(e.relatedTarget as Node | null)) hide();
        }}
        onClick={(e) => {
          e.stopPropagation(); // the card behind opens the server otherwise
          if (open) hide();
          else show();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          if (open) hide();
          else show();
        }}
      >
        {/* the pile: the list's first faces, you first, then friends. The
            third folds and then the whole pile on a narrow card (a container
            query on the foot) — the count always fits, the faces are the
            garnish. A face is 20px: resting on one names it at the pointer */}
        {faces.length > 0 && (
          <span className="vm-pile" aria-hidden="true">
            {faces.map((p, i) => (
              <CursorTip key={p.id} label={p.handle} playerId={p.id} className="vm-pile-face" style={{ zIndex: faces.length - i }}>
                <PlayerAvatar player={p} size={pileSize} className={online(p) ? 'vm-on' : undefined} />
              </CursorTip>
            ))}
          </span>
        )}
        <span className="vm-ev-count">{count.toLocaleString()} going</span>
      </span>
      {open &&
        createPortal(
          <div
            ref={list}
            className="vm-who-list"
            style={pos}
            role="dialog"
            aria-label="Who's going"
            onMouseEnter={clearTimers}
            onMouseLeave={(e) => {
              // onto a row's card: one surface — the card's own leave finishes it
              if ((e.relatedTarget as Element | null)?.closest?.('.vm-player-card')) return;
              hideSoon();
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="vm-pc-label">Who's going</div>
            {mine && row(order[0], true)}
            {mates.length > 0 ? (
              <>
                <div className="vm-who-sec">Friends</div>
                {mates.map((p) => row(p))}
                {othersShown ? (
                  <>
                    <div className="vm-who-sec">Everyone else</div>
                    {others.map((p) => row(p))}
                    {more > 0 && <div className="vm-who-more">+{more.toLocaleString()} more</div>}
                    <button type="button" className="vm-link vm-who-all" onClick={() => setAll(false)}>
                      Show less
                    </button>
                  </>
                ) : (
                  hidden > 0 && (
                    <button type="button" className="vm-link vm-who-all" onClick={() => setAll(true)}>
                      View all · {hidden.toLocaleString()} {hidden === 1 ? 'other' : 'others'}
                    </button>
                  )
                )}
              </>
            ) : (
              <>
                <div className="vm-who-sec none">No friends going yet</div>
                {others.map((p) => row(p))}
                {more > 0 && <div className="vm-who-more">+{more.toLocaleString()} more</div>}
              </>
            )}
          </div>,
          document.body,
        )}
    </span>
  );
}
