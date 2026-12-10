import { useMemo, useState, type ReactNode } from 'react';
import type { Player, PlayerReview } from '../types/player';
import type { ServerEvent } from '../types/server';
import type { Attended } from '../data/attended';
import type { ActivityEntry, Thing } from '../data/activity';
import { POST_MAX, relTime, writePost, deletePost, type Post } from '../data/posts';
import { useServer, useServerName, useServers } from '../data/serverCache';
import { fmtWhen, useNow } from '../data/events';
import { PlayerAvatar } from './PlayerAvatar';
import { ServerAvatar } from './ServerAvatar';
import { Icon, type IconName } from './Icon';
import { useToast } from './Toast';
import { track } from '../data/instrument';

const ORDINAL = ['th', 'st', 'nd', 'rd'];
const ordinal = (n: number) => n + (ORDINAL[n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? ORDINAL[0]);

type ThingRow = Extract<ActivityEntry, { kind: Thing }>;

/** The icon of each thing — a review's flips with its verdict. */
const ICON: Record<Thing, IconName> = { join: 'playCircle', review: 'thumbUp', bump: 'bump', going: 'clock', attend: 'trophy' };

interface Props {
  player: Player;
  posts: Post[];
  /** the dated merge (data/activity.ts) — yours; theirs carries their posts */
  activity: ActivityEntry[];
  /** sessions per server — a join row says which session it was */
  counts: Record<string, number>;
  /** your reviews by `server:comment` — a review row's verdict */
  reviews: Map<string, PlayerReview>;
  attended: Attended;
  mine: boolean;
  onOpenServer: (id: string) => void;
}

/**
 * The profile's feed — "Recent activity": your composer at the top (plain
 * text, 280 at most, Ctrl+Enter
 * posts), then ONE dated list — your posts among what you did: played a
 * server, reviewed, bumped, said you're going, attended. Newest first, every
 * row the thing it names (a server row opens the server). Theirs: their
 * posts as they came on the record. Line breaks are kept. Nothing else: no
 * replies, no reactions — the little thing it is.
 */
export function ActivityFeed({ player, posts, activity, counts, reviews, attended, mine, onOpenServer }: Props) {
  const [draft, setDraft] = useState('');
  const toast = useToast();
  const servers = useServers();
  const now = useNow(30_000);
  // the events the rows name — by id, with the server they belong to
  const eventOf = useMemo(() => {
    const m = new Map<string, { serverId: string; event: ServerEvent }>();
    for (const s of servers) for (const e of s.events ?? []) m.set(e.id, { serverId: s.id, event: e });
    return m;
  }, [servers]);
  const postOf = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const left = POST_MAX - draft.length;
  const post = () => {
    if (!writePost(draft)) {
      toast('Nothing to post yet', 'error');
      return;
    }
    track('profile.post');
    setDraft('');
  };
  return (
    <section className="vm-profile-sec vm-profile-panel vm-profile-feed">
      <h3 className="vm-detail-label">Recent activity</h3>
      {mine && (
        <div className="vm-post-compose">
          <textarea
            className="vm-post-input"
            value={draft}
            maxLength={POST_MAX}
            rows={2}
            placeholder="Say something on your profile…"
            aria-label="Write a post"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                post();
              }
            }}
          />
          <div className="vm-post-compose-foot">
            <span className="vm-post-count">{left < 40 ? left : ''}</span>
            <span className="vm-post-hint">Ctrl+Enter</span>
            <button type="button" className="vm-btn vm-btn-primary" onClick={post} disabled={!draft.trim()}>
              Post
            </button>
          </div>
        </div>
      )}
      {activity.length === 0 ? (
        <p className="vm-detail-desc">{mine ? 'Nothing yet — a post, a session, a review: it lands here.' : 'No posts yet.'}</p>
      ) : (
        <div className="vm-act-list">
          {activity.map((entry) => {
            if (entry.kind === 'post') {
              const p = postOf.get(entry.id);
              if (!p) return null;
              return (
                <article key={entry.id} className="vm-post" data-flip={`profile-post-${p.id}`}>
                  <PlayerAvatar player={player} size={24} />
                  <div className="vm-post-body">
                    <div className="vm-post-head">
                      <b>{player.handle}</b>
                      <span>{relTime(p.at, now)}</span>
                    </div>
                    <p>{p.text}</p>
                  </div>
                  {mine && (
                    <button
                      type="button"
                      className="vm-post-x"
                      aria-label="Delete post"
                      onClick={() => {
                        deletePost(p.id);
                        track('profile.post.delete');
                      }}
                    >
                      ×
                    </button>
                  )}
                </article>
              );
            }
            return <ActivityRow key={`${entry.kind}:${entry.id}`} entry={entry} counts={counts} reviews={reviews} attended={attended} eventOf={eventOf} now={now} onOpen={onOpenServer} />;
          })}
        </div>
      )}
    </section>
  );
}

