import { useEffect, useMemo, type CSSProperties } from 'react';
import type { GameServer } from '../types/server';
import type { PlayerReview } from '../types/player';
import type { Presence } from '../types/presence';
import { ME, monthYear, useMe, usePlayer } from '../data/players';
import { usePlayedMap, useSessionCounts } from '../data/sessions';
import { fmtWhen, upcoming, useNow, useRsvps } from '../data/events';
import { useBumps } from '../data/bumps';
import { removeFriend, requestFriend, useFriends } from '../data/friends';
import { usePresence } from '../data/presence';
import { useServer, useServerName, useServers } from '../data/serverCache';
import { dataSource } from '../data/dataSource';
import { useAttended } from '../data/attended';
import { activityOf } from '../data/activity';
import { relWhen } from '../components/ServerAbout';
import { Icon } from '../components/Icon';
import { ServerAvatar, paletteFor } from '../components/ServerAvatar';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PlayerHandle } from '../components/PlayerCard';
import { RsvpButton } from '../components/EventStrip';
import { BumpButton } from '../components/Bumps';
import { ShowcaseMedia } from '../components/ShowcaseMedia';
import { useToast } from '../components/Toast';
import { useBumpActions, type BumpActions } from '../hooks/useBumpActions';
import { useJoin } from '../hooks/useJoin';
import { JoinGlyph } from '../components/JoinGlyph';
import { track } from '../data/instrument';
import { LAUNCHER, scopeOf, type AchievementHit } from '../data/achievements';
import { useAchievements } from '../hooks/useAchievements';
import { AchievementTile } from '../components/AchievementTile';
import { BadgeCase } from '../components/BadgeCase';
import { AvatarRing } from '../components/Level';
import { HandleBadges, rolesOf } from '../components/RoleBadge';
import { ActivityFeed } from '../components/ActivityFeed';
import { usePosts } from '../data/posts';
import { nextFloor, recordXp, serverFraction, serverNext, useProgression, XP } from '../data/progression';

export interface ProfileBack {
  /** The server you came from — "Leonida Life"; absent → plain Back. */
  label?: string;
}

interface Props {
  /** 'me' or a roster id. */
  id: string;
  back?: ProfileBack;
  onBack: () => void;
  /** Settings → the Profile card. */
  onEdit: () => void;
  /** The empty state's way out. */
  onBrowse: () => void;
  onOpenServer: (id: string) => void;
}

/** A stat strip tile. */
interface Stat {
  n: number | string;
  label: string;
}

/**
 * The profile page — yours or anyone's, one component, laid out as the DECK:
 * a full-bleed hero with the
 * top server's cover, the identity on it and the level at its right end; the
 * XP bar as the hero's foot; a strip of stat tiles; then two columns divided
 * by a hairline — the record left (the badge case, achievements, servers,
 * going, bumps, reviews), the person right (friends, the dated feed). Yours shows
 * the derived numbers and the four lists, each hidden when empty; someone
 * else's is read-only: Regular on, Owner of, their visible reviews, their
 * posts — no bumps or RSVPs (not public, and the mock does not track theirs).
 * Rows carry data-flip, so a join re-sorts "Your servers" with the glide.
 */
