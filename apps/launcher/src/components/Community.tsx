import { useState } from 'react';
import type { GameServer } from '../types/server';
import { Icon } from './Icon';
import { useCommunity } from '../data/community';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerHandle } from './PlayerCard';

/**
 * The rate/review surface in the server detail pane. Voting is
 * session-gated (join once in mock; ≥30-min verified sessions in the real
 * backend), one live vote per server — tap the same thumb to withdraw,
 * the other to change your mind. Comments are reviews: each leads with its
 * verdict (Recommended / Not recommended), shows hours-on-server (expertise
 * displayed, not claimed) and sorts by helpfulness. Posting takes the
 * verdict picked above as its header.
 */
export function CommunityBlock({ server, played }: { server: GameServer; played: boolean }) {
  const { vote, setVote, comments, addComment, helpfulSet, toggleHelpful, ratingAdjusted } =
    useCommunity(server);
  const [draft, setDraft] = useState('');
  const canVote = played || !!vote;

  return (
    <div className="vm-community">
      <div className="vm-detail-label">
        Community
        {ratingAdjusted && <span className="vm-community-note">· your vote counts into recent ({ratingAdjusted.pct}%)</span>}
      </div>

      <div className="vm-vote-row">
        <span className="vm-vote-q">Your verdict</span>
        <div className="vm-vote-btns">
          <button
            type="button"
            aria-label="Thumbs up"
            disabled={!canVote}
            className={`vm-vote-btn up${vote?.up ? ' on' : ''}`}
            onClick={() => setVote(true)}
          >
            <Icon name="thumbUp" size={15} />
          </button>
          <button
            type="button"
            aria-label="Thumbs down"
            disabled={!canVote}
            className={`vm-vote-btn down${vote && !vote.up ? ' on' : ''}`}
            onClick={() => setVote(false)}
          >
            <Icon name="thumbDown" size={15} />
          </button>
        </div>
        {!canVote && <span className="vm-vote-hint">join once to unlock voting</span>}
        {vote && <span className="vm-vote-hint done">tap again to withdraw</span>}
      </div>

      <div className="vm-cmts">
        {comments.map((c) => (
          <div key={c.id} className="vm-cmt">
            <PlayerAvatar player={c.author} size={26} />
            <div className="vm-cmt-body">
              {/* Steam's review header: the verdict leads, the date at the
                  far end; who wrote it and their hours sit under it — the
                  name is a handle, their card a hover away */}
              <div className="vm-cmt-head">
                <span className={`vm-cmt-verdict ${c.up ? 'up' : 'down'}`}>
                  <Icon name={c.up ? 'thumbUp' : 'thumbDown'} size={14} />
                  {c.up ? 'Recommended' : 'Not recommended'}
                </span>
                <span className="vm-cmt-when">{c.when}</span>
              </div>
              <div className="vm-cmt-meta">
                <PlayerHandle player={c.author} source="review" context={{ serverId: server.id, hoursOnServer: c.hours }} />
                {c.mine ? (
                  <span className="vm-chip">you</span>
                ) : (
                  <span className="vm-cmt-hours">{c.hours} hrs on this server</span>
                )}
              </div>
              <p>{c.text}</p>
              <button
                type="button"
                className={`vm-cmt-helpful${helpfulSet[c.id] ? ' on' : ''}`}
                onClick={() => toggleHelpful(c.id)}
              >
                <Icon name="check" size={11} /> helpful {c.helpful + (helpfulSet[c.id] ? 1 : 0)}
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="vm-cmt-compose">
        <textarea
          className="vm-input vm-cmt-input"
          rows={2}
          placeholder={vote ? 'Write your review…' : 'Pick a verdict above to review…'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          type="button"
          className="vm-btn vm-btn-primary"
          disabled={!draft.trim() || !vote}
          onClick={() => {
            if (!vote) return;
            addComment(draft.trim(), vote.up);
            setDraft('');
          }}
        >
          Post
        </button>
      </div>
      {/* a review carries its verdict — the thumb picked above is its header,
          so posting waits for one (and a vote needs a session) */}
      {!vote && (
        <div className="vm-vote-hint">
          {canVote ? 'A review needs a verdict — pick one above.' : 'Join once to review this server.'}
        </div>
      )}
    </div>
  );
}

/** Post-session prompt shown right after the join rehearsal connects. */
export function RatePrompt({ server }: { server: GameServer }) {
  const { vote, setVote } = useCommunity(server);
  return (
    <div className="vm-rate-prompt">
      <span>How was Vice today?</span>
      <button
        type="button"
        aria-label="Rate up"
        className={`vm-vote-btn sm up${vote?.up ? ' on' : ''}`}
        onClick={() => setVote(true)}
      >
        <Icon name="thumbUp" size={13} />
      </button>
      <button
        type="button"
        aria-label="Rate down"
        className={`vm-vote-btn sm down${vote && !vote.up ? ' on' : ''}`}
        onClick={() => setVote(false)}
      >
        <Icon name="thumbDown" size={13} />
      </button>
    </div>
  );
}
