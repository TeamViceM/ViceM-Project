// Announcements' community layer — a thumbs-up/down on each post and a
// comment thread under it. Same discipline as data/community.ts: local
// stores + one window event; the v2 backend replaces the storage, not the
// shape. Base reaction counts and the seeded threads are mock data keyed by
// post id (written per post so a thread can answer the post itself); your
// own vote and comments are local state layered on top.

import { useEffect, useMemo, useState } from 'react';
import { track } from './instrument';
import * as storage from './storage';
import type { PlayerRef } from '../types/player';
import { meRef } from './players';

export interface AnnoComment {
  id: string;
  /** a roster player — a handle, their card a hover away (yours for your own) */
  author: PlayerRef;
  text: string;
  when: string;
  /** a reply from someone who holds the Staff ribbon — the ribbon shows */
  staff?: boolean;
  mine?: boolean;
}

type LocalVote = { up: boolean; at: string };
type LocalComment = { id: string; text: string; at: string };
type VoteMap = Record<string, LocalVote>;
type CommentMap = Record<string, LocalComment[]>;

const EVT = 'vicem:community'; // one event for every community store
const K_VOTES = 'vicem.annoVotes';
const K_COMMENTS = 'vicem.annoComments';

/** Base reaction counts per post (mock wire data). */
const REACTIONS: Record<string, { up: number; down: number }> = {
  bumps: { up: 214, down: 9 },
  welcome: { up: 388, down: 6 },
  'launch-plan': { up: 176, down: 14 },
  '0-1-0': { up: 231, down: 19 },
  'no-paid-placement': { up: 302, down: 11 },
  'rating-floors': { up: 158, down: 23 },
};

/** A roster player by handle — the id is the lower-cased handle, as the
 *  roster seeds it. */
const who = (handle: string): PlayerRef => ({ id: handle.toLowerCase(), handle });

const THREADS: Record<string, AnnoComment[]> = {
  bumps: [
    { id: 'bumps-1', author: who('pixel_roxy'), text: "So a server that's already big can't be bumped at all, even by its regulars?", when: '2d ago' },
    { id: 'bumps-2', author: who('MarcusV'), staff: true, text: 'Right — the ceiling is the point. Bumps exist to get eyes on servers that do not have them yet; the big ones already have the podium.', when: '2d ago' },
    { id: 'bumps-3', author: who('carlos_r'), text: 'Three a day feels tight until you realize they last 72h. Keeps the rail moving though.', when: '2d ago' },
    { id: 'bumps-4', author: who('TrinaB'), text: 'Love that it is a rate, not a tally. A server cannot sit on a bump pile from last year.', when: '1d ago' },
    { id: 'bumps-5', author: who('ju1ces'), text: 'Does withdrawing refund the slot instantly or at reset?', when: '1d ago' },
    { id: 'bumps-6', author: who('baker'), staff: true, text: 'Instantly — withdraw and the slot is back the same second.', when: '1d ago' },
  ],
  welcome: [
    { id: 'welcome-1', author: who('SofiaR'), text: 'The "nothing on the front page is paid placement" line is the reason I will trust this. Keep saying it.', when: '5d ago' },
    { id: 'welcome-2', author: who('MarcusV'), staff: true, text: 'Policy first, code second. It stays printed on the Home page.', when: '5d ago' },
    { id: 'welcome-3', author: who('dokan_gg'), text: 'Reads honest for a pre-alpha. Simulated counts being labeled everywhere is a nice touch.', when: '4d ago' },
    { id: 'welcome-4', author: who('Karim_L'), text: 'Any plan for a Linux client, or is this Windows-first?', when: '3d ago' },
    { id: 'welcome-5', author: who('baker'), staff: true, text: 'Windows-first because that is where the game ships. The UI is Tauri, so nothing rules a Linux build out later.', when: '3d ago' },
  ],
  'launch-plan': [
    { id: 'launch-plan-1', author: who('L3on'), text: 'UI-first is the right call — the join flow already feels finished.', when: '4d ago' },
    { id: 'launch-plan-2', author: who('novaflux'), text: 'The "metadata only until there is an official position" paragraph is the one I was looking for. Thank you.', when: '3d ago' },
    { id: 'launch-plan-3', author: who('MarcusV'), staff: true, text: 'That line stays until Rockstar says something. We are not going to be the launcher that gets people banned.', when: '3d ago' },
    { id: 'launch-plan-4', author: who('vacay_mike'), text: 'So on launch day the mock just gets swapped for the real masterlist? Same UI, same everything?', when: '2d ago' },
  ],
  '0-1-0': [
    { id: '0-1-0-1', author: who('TrinaB'), text: 'The join rehearsal is weirdly satisfying for something that connects to nothing.', when: '5d ago' },
    { id: '0-1-0-2', author: who('baker'), staff: true, text: 'That is the point — the real backend inherits a finished state machine.', when: '5d ago' },
    { id: '0-1-0-3', author: who('pixel_roxy'), text: 'Hover cards on the server rows are already better than some launched launchers.', when: '4d ago' },
    { id: '0-1-0-4', author: who('dokan_gg'), text: 'Settings not persisting between sessions tripped me up for a minute — then I read "known gaps".', when: '4d ago' },
    { id: '0-1-0-5', author: who('SofiaR'), text: 'Announcements page next? Guess I am looking at it.', when: '3d ago' },
  ],
  'no-paid-placement': [
    { id: 'no-paid-placement-1', author: who('Karim_L'), text: 'One-strike delisting for vote manipulation is bold for a small project. Good bold.', when: '6d ago' },
    { id: 'no-paid-placement-2', author: who('MarcusV'), staff: true, text: 'Small is when you can afford to be strict. Published process comes with scale.', when: '6d ago' },
    { id: 'no-paid-placement-3', author: who('MarcusV'), text: 'The baseline-exposure queue is the part most lists get wrong. Glad it is in from day one.', when: '5d ago' },
    { id: 'no-paid-placement-4', author: who('ju1ces'), text: 'Will featured picks ever show who picked them? Even a staff tag would do.', when: '4d ago' },
    { id: 'no-paid-placement-5', author: who('baker'), staff: true, text: 'Yes — the picks are labeled now; the byline lands with the first real featured row.', when: '4d ago' },
  ],
  'rating-floors': [
    { id: 'rating-floors-1', author: who('vacay_mike'), text: 'Two windows is what Steam should have done from the start. Recent-first is the honest default.', when: '1w ago' },
    { id: 'rating-floors-2', author: who('L3on'), text: 'Session-weighted ballots close the bought-account hole, but does it not punish short sessions?', when: '1w ago' },
    { id: 'rating-floors-3', author: who('MarcusV'), staff: true, text: 'Short sessions count less, not zero. A ten-minute look still counts for something.', when: '1w ago' },
    { id: 'rating-floors-4', author: who('novaflux'), text: '"Not yet rated" as a first-class state is such a small thing that fixes so much.', when: '1w ago' },
  ],
};

