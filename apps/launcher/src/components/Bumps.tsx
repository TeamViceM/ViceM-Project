import type { KeyboardEvent } from 'react';
import type { GameServer } from '../types/server';
import { Icon } from './Icon';
import { ServerAvatar } from './ServerAvatar';
import { openServerMenu } from './ServerMenu';
import {
  BUMP_BLOCK_TEXT,
  BUMP_DAILY_BUDGET,
  BUMP_LIFETIME_H,
  BUMP_RAIL_ROWS,
  bumpAgeText,
  bumpHoursLeft,
  bumpTierOf,
  rankByBumps,
  useBumps,
  withYourBump,
  type BumpBlock,
  type BumpBudget,
  type BumpTier,
} from '../data/bumps';
import { useBumpActions, type BumpActions } from '../hooks/useBumpActions';
import { track } from '../data/instrument';

/** Tier → css modifier ('on fire' has a space). */
const tierSlug = (t: BumpTier) => (t === 'on fire' ? 'fire' : t);

/** The lock's sentence — the budget one carries the countdown. */
function blockText(block: BumpBlock, budget: BumpBudget): string {
  return block === 'budget' ? `${BUMP_BLOCK_TEXT.budget} Resets in ${budget.resetsIn}.` : BUMP_BLOCK_TEXT[block];
}

/** The bump mark — a quiet DATA POINT, not a button: `⇈ 23` wherever a
 *  server's live bumps are worth knowing (rows, hover card). Renders
 *  nothing below the `rising` rung — two bumps is not a tier to wear.
 *  `tier` appends the rung's word for roomier surfaces. */
export function BumpMark({ server, tier: showTier = false }: { server: GameServer; tier?: boolean }) {
  const s = withYourBump(server, useBumps());
  const n = s.bumps?.last24h ?? 0;
  const tier = bumpTierOf(n);
  if (!tier) return null;
  return (
    <span className={`vm-bump-mark vm-bump-tier-${tierSlug(tier)}`} title={`${n} bumps · last 24h`}>
      <Icon name="bump" size={11} />
      {n}
      {showTier && ` · ${tier}`}
    </span>
  );
}

/** One bump button, the same everywhere. A disabled state explains itself
 *  on the tooltip — a silent locked button is a dead end. Your live bump
 *  always stays pressable (withdraw + refund), even with the budget spent
 *  or the server newly ineligible. `label` (the server card) spells the
 *  act out — roomier surfaces get a word, rows and the rail stay an icon. */
export function BumpButton({
  server,
  actions,
  size = 15,
  label,
}: {
  server: GameServer;
  actions: BumpActions;
  size?: number;
  label?: string;
}) {
  const mine = actions.mine[server.id];
  const block = actions.blockFor(server);
  const title = mine
    ? `Bumped ${bumpAgeText(mine)} — live ${bumpHoursLeft(mine)}h more · tap to withdraw`
    : block
      ? blockText(block, actions.budget)
      : `Bump — vouch for this server (${BUMP_DAILY_BUDGET} a day, live ${BUMP_LIFETIME_H / 24} days)`;
  return (
    <button
      type="button"
      className={`vm-bump-btn${label ? ' labeled' : ''}${mine ? ' on' : ''}`}
      disabled={!mine && !!block}
      title={title}
      aria-label={mine ? `Withdraw your bump from ${server.name}` : `Bump ${server.name}`}
      onClick={(e) => {
        e.stopPropagation(); // the row behind it opens the server
        if (mine) actions.withdraw(server);
        else actions.cast(server);
      }}
    >
      <Icon name="bump" size={size} />
      {label && <span>{label}</span>}
    </button>
  );
}

/** "●●○ 2 of 3 left today · resets in 5h" — the budget is a visible resource. */
export function BudgetLine({ budget }: { budget: BumpBudget }) {
  return (
    <div className="vm-bump-budget">
      <span className="vm-bump-pips" aria-hidden="true">
        {Array.from({ length: BUMP_DAILY_BUDGET }, (_, i) => (
          <i key={i} className={i < budget.left ? 'on' : ''} />
        ))}
      </span>
      {budget.left} of {BUMP_DAILY_BUDGET} left today · resets in {budget.resetsIn}
    </div>
  );
}

/** Home right rail — "Community bumps": the crowd's current vouches,
 *  ranked by the 24h window. A feed, not a tier — no placement filtering.
 *  Hidden while nothing has a live bump. */