export default function Profile({ id, back, onBack, onEdit, onBrowse, onOpenServer }: Props) {
  const me = useMe();
  const other = usePlayer(id);
  const mine = id === ME;
  const player = mine ? me : other;
  const counts = useSessionCounts();
  const played = usePlayedMap();
  const { rsvps, setGoing } = useRsvps();
  const bumps = useBumps();
  const attended = useAttended();
  const bumpActions = useBumpActions('profile.bumps');
  const joinAction = useJoin('profile');
  const now = useNow(30_000);
  const servers = useServers();

  // reached from a card before any page polled: make sure the seam has served
  // a list once so names resolve
  useEffect(() => {
    dataSource.listServers().catch(() => undefined);
  }, []);
  // `.vm-content` keeps its scroll offset across page switches, and this
  // page can be taller than the viewport (a long history): arriving starts
  // at its top — the Announcements idiom
  useEffect(() => {
    document.querySelector('.vm-content')?.scrollTo({ top: 0 });
  }, []);

  const rows = mine
    ? Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .map(([sid, n]) => ({ id: sid, n }))
    : player.regulars.map((sid) => ({ id: sid, n: 0 }));
  const going = mine
    ? upcoming(servers, now).filter((x) => rsvps[x.event.id]).sort((a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt))
    : [];
  const myBumps = mine ? Object.keys(bumps) : [];
  // friends: the store's ids; presence for all of them at once (one batched
  // ask), online first, then by id
  const friends = useFriends();
  const friendIds = [...friends];
  const friendPresence = usePresence(friendIds);
  const online = (id: string) => !!(friendPresence.get(id)?.serverId || friendPresence.get(id)?.inGame);
  const friendRows = [...friendIds].sort((a, b) => Number(online(b)) - Number(online(a)) || a.localeCompare(b));
  // achievements: yours derived, theirs from the record — everything earned
  // grouped by scope, with how many each scope holds
  const ach = useAchievements();
  const earnedIds = mine ? [...ach.earned] : (player.earned ?? []);
  const achLookup = (id: string): AchievementHit | undefined => ach.all.get(id);
  // the level: yours derived with the badge case, theirs from the record —
  // the hero's plate and bar either way, the badge case only for you
  const progression = useProgression();
  const record = nextFloor(recordXp(player));
  const level = mine ? progression.floor.level : record.level;
  const floor = mine ? progression.floor : record;
  const fraction = floor.next > floor.floor ? floor.into / (floor.next - floor.floor) : 0;
  const xp = mine ? progression.xp : recordXp(player);
  // roles: the record's plus Creator from owning a server; posts: yours from the
  // store, theirs from the record
  const roles = rolesOf(player);
  const posts = usePosts(player.id);
  // the feed: yours is the dated merge over the stores; theirs is their posts
  const activity = useMemo(
    () => (mine ? activityOf({ posts, played, reviews: me.reviews, bumps, rsvps, attended }) : activityOf({ posts })),
    [mine, posts, played, me.reviews, bumps, rsvps, attended],
  );
  const reviewOf = useMemo(() => new Map(mine ? me.reviews.map((r) => [`${r.serverId}:${r.commentId}`, r] as const) : []), [mine, me.reviews]);
  const achGroups = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const id of earnedIds) groups.set(scopeOf(id), [...(groups.get(scopeOf(id)) ?? []), id]);
    return [...groups];
  }, [earnedIds]);
  const hoursOn = (sid: string) => player.reviews.find((r) => r.serverId === sid)?.hours;
  const openRow = (key: 'profile.server' | 'profile.event') => (serverId: string) => {
    track(key);
    onOpenServer(serverId);
  };

  // the banner's server: the one you have played most (ties by the latest
  // join); theirs, the one they are a regular of first. None → the sunset.
  const topId = useMemo(() => {
    if (!mine) return player.regulars[0];
    const first = Object.entries(counts).sort((a, b) => b[1] - a[1] || (played[b[0]] ?? '').localeCompare(played[a[0]] ?? ''))[0];
    return first?.[0];
  }, [mine, player.regulars, counts, played]);
  const banner = useServer(topId ?? '');
  const [ba, bb] = paletteFor(topId ?? player.id);
  const bannerGrad = `linear-gradient(115deg, ${ba}, ${bb})`;
  const bannerArt = !!banner?.showcase?.images.length;

  const stats: Stat[] = mine
    ? [
        { n: me.stats.sessions, label: me.stats.sessions === 1 ? 'Session' : 'Sessions' },
        { n: me.stats.servers, label: me.stats.servers === 1 ? 'Server' : 'Servers' },
        { n: progression.xp.toLocaleString(), label: 'XP' },
        { n: progression.badges.filter((b) => b.level > 0).length, label: 'Badges' },
        { n: me.stats.reviews, label: me.stats.reviews === 1 ? 'Review' : 'Reviews' },
        { n: me.stats.going, label: 'Going' },
      ]
    : [
        { n: (player.hoursTotal ?? 0).toLocaleString(), label: 'Hours' },
        { n: player.regulars.length, label: player.regulars.length === 1 ? 'Server' : 'Servers' },
        { n: level, label: 'Level' },
        { n: earnedIds.length, label: earnedIds.length === 1 ? 'Achievement' : 'Achievements' },
        { n: player.reviews.length, label: player.reviews.length === 1 ? 'Review' : 'Reviews' },
        { n: posts.length, label: posts.length === 1 ? 'Post' : 'Posts' },
      ];
  const levelWords = mine ? `${xp.toLocaleString()} XP · ${floor.need.toLocaleString()} to level ${level + 1}` : `about ${xp.toLocaleString()} XP · ${floor.need.toLocaleString()} to level ${level + 1}`;

  return (
    // a flowing page in the content scroller, like Home and Servers — NOT
    // vm-page-fill: that pins the box to the viewport for two-pane pages
    // whose body pane scrolls on its own, and with no such pane here a long
    // profile overflowed the box without ever extending the scroller
    <div className="vm-page vm-page-wide vm-profile">
      {/* the hero: the top server's cover under a scrim, the identity at its
          foot, the level at the right end, the XP bar as its bottom edge */}
      <header className="vm-profile-head vm-deck-hero vm-onart">
        <div className="vm-deck-art" style={bannerArt ? undefined : { background: bannerGrad }}>
          {bannerArt && <ShowcaseMedia media={banner!.showcase} playing={false} placeholder={bannerGrad} />}
        </div>
        <button
          type="button"
          className="vm-link vm-back vm-deck-back"
          onClick={() => {
            track('profile.back');
            onBack();
          }}
        >
          <Icon name="chevronLeft" size={12} /> {back?.label ?? 'Back'}
        </button>
        <div className="vm-deck-id">
          <AvatarRing level={level} fraction={fraction} size={72}>
            <PlayerAvatar player={player} size={72} />
          </AvatarRing>
          <div className="vm-profile-id">
            <div className="vm-profile-handle">
              <h1>{player.handle}</h1>
              <HandleBadges roles={roles} badges={mine ? progression.badges : []} max={4} size={26} roleHeight={22} />
              {mine ? (
                <button type="button" className="vm-link vm-profile-edit" onClick={onEdit}>
                  edit
                </button>
              ) : (
                <FriendAction id={player.id} handle={player.handle} />
              )}
            </div>
            <div className="vm-profile-meta">
              {roles.includes('staff') ? 'Staff · ' : ''}
              {roles.includes('creator') ? 'Creator · ' : ''}
              member since {monthYear(player.memberSince)}
              {!mine && player.hoursTotal !== undefined ? ` · ${player.hoursTotal.toLocaleString()} hrs` : ''}
            </div>
            {mine && (
              <div className="vm-profile-stats">
                <span>
                  <b>{me.stats.sessions}</b> {me.stats.sessions === 1 ? 'session' : 'sessions'}
                </span>
                <span>
                  <b>{me.stats.servers}</b> {me.stats.servers === 1 ? 'server' : 'servers'}
                </span>
                <span>
                  <b>{me.stats.reviews}</b> {me.stats.reviews === 1 ? 'review' : 'reviews'}
                </span>
                <span>
                  <b>{me.stats.bumps}</b> {me.stats.bumps === 1 ? 'bump' : 'bumps'}
                </span>
                <span>
                  <b>{me.stats.going}</b> going
                </span>
                <span>
                  <b>{me.stats.friends}</b> {me.stats.friends === 1 ? 'friend' : 'friends'}
                </span>
              </div>
            )}
          </div>
        </div>
        <div className="vm-profile-level">
          <div className="vm-deck-level-label">Level</div>
          <div className="vm-deck-level-n">{level}</div>
          <div className="vm-profile-level-words">{levelWords}</div>
        </div>
        <div
          className="vm-deck-xp"
          style={{ '--f': fraction } as CSSProperties}
          role="progressbar"
          aria-label={`Level ${level} · ${levelWords}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(fraction * 100)}
        >
          <i />
        </div>
      </header>
      {/* the numbers, big: a strip of tiles */}
      <div className="vm-deck-stats">
        {stats.map((s) => (
          <div key={s.label} className="vm-stat">
            <b>{s.n}</b>
            <span>{s.label}</span>
          </div>
        ))}
      </div>
      {/* the columns: the record left, the person right — a hairline between,
          each stacking on its own; empty ones absent */}
      <div className="vm-profile-grid vm-deck-body">
        <div className="vm-profile-col">
          {/* the rank first, then the record */}
          {mine && <BadgeCase badges={progression.badges} roles={roles} byServer={progression.byServer} onOpenServer={openRow('profile.server')} />}
          {earnedIds.length > 0 && (
            <section className="vm-profile-sec vm-profile-panel vm-profile-achievements">
              <h3 className="vm-detail-label">
                Achievements <span className="vm-profile-panel-count">{earnedIds.length} of {ach.all.size} earned</span>
              </h3>
              <div className="vm-lvl-bar vm-ach-bar" style={{ '--f': ach.all.size ? earnedIds.length / ach.all.size : 0 } as CSSProperties}>
                <i />
              </div>
              {achGroups.map(([scope, ids]) => (
                <AchievementGroup key={scope} scope={scope} ids={ids} lookup={achLookup} total={[...ach.all.values()].filter((h) => (h.server ? h.server.id : LAUNCHER) === scope).length} />
              ))}
            </section>
          )}
          <section className="vm-profile-sec vm-profile-panel vm-profile-servers">
            <h3 className="vm-detail-label">{mine ? 'Your servers' : 'Regular on'}</h3>
            {rows.length === 0 ? (
              <div className="vm-profile-panel-empty">
                <p className="vm-detail-desc">No servers yet — sessions, reviews and bumps land here.</p>
                <button type="button" className="vm-link" onClick={onBrowse}>
                  Browse servers
                </button>
              </div>
            ) : (
              <div className="vm-profile-rows">
                {rows.map(({ id: sid, n }) => (
                  <ServerRow key={sid} id={sid} mine={mine} sessions={n} last={played[sid]} hours={hoursOn(sid)} xp={mine ? progression.byServer.get(sid)?.xp ?? 0 : (hoursOn(sid) ?? 0) * XP.join} onOpen={() => openRow('profile.server')(sid)} onJoin={joinAction} />
                ))}
              </div>
            )}
          </section>
          {mine && going.length > 0 && (
            <section className="vm-profile-sec vm-profile-panel vm-profile-going">
              <h3 className="vm-detail-label">You're going</h3>
              <div className="vm-profile-rows">
                {going.map(({ server, event }) => (
                  <div
                    key={event.id}
                    className="vm-p-row vm-profile-going-row"
                    role="button"
                    tabIndex={0}
                    data-flip={`profile-going-${event.id}`}
                    onClick={() => openRow('profile.event')(server.id)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return;
                      e.preventDefault();
                      openRow('profile.event')(server.id);
                    }}
                  >
                    <ServerAvatar id={server.id} name={server.name} size={24} />
                    <div className="vm-p-row-body">
                      <div className="vm-p-row-name">{event.title}</div>
                      <div className="vm-p-row-meta">
                        {fmtWhen(event, now).text} · {server.name}
                      </div>
                    </div>
                    <RsvpButton mine live={fmtWhen(event, now).state === 'live'} onToggle={() => setGoing(event.id, false, 'profile')} onJoin={() => joinAction(server)} />
                  </div>
                ))}
              </div>
            </section>
          )}
          {mine && myBumps.length > 0 && (
            <section className="vm-profile-sec vm-profile-panel vm-profile-bumps">
              <h3 className="vm-detail-label">Your bumps</h3>
              <div className="vm-profile-rows">
                {myBumps.map((sid) => (
                  <BumpRow key={sid} id={sid} actions={bumpActions} onOpen={() => openRow('profile.server')(sid)} />
                ))}
              </div>
            </section>
          )}
          {!mine && player.owns.length > 0 && (
            <section className="vm-profile-sec vm-profile-panel vm-profile-owns">
              <h3 className="vm-detail-label">Owner of</h3>
              <div className="vm-detail-chips">
                {player.owns.map((sid) => (
                  <OwnerChip key={sid} id={sid} onOpen={() => openRow('profile.server')(sid)} />
                ))}
              </div>
            </section>
          )}
          {player.reviews.length > 0 && (
            <section className="vm-profile-sec vm-profile-panel vm-profile-reviews">
              <h3 className="vm-detail-label">{mine ? 'Your reviews' : 'Their reviews'}</h3>
              {player.reviews.map((r) => (
                <ReviewRow key={`${r.serverId}:${r.commentId}`} review={r} onOpen={() => openRow('profile.server')(r.serverId)} />
              ))}
            </section>
          )}
        </div>
        <div className="vm-profile-col">
          {/* the people first, then the feed */}
          {mine && friendRows.length > 0 && (
            <section className="vm-profile-sec vm-profile-panel vm-profile-friends">
              <h3 className="vm-detail-label">Friends</h3>
              <div className="vm-friend-rows">
                {friendRows.map((id) => (
                  <FriendTile key={id} id={id} live={friendPresence.get(id)} onJoin={joinAction} />
                ))}
              </div>
            </section>
          )}
          <ActivityFeed player={player} posts={posts} activity={activity} counts={counts} reviews={reviewOf} attended={attended} mine={mine} onOpenServer={openRow('profile.server')} />
        </div>
      </div>
    </div>
  );
}

/** A server row with its level bar: the tile, the name, the bar in the
 *  server's palette, the sessions and the way to the next level, the way
 *  back in. Theirs: the hours the record carries. */
function ServerRow({ id, mine, sessions, last, hours, xp, onOpen, onJoin }: { id: string; mine: boolean; sessions: number; last?: string; hours?: number; xp: number; onOpen: () => void; onJoin: (s: GameServer) => boolean }) {
  const s = useServer(id);
  const [a, b] = paletteFor(id);
  if (!s) return null;
  const { level, need } = serverNext(xp);
  const meta = mine
    ? `${sessions} ${sessions === 1 ? 'session' : 'sessions'}${last ? ` · ${relWhen(last)}` : ''} · ${need > 0 ? `${need} XP to level ${level + 1}` : 'top level'}`
    : hours !== undefined && hours > 0
      ? `${hours} hrs · ${need > 0 ? `${need} XP to level ${level + 1}` : 'top level'}`
      : '';
  return (
    <div
      className="vm-srow"
      role="button"
      tabIndex={0}
      data-flip={`profile-server-${id}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onOpen();
      }}
    >
      <ServerAvatar id={id} name={s.name} size={28} />
      <div className="vm-srow-body">
        <div className="vm-srow-top">
          <span className="vm-srow-name">{s.name}</span>
          <span className="vm-srow-level" title={`Level ${level} here`}>
            L{level}
          </span>
        </div>
        <div className="vm-lvl-bar" style={{ '--f': serverFraction(xp), '--bar': `linear-gradient(90deg, ${a}, ${b})` } as CSSProperties}>
          <i />
        </div>
        {meta && <div className="vm-srow-meta">{meta}</div>}
      </div>
      {mine && last && (
        <button
          type="button"
          className="vm-btn vm-btn-ghost vm-btn-sm vm-joinhost"
          onClick={(e) => {
            e.stopPropagation();
            onJoin(s);
          }}
        >
          <JoinGlyph /> Join
        </button>
      )}
    </div>
  );
}

