import { useMemo } from 'react';
import type { GameServer } from '../types/server';
import { useFriends } from '../data/friends';
import { usePresence } from '../data/presence';
import { usePlayer } from '../data/players';
import { serverById, useServers } from '../data/serverCache';
import { CursorTip } from './CursorTip';
import { PlayerAvatar } from './PlayerAvatar';
import { ServerAvatar } from './ServerAvatar';
import { openServerMenu } from './ServerMenu';
import { track } from '../data/instrument';

/**
 * "Friends online" — the rail's first block: live presence outranks "You're
 * going". One row per server that has a friend on it right now, most friends
 * first (names when the counts tie): the server's tile, name and host, a pile
 * of the friends' tiles (≤ 3, each named by the cursor tip, each online — so
 * each wears the dot), the one friend's handle or "N friends", "in game" when
 * ViceM's plugin is alive in their game (the presence grammar: On <server> ·
 * in game — the server owns line one, so the meta says the rest), and a Join
 * cap through Home's confirm like every rail join. The row opens the server;
 * right-click is the server menu. Hidden when nobody's on. Carries data-flip
 * so the rail glides under it (Home toggles through withSmoothUpdate).
 */
export function FriendsRail({ onJoin, onOpen }: { onJoin: (s: GameServer) => void; onOpen: (id: string) => void }) {
  const friends = useFriends();
  const presence = usePresence([...friends]);
  useServers(); // subscribe: names and records come from the cache
  const rows = useMemo(() => {
    const by = new Map<string, string[]>();
    for (const [id, p] of presence) {
      if (!p.serverId || !friends.has(id) || !serverById(p.serverId)) continue;
      by.set(p.serverId, [...(by.get(p.serverId) ?? []), id]);
    }
    return [...by]
      .map(([serverId, ids]) => ({ server: serverById(serverId)!, ids: [...ids].sort(), inGame: ids.filter((id) => presence.get(id)?.inGame).length }))
      .sort((a, b) => b.ids.length - a.ids.length || a.server.name.localeCompare(b.server.name));
  }, [presence, friends]);
  if (rows.length === 0) return null;
  return (
    <div className="vm-friends" data-flip="friends-block">
      <div className="vm-section-head">
        <h2 className="vm-section-title">Friends online</h2>
      </div>
      <div className="vm-rail-list">
        {rows.map(({ server, ids, inGame }) => (
          <button
            key={server.id}
            type="button"
            className="vm-srv-card vm-friends-row"
            onClick={() => {
              track('friends.open');
              onOpen(server.id);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              openServerMenu(server, e.clientX, e.clientY);
            }}
          >
            <ServerAvatar id={server.id} name={server.name} size={26} />
            {/* two lines: the server's name owns the first (the row's
                identity — it never truncates); the pile, the count and the
                cap share the second */}
            <div className="vm-srv-card-body">
              <div className="vm-srv-card-name">{server.name}</div>
            </div>
            <div className="vm-friends-meta">
              <span className="vm-pile vm-friends-pile" aria-hidden="true">
                {ids.slice(0, 3).map((id, i) => (
                  <FriendFace key={id} id={id} z={Math.min(ids.length, 3) - i} />
                ))}
              </span>
              <span className="vm-srv-card-meta">
                {/* in game takes the host's place: the live fact over an address
                    the row's own server page carries — and it never truncates */}
                {ids.length === 1 ? <FriendName id={ids[0]} /> : `${ids.length} friends`} · {inGame > 0 ? (inGame === ids.length ? 'in game' : `${inGame} in game`) : server.host}
              </span>
            </div>
            {/* the live event's Join, not the ghost: a clean primary cap, no
                glyph — the row already says who and where */}
            <span
              role="button"
              tabIndex={0}
              className="vm-btn vm-btn-primary vm-friends-join"
              onClick={(e) => {
                e.stopPropagation();
                onJoin(server);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                e.stopPropagation();
                onJoin(server);
              }}
            >
              Join
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A friend's tile in the row's pile — its record resolves through usePlayer,
 *  its name rides the cursor tip, the presence dot says it is live. */
function FriendFace({ id, z }: { id: string; z: number }) {
  const p = usePlayer(id);
  return (
    <CursorTip label={p.handle} playerId={id} className="vm-pile-face" style={{ zIndex: z }}>
      {/* 20px like the strip's pile: whole device px at the 125% zoom (18 is 22.5) */}
      <PlayerAvatar player={p} size={20} className="vm-on" />
    </CursorTip>
  );
}

function FriendName({ id }: { id: string }) {
  const p = usePlayer(id);
  return <>{p.handle}</>;
}
