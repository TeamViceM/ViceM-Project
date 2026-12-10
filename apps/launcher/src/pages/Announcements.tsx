import { useEffect, useMemo, useRef, useState } from 'react';
import type { FeedPost, FeedTag } from '../data/newsFeed';
import { TAG_WORDS, useNewsFeed } from '../data/newsFeed';
import { track } from '../data/instrument';
import { Icon } from '../components/Icon';
import { ServerAvatar } from '../components/ServerAvatar';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PlayerHandle } from '../components/PlayerCard';
import { RoleBadge } from '../components/RoleBadge';
import { baseReaction, useAnnoCommunity } from '../data/annoCommunity';

/** The list stacks above the article under this width (ui.css, same query). */
const STACKED_LIST = '(max-width: 980px)';

type Section = 'vicem' | 'creators';

/**
 * The News page — two sections
 * and one reading pane. VICEM is the team's own: announcements, dev posts,
 * patches. CREATORS is what the owners of the servers you follow or have
 * joined write — never every server (data/newsFeed.ts holds the rule). The
 * two-pane shape is the page's old contract: the list is a static column, the
 * article pane scrolls on its own and starts at its masthead on every swap;
 * Home's rail deep-links a staff post in by id. Under each article: was this
 * useful, and the thread.
 */
export default function Announcements({ focusId, onOpenServer }: { focusId: string | null; onOpenServer: (id: string) => void }) {
  const feed = useNewsFeed();
  const community = useAnnoCommunity();
  const [section, setSection] = useState<Section>('vicem');
  const [tag, setTag] = useState<'all' | FeedTag>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  // a staff post deep-linked from Home's rail — once per id
  const focusedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!focusId || focusedRef.current === focusId) return;
    if (!feed.staff.some((p) => p.key === focusId)) return;
    focusedRef.current = focusId;
    setSection('vicem');
    setTag('all');
    setSelected(focusId);
  }, [focusId, feed.staff]);

  // arriving starts the page at its top; a swap never touches the page scroll
  // (the keyed pane) — except stacked, where the article is brought into view
  const arrived = useRef(true);
  useEffect(() => {
    document.querySelector('.vm-content')?.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    if (arrived.current) {
      arrived.current = false;
      return;
    }
    if (!window.matchMedia(STACKED_LIST).matches) return;
    document.querySelector('.vm-anno-pane')?.scrollIntoView({ block: 'start' });
  }, [selected]);

  const posts = section === 'vicem' ? feed.staff : feed.creators;
  // the filter chips in the words' order, whatever order the posts came in
  const tags = useMemo(() => [...new Set(posts.map((p) => p.tag))].sort((a, b) => TAG_WORDS[a].localeCompare(TAG_WORDS[b])), [posts]);
  const visible = useMemo(() => (tag === 'all' ? posts : posts.filter((p) => p.tag === tag)), [posts, tag]);
  // the selection must stay inside what's visible — an article the list no
  // longer shows as selected reads as a bug
  const current = visible.find((p) => p.key === selected) ?? visible[0] ?? null;

  // the article in the pane is a post opened — that is what marks it read
  const currentKey = current?.key;
  useEffect(() => {
    if (currentKey) feed.markRead(currentKey);
  }, [currentKey]);

  const pick = (s: Section) => {
    if (s === section) return;
    track(`news.section.${s}`);
    setSection(s);
    setTag('all');
    setSelected(null);
  };
  const reaction = (key: string) => community.reactions[key] ?? baseReaction(key);

  return (
    <div className="vm-page vm-page-wide vm-page-fill vm-page-anno">
      <header className="vm-page-head vm-news-head">
        <h1>News</h1>
        <span className="vm-page-sub">from ViceM, and from the servers you play</span>
        <div className="vm-seg vm-news-seg" role="tablist" aria-label="Which news">
          <button type="button" role="tab" aria-selected={section === 'vicem'} className={section === 'vicem' ? 'on' : ''} onClick={() => pick('vicem')}>
            ViceM <NewCount n={feed.unreadStaff} />
          </button>
          <button type="button" role="tab" aria-selected={section === 'creators'} className={section === 'creators' ? 'on' : ''} onClick={() => pick('creators')}>
            Creators <NewCount n={feed.unreadCreators} />
          </button>
        </div>
      </header>

      {!feed.ready ? (
        <>
          <div className="vm-skel" />
          <div className="vm-skel" />
          <div className="vm-skel" />
        </>
      ) : (
        <div className="vm-anno">
          <div className="vm-anno-list">
            {section === 'creators' && <Sources feed={feed} open={sourcesOpen} onToggle={() => setSourcesOpen((o) => !o)} />}
            <div className="vm-anno-tags">
              <button
                type="button"
                className={`vm-facet${tag === 'all' ? ' on' : ''}`}
                data-tag="all"
                onClick={() => {
                  track('news.filter.all');
                  setTag('all');
                }}
              >
                All
              </button>
              {tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`vm-facet${tag === t ? ' on' : ''}`}
                  data-tag={t}
                  onClick={() => {
                    track(`news.filter.${t}`);
                    setTag(t);
                  }}
                >
                  {TAG_WORDS[t]}
                </button>
              ))}
            </div>
            {visible.map((p) => (
              <button
                key={p.key}
                type="button"
                className={`vm-anno-item${current?.key === p.key ? ' on' : ''}${feed.isRead(p.key) ? '' : ' new'}`}
                data-key={p.key}
                onClick={() => {
                  track('news.select');
                  setSelected(p.key);
                }}
              >
                <span className="vm-anno-item-top">
                  <span className="vm-anno-item-label">
                    <i className="vm-new-dot" aria-hidden="true" />
                    <span className={`vm-microlabel vm-microlabel-${p.tag}`}>{TAG_WORDS[p.tag]}</span>
                  </span>
                  <time>{fmtDate(p.at)}</time>
                </span>
                {p.server && (
                  <span className="vm-anno-item-server" data-server={p.server.id}>
                    <ServerAvatar id={p.server.id} name={p.server.name} size={18} />
                    <span className="vm-anno-item-server-name">{p.server.name}</span>
                  </span>
                )}
                <span className="vm-anno-item-title">{p.title}</span>
                {/* how it landed: helpfuls and the thread's length, before you open it */}
                <span className="vm-anno-item-meta">
                  <span>
                    <Icon name="thumbUp" size={11} />
                    {reaction(p.key).up}
                  </span>
                  <span>
                    <Icon name="comment" size={11} />
                    {community.threads[p.key]?.length ?? 0}
                  </span>
                </span>
              </button>
            ))}
            {visible.length === 0 && (
              <p className="vm-detail-desc vm-news-empty">
                {section === 'creators' ? 'Nothing here yet — follow a server (★) or join one, and what its owner posts shows up here.' : 'No posts with this tag.'}
              </p>
            )}
          </div>

          {current ? (
            // keyed per post: the pane (not the page) is what scrolls, and a
            // swap starts the next article at its masthead
            <div className="vm-anno-pane" key={current.key}>
              <article className="vm-anno-article">
                <div className="vm-anno-meta">
                  <span className={`vm-microlabel vm-microlabel-${current.tag}`}>{TAG_WORDS[current.tag]}</span>
                  <time>{fmtDate(current.at, true)}</time>
                </div>
                <h2>{current.title}</h2>
                {current.deck && <p className="vm-anno-deck">{current.deck}</p>}
                {current.server ? (
                  <div className="vm-anno-byline vm-anno-server">
                    <ServerAvatar id={current.server.id} name={current.server.name} size={28} />
                    <button
                      type="button"
                      className="vm-link vm-anno-server-open"
                      onClick={() => {
                        track('news.server');
                        onOpenServer(current.server!.id);
                      }}
                    >
                      {current.server.name} · view server
                    </button>
                  </div>
                ) : (
                  <div className="vm-anno-byline">by {current.author ?? 'the ViceM team'}</div>
                )}
                <div className="vm-anno-body">
                  {current.body.map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>
                {/* inside the keyed pane: a swap clears the draft with the article it belonged to */}
                <AnnoFooter post={current} community={community} />
              </article>
            </div>
          ) : (
            <div className="vm-anno-pane">
              <p className="vm-detail-desc">{section === 'creators' ? 'Follow a server (★) or join one — its news lands here.' : 'No post to show.'}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** What's new in a section — a small count on the switch; nothing at zero. */
function NewCount({ n }: { n: number }) {
  return (
    <i className="vm-seg-count" hidden={n === 0}>
      {n}
    </i>
  );
}

/** Where the creators' posts come from — the sentence, and the panel it
 *  opens: every source with how it got there, the joined switch, a mute. */
function Sources({ feed, open, onToggle }: { feed: ReturnType<typeof useNewsFeed>; open: boolean; onToggle: () => void }) {
  const all = [...feed.following, ...feed.joined];
  return (
    <div className="vm-news-sources-wrap">
      <button type="button" className="vm-link vm-news-sources" aria-expanded={open} onClick={onToggle}>
        From {feed.following.length} you follow · {feed.joined.length} you've joined · Sources
      </button>
      {open && (
        <div className="vm-news-sources-panel">
          <div className="vm-news-joined-row">
            <span>Also from servers I've joined</span>
            <button
              type="button"
              role="switch"
              aria-checked={feed.includeJoined}
              className={`vm-switch vm-news-joined${feed.includeJoined ? ' on' : ''}`}
              onClick={() => feed.setIncludeJoined(!feed.includeJoined)}
            >
              <span />
            </button>
          </div>
          {all.map((s) => {
            const muted = feed.muted.has(s.id);
            return (
              <div key={s.id} className="vm-news-source">
                <ServerAvatar id={s.id} name={s.name} size={20} />
                <span className="vm-news-source-name">{s.name}</span>
                <span className="vm-news-source-how">{feed.following.includes(s) ? 'followed' : 'joined'}</span>
                <button
                  type="button"
                  className={`vm-news-mute${muted ? ' on' : ''}`}
                  data-server={s.id}
                  aria-pressed={muted}
                  aria-label={`${muted ? 'Unmute' : 'Mute'} ${s.name}`}
                  title={`${muted ? 'Unmute' : 'Mute'} ${s.name}`}
                  onClick={() => feed.toggleMute(s.id)}
                >
                  <Icon name={muted ? 'bellOff' : 'bell'} size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** "Nov 26" — a staff post's date has no time and no zone: noon, so the day
 *  is the day everywhere. */
function fmtDate(iso: string, withYear = false): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString('en-US', withYear ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });
}

/** Under the article: "was this useful?" thumbs with live counts (one live
 *  reaction per post, tap again to withdraw), then the thread — your
 *  comments first — every author a roster player's handle, their card a
 *  hover away, a Staff reply wearing the real ribbon — and, as the article's
 *  pinned foot, the comment box: always at the bottom of the pane. */
function AnnoFooter({ post, community }: { post: FeedPost; community: ReturnType<typeof useAnnoCommunity> }) {
  const [draft, setDraft] = useState('');
  const vote = community.votes[post.key];
  const r = community.reactions[post.key] ?? baseReaction(post.key);
  const comments = community.threads[post.key] ?? [];
  return (
    <>
    <footer className="vm-anno-foot">
      <div className="vm-anno-rate">
        <span className="vm-anno-rate-q">Was this post useful?</span>
        <div className="vm-vote-btns">
          <button type="button" aria-pressed={!!vote?.up} aria-label="Helpful" className={`vm-anno-thumb up${vote?.up ? ' on' : ''}`} onClick={() => community.setVote(post.key, true)}>
            <Icon name="thumbUp" size={15} />
            <b>{r.up.toLocaleString()}</b>
          </button>
          <button type="button" aria-pressed={!!vote && !vote.up} aria-label="Not helpful" className={`vm-anno-thumb down${vote && !vote.up ? ' on' : ''}`} onClick={() => community.setVote(post.key, false)}>
            <Icon name="thumbDown" size={15} />
            <b>{r.down.toLocaleString()}</b>
          </button>
        </div>
        {vote ? <span className="vm-vote-hint done">tap again to withdraw</span> : <span className="vm-vote-hint">one reaction per post</span>}
      </div>

      <div className="vm-anno-comments">
        <div className="vm-detail-label">Comments · {comments.length}</div>
        <div className="vm-cmts">
          {comments.map((c) => (
            <div key={c.id} className="vm-cmt">
              <PlayerAvatar player={c.author} size={26} />
              <div className="vm-cmt-body">
                <div className="vm-cmt-meta">
                  <PlayerHandle player={c.author} source="comment" />
                  {c.staff && <RoleBadge role="staff" size={18} />}
                  <span className="vm-cmt-when">{c.when}</span>
                </div>
                <p>{c.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </footer>
    {/* the comment box is the article's pinned foot: always at the bottom of
        the pane, never riding under the last comment */}
    <div className="vm-anno-composer">
      <textarea className="vm-input vm-cmt-input" rows={2} placeholder="Add a comment…" value={draft} onChange={(e) => setDraft(e.target.value)} />
      <button
        type="button"
        className="vm-btn vm-btn-primary"
        disabled={!draft.trim()}
        onClick={() => {
          community.addComment(post.key, draft.trim());
          setDraft('');
        }}
      >
        Post
      </button>
    </div>
    </>
  );
}