/** One thing you did: the tile (the server's own for a join, an icon for the
 *  rest), a line that says it in plain words, the when — the row opens the
 *  server it names. */
function ActivityRow({ entry, counts, reviews, attended, eventOf, now, onOpen }: { entry: ThingRow; counts: Record<string, number>; reviews: Map<string, PlayerReview>; attended: Attended; eventOf: Map<string, { serverId: string; event: ServerEvent }>; now: number; onOpen: (id: string) => void }) {
  const { kind, id } = entry;
  const event = kind === 'going' || kind === 'attend' ? eventOf.get(id) : undefined;
  const attendance = kind === 'attend' ? attended[id] : undefined;
  const serverId = kind === 'review' ? id.slice(0, Math.max(0, id.indexOf(':'))) : kind === 'going' || kind === 'attend' ? (attendance?.serverId ?? event?.serverId) : id;
  const server = useServer(serverId ?? '');
  const serverLabel = useServerName(serverId ?? '');
  const eventServerLabel = useServerName(event?.serverId ?? '');
  const review = kind === 'review' ? reviews.get(id) : undefined;

  const open = () => {
    if (serverId) onOpen(serverId);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    open();
  };

  let text: ReactNode;
  let meta = relTime(entry.at, now);
  let icon: IconName = ICON[kind];
  let tile: ReactNode = null;
  if (kind === 'join') {
    const n = counts[id] ?? 1;
    text = (
      <>
        <b>Played</b> {serverLabel}
      </>
    );
    meta = `${ordinal(n)} session · ${relTime(entry.at, now)}`; // an ordinal takes the singular
    tile = server ? <ServerAvatar id={server.id} name={server.name} size={24} /> : null;
  } else if (kind === 'review') {
    const up = review?.up ?? true;
    icon = up ? 'thumbUp' : 'thumbDown';
    text = (
      <>
        <b>Reviewed</b> {serverLabel}
      </>
    );
    meta = `${up ? 'Recommended' : 'Not recommended'} · ${relTime(entry.at, now)}`;
  } else if (kind === 'bump') {
    text = (
      <>
        <b>Bumped</b> {serverLabel}
      </>
    );
  } else if (kind === 'going') {
    text = (
      <>
        <b>Going to</b> {event?.event.title ?? 'an event'}
      </>
    );
    meta = event ? `${fmtWhen(event.event, now).text} · ${eventServerLabel}` : relTime(entry.at, now);
  } else {
    text = (
      <>
        <b>Went to</b> {attendance?.title ?? event?.event.title ?? 'an event'}
      </>
    );
    if (serverLabel) meta = `${serverLabel} · ${relTime(entry.at, now)}`;
  }
  return (
    <div className="vm-act" role="button" tabIndex={0} data-flip={`profile-act-${kind}-${id}`} onClick={open} onKeyDown={onKeyDown}>
      {tile ?? (
        <span className={`vm-act-tile${icon === 'thumbDown' ? ' down' : ''}`}>
          <Icon name={icon} size={13} />
        </span>
      )}
      <div className="vm-act-body">
        <div className="vm-act-text">{text}</div>
        <div className="vm-act-meta">{meta}</div>
      </div>
      {serverId && <Icon name="chevronRight" size={12} className="vm-act-go" />}
    </div>
  );
}