function OwnerChip({ id, onOpen }: { id: string; onOpen: () => void }) {
  return (
    <button type="button" className="vm-chip vm-chip-btn" onClick={onOpen}>
      {useServerName(id)}
    </button>
  );
}

function ReviewRow({ review, onOpen }: { review: PlayerReview; onOpen: () => void }) {
  return (
    <div
      className="vm-profile-review"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onOpen();
      }}
    >
      <span className={`vm-cmt-verdict ${review.up ? 'up' : 'down'}`}>
        <Icon name={review.up ? 'thumbUp' : 'thumbDown'} size={14} />
        {review.up ? 'Recommended' : 'Not recommended'}
      </span>
      <span className="vm-profile-review-server">{useServerName(review.serverId)}</span>
      <p>{review.text}</p>
    </div>
  );
}

function BumpRow({ id, actions, onOpen }: { id: string; actions: BumpActions; onOpen: () => void }) {
  const s = useServer(id);
  if (!s) return null;
  return (
    <div
      className="vm-srv-card vm-bump-row"
      role="button"
      tabIndex={0}
      data-flip={`profile-bump-${id}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onOpen();
      }}
    >
      <ServerAvatar id={id} name={s.name} size={26} />
      <div className="vm-srv-card-body">
        <div className="vm-srv-card-name">{s.name}</div>
      </div>
      <BumpButton server={s} actions={actions} size={14} />
    </div>
  );
}

/** One scope's earned achievements — the launcher's, or a server's with its
 *  name as the label and how many of the server's are earned. A component so
 *  the server name is one hook call. */
function AchievementGroup({ scope, ids, lookup, total }: { scope: string; ids: string[]; lookup: (id: string) => AchievementHit | undefined; total: number }) {
  const name = useServerName(scope);
  return (
    <div className="vm-ach-group">
      <div className="vm-ach-group-label">
        {scope === LAUNCHER ? 'Launcher' : name}
        <span className="vm-ach-group-count">
          {ids.length} / {total}
        </span>
      </div>
      <div className="vm-lvl-bar vm-ach-bar" style={{ '--f': total ? ids.length / total : 0 } as CSSProperties}>
        <i />
      </div>
      {ids.map((id) => {
        const hit = lookup(id);
        return hit ? (
          <div key={id} className="vm-ach-group-row">
            <AchievementTile achievement={hit.achievement} earned size={28} />
            <div className="vm-ach-text">
              <div className="vm-ach-name">{hit.achievement.name}</div>
              <div className="vm-ach-desc">{hit.achievement.description}</div>
            </div>
          </div>
        ) : null;
      })}
    </div>
  );
}

/** Someone else's header action: Add friend (the mock accepts at once, the
 *  toast names it) → a Friends chip — a state, not a button: removal lives on
 *  your own list, so nobody drops a friend by mis-click on their page. */
function FriendAction({ id, handle }: { id: string; handle: string }) {
  const friends = useFriends();
  const toast = useToast();
  if (friends.has(id)) {
    return (
      <span className="vm-chip">
        <Icon name="check" size={10} /> Friends
      </span>
    );
  }
  return (
    <button
      type="button"
      className="vm-btn vm-btn-ghost vm-profile-friend"
      onClick={() => {
        if (requestFriend(id)) toast(`${handle} accepted your friend request`);
      }}
    >
      <Icon name="user" size={12} /> Add friend
    </button>
  );
}

/** A tile of your Friends section: the avatar (dotted when online) with the
 *  handle under it — a PlayerHandle, so hover is the card and a click the
 *  profile — then where they are or Offline, Join when online, the remove ×
 *  on hover. */
function FriendTile({ id, live, onJoin }: { id: string; live?: Presence; onJoin: (s: GameServer) => boolean }) {
  const p = usePlayer(id);
  const server = useServer(live?.serverId ?? '');
  const toast = useToast();
  return (
    <div className={`vm-friend-row${live ? '' : ' off'}`}>
      <PlayerHandle player={p} source="friend" avatar={40} className="vm-friend-handle" />
      <div className="vm-friend-status">{live ? (live.inGame ? (server ? `On ${server.name} · in game` : 'In game') : `On ${server?.name ?? ''}`) : 'Offline'}</div>
      {live && server && (
        <button type="button" className="vm-btn vm-btn-ghost vm-btn-sm vm-joinhost vm-friend-join" onClick={() => onJoin(server)}>
          <JoinGlyph /> Join
        </button>
      )}
      <button
        type="button"
        className="vm-friend-x"
        aria-label={`Remove ${p.handle}`}
        onClick={() => {
          if (removeFriend(id)) toast(`Removed ${p.handle}`);
        }}
      >
        <Icon name="x" size={12} />
      </button>
    </div>
  );
}