/** A creator post has no hand-written base — its helpful count derives from
 *  its key (one number, the same everywhere), so the list and the article
 *  show a number before you are the first. Staff posts keep the table above;
 *  anything else starts at zero. */
export function baseReaction(key: string): { up: number; down: number } {
  const known = REACTIONS[key];
  if (known) return known;
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return key.startsWith('s:') ? { up: 24 + (h % 180), down: h % 7 } : { up: 0, down: 0 };
}

function read<T>(key: string, fallback: T): T {
  return storage.read<T>(key) ?? fallback;
}

function write(key: string, value: unknown): void {
  storage.write(key, value);
  window.dispatchEvent(new Event(EVT));
}

/** Comment id sequence — the millisecond timestamp alone can collide. */
let commentSeq = 0;

/** The whole announcements community state in one hook (one listener for
 *  the page): every post's reaction counts and threads derive from it. */
export function useAnnoCommunity() {
  const [votes, setVotes] = useState<VoteMap>(() => read(K_VOTES, {} as VoteMap));
  const [local, setLocal] = useState<CommentMap>(() => read(K_COMMENTS, {} as CommentMap));

  useEffect(() => {
    const sync = () => {
      setVotes(read(K_VOTES, {} as VoteMap));
      setLocal(read(K_COMMENTS, {} as CommentMap));
    };
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, []);

  /** One live reaction per post: tap the same thumb to withdraw, the other
   *  to change your mind — the server-vote grammar. */
  const setVote = (id: string, up: boolean) => {
    const next = { ...read<VoteMap>(K_VOTES, {}) };
    if (next[id]?.up === up) delete next[id];
    else next[id] = { up, at: new Date().toISOString() };
    track(`news.rate.${up ? 'up' : 'down'}`);
    write(K_VOTES, next);
  };

  const addComment = (id: string, text: string) => {
    const all = read<CommentMap>(K_COMMENTS, {});
    all[id] = [
      ...(all[id] ?? []),
      { id: `u${Date.now().toString(36)}${(commentSeq++).toString(36)}`, text, at: new Date().toISOString() },
    ];
    track('news.comment');
    write(K_COMMENTS, all);
  };

  /** Shown counts: the base plus your live vote — base data untouched. */
  const reactions = useMemo(() => {
    const map: Record<string, { up: number; down: number }> = {};
    for (const [id, base] of Object.entries(REACTIONS)) {
      const v = votes[id];
      map[id] = {
        up: base.up + (v?.up ? 1 : 0),
        down: base.down + (v && !v.up ? 1 : 0),
      };
    }
    // a creator post has no entry above — its base derives, and your vote lands on top
    for (const [id, v] of Object.entries(votes)) {
      if (REACTIONS[id]) continue;
      const base = baseReaction(id);
      map[id] = { up: base.up + (v.up ? 1 : 0), down: base.down + (v.up ? 0 : 1) };
    }
    return map;
  }, [votes]);

  /** Threads: your comments first (newest last, as typed), then the seeded
   *  one — a thread reads top-down, unlike reviews (no helpfulness sort). */
  const threads = useMemo(() => {
    const map: Record<string, AnnoComment[]> = {};
    for (const id of new Set([...Object.keys(THREADS), ...Object.keys(local)])) {
      const mine: AnnoComment[] = (local[id] ?? []).map((c) => ({
        ...c,
        author: meRef(),
        when: 'just now',
        mine: true,
      }));
      map[id] = [...mine, ...(THREADS[id] ?? [])];
    }
    return map;
  }, [local]);

  return { votes, setVote, addComment, reactions, threads };
}