export function BumpRail({
  servers,
  onOpen,
  onSeeAll,
  flip,
}: {
  servers: GameServer[];
  onOpen: (id: string) => void;
  onSeeAll: () => void;
  /** FLIP identity for the whole block — lets it glide with the rail (see
   *  data/smooth.ts); its rows keep their own ids for the re-rank glide. */
  flip?: string;
}) {
  const actions = useBumpActions('home.rail.bumps');
  const ranked = rankByBumps(servers.map((s) => withYourBump(s, actions.mine))).slice(0, BUMP_RAIL_ROWS);
  if (ranked.length === 0) return null;
  const open = (id: string) => {
    track('home.rail.bumps.open');
    onOpen(id);
  };
  return (
    <div data-flip={flip}>
      {/* rail-width head: title + "see all" on the first line, the sub on
          its own line below — in a 300px rail all three never fit in a row */}
      <div className="vm-section-head vm-bump-head">
        <h2 className="vm-section-title">Community bumps</h2>
        <span className="vm-section-sub">who players are vouching for · 24h</span>
        <button
          type="button"
          className="vm-link vm-section-all"
          onClick={() => {
            track('home.rail.bumps.all');
            onSeeAll();
          }}
        >
          see all
        </button>
      </div>
      <div className="vm-rail-list">
        {ranked.map((s) => {
          const n = s.bumps!.last24h;
          const tier = bumpTierOf(n);
          return (
            // a div, not a button — the bump button nests inside it
            <div
              key={s.id}
              role="button"
              tabIndex={0}
              className="vm-srv-card vm-bump-row"
              data-flip={`bump-${s.id}`}
              onClick={() => open(s.id)}
              onKeyDown={(e: KeyboardEvent) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault(); // space scrolls otherwise
                open(s.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                openServerMenu(s, e.clientX, e.clientY);
              }}
            >
              <ServerAvatar id={s.id} name={s.name} size={36} />
              <div className="vm-srv-card-body">
                <div className="vm-srv-card-name">{s.name}</div>
                <div className="vm-srv-card-meta vm-bump-meta">
                  <span className="vm-bump-mark">
                    <Icon name="bump" size={11} />
                    {n} · 24h
                  </span>
                  {tier && (
                    <span className={`vm-microlabel vm-bump-tier-${tierSlug(tier)}`}>{tier}</span>
                  )}
                </div>
              </div>
              <BumpButton server={s} actions={actions} size={14} />
            </div>
          );
        })}
      </div>
      <BudgetLine budget={actions.budget} />
    </div>
  );
}

/** Server card — the bump block LEADS the community column: the same
 *  three-cell grammar (24h · 7d · tier), then your status and a labelled
 *  button (the one act a regular came for). Deliberately NOT in the vote
 *  row — a bump is its own act, never a second thumb. */
export function BumpBlock({ server, actions }: { server: GameServer; actions: BumpActions }) {
  const s = withYourBump(server, actions.mine);
  const mine = actions.mine[s.id];
  const n = s.bumps?.last24h ?? 0;
  const tier = bumpTierOf(n);
  const block = actions.blockFor(server);
  return (
    <div>
      <div className="vm-detail-label">Bumps · community vouches</div>
      <div className="vm-rating vm-bump-stats">
        <div>
          <b>{n}</b>
          <span>last 24h</span>
        </div>
        <div>
          <b>{s.bumps?.last7d ?? 0}</b>
          <span>last 7 days</span>
        </div>
        <div className="vm-rating-label">
          {tier ? (
            <span className={`vm-microlabel vm-bump-tier-${tierSlug(tier)}`}>{tier}</span>
          ) : (
            <span className="vm-bump-tier-none">no tier yet</span>
          )}
        </div>
      </div>
      <div className="vm-bump-status">
        <BumpButton server={server} actions={actions} size={16} label={mine ? 'Bumped' : 'Bump'} />
        <span>
          {mine
            ? `You bumped this ${bumpAgeText(mine)} — live for ${bumpHoursLeft(mine)}h more. Tap to withdraw.`
            : block
              ? blockText(block, actions.budget)
              : `Vouch for this server — ${BUMP_DAILY_BUDGET} a day, each live for ${BUMP_LIFETIME_H / 24} days. 5 in 24h starts a tier.`}
        </span>
      </div>
    </div>
  );
}
