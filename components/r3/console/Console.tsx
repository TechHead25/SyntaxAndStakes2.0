'use client';

import type { R3Api } from '@/lib/r3/api';
import type { R3ConsoleState } from '@/lib/r3/types';
import { Badge, credits, cx, EmptyState, fmtTime, Panel, StatusChip } from '../ui';
import { LotStage } from './LotStage';
import { useAction } from './useAction';

/**
 * The auctioneer / score-desk console: lot list (left), the selected lot's
 * controls (centre), the Round 3 teams with wallet and points (right), and the
 * bid log for disputes underneath.
 */
export function Console({
  api,
  state,
  isAdmin,
  selectedId,
  onSelect,
  refresh,
  now,
  offset,
}: {
  api: R3Api;
  state: R3ConsoleState;
  isAdmin: boolean;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  refresh: () => Promise<void>;
  now: number;
  offset: number;
}) {
  const { busy, run } = useAction(refresh);
  const lot = state.lots.find((l) => l.id === (selectedId ?? state.live_id)) ?? null;
  const live = state.lots.find((l) => l.id === state.live_id) ?? null;
  const nextDraft = state.lots.find((l) => l.status === 'draft') ?? null;
  const shown = lot ?? (live ? null : nextDraft);

  return (
    <div className="grid gap-4 xl:grid-cols-[15rem_minmax(0,1fr)_19rem]">
      {/* LEFT: lots */}
      <Panel title={`Lots · ${state.lots.filter((l) => l.status === 'closed').length}/${state.lots.length} closed`} bodyClassName="p-0">
        {state.lots.length === 0 ? (
          <div className="p-3">
            <EmptyState>No lots yet. {isAdmin ? 'Add them in the Lots tab.' : 'The admin adds lots at /admin/r3.'}</EmptyState>
          </div>
        ) : (
          <ul className="max-h-[70vh] overflow-y-auto">
            {state.lots.map((l) => {
              const active = shown?.id === l.id;
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(l.id === state.live_id ? null : l.id)}
                    className={cx(
                      'flex w-full items-start gap-2 border-b border-[#51463A] px-3 py-2.5 text-left hover:bg-[#302B24]',
                      active && 'bg-[#302B24] shadow-[inset_3px_0_0_#C6A269]',
                    )}
                  >
                    <span className="w-6 shrink-0 font-mono text-sm font-bold text-[#C6A269]">{l.seq}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-[#EBD3AF]">{l.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        <StatusChip status={l.status} />
                        {l.id === state.live_id ? <Badge tone="gold">Live</Badge> : null}
                        {l.winner_code ? <span className="text-[11px] text-[#9C8F7D]">→ {l.winner_code} · {credits(l.winning_bid)}</span> : null}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* CENTRE: controls */}
      <div className="min-w-0 space-y-4">
        <Panel
          title={shown ? (shown.id === state.live_id ? 'Live lot' : `Lot ${shown.seq}`) : 'Console'}
          actions={
            selectedId !== null && live && selectedId !== live.id ? (
              <button type="button" className="text-sm font-semibold text-[#C6A269] hover:underline" onClick={() => onSelect(null)}>
                Back to live lot {live.seq} →
              </button>
            ) : null
          }
        >
          {shown ? (
            <LotStage
              key={shown.id}
              api={api}
              state={state}
              lot={shown}
              isAdmin={isAdmin}
              now={now}
              offset={offset}
              run={run}
              busy={busy}
              refresh={refresh}
            />
          ) : (
            <EmptyState>All lots are closed. Publish the leaderboard and crown the winner.</EmptyState>
          )}
        </Panel>

        {shown && shown.status !== 'draft' ? <BidLog state={state} /> : null}
      </div>

      {/* RIGHT: teams */}
      <Panel title={`Teams · ${state.teams.length}`} bodyClassName="p-0">
        {state.teams.length === 0 ? (
          <div className="p-3">
            <EmptyState>No teams have reached Round 3 yet. Qualify them from the Control Centre.</EmptyState>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#51463A] bg-[#302B24] text-left text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">
                <th className="px-3 py-2">Team</th>
                <th className="px-2 py-2 text-right">Wallet</th>
                <th className="px-3 py-2 text-right">Pts</th>
              </tr>
            </thead>
            <tbody>
              {state.teams.map((t) => {
                const isWinner = shown?.winner_team_id === t.team_id;
                const bid = shown?.status === 'bidding' ? state.bids.find((b) => b.team_id === t.team_id && b.bid_round === shown.bid_round) : undefined;
                return (
                  <tr key={t.team_id} className={cx('border-b border-[#51463A]/60', isWinner && 'bg-[#2b2418]')}>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-[#EBD3AF]">{t.code}</span>
                        {isWinner ? <span className="text-[10px] font-bold text-[#C6A269]">WON</span> : null}
                        {bid ? <span className="h-1.5 w-1.5 rounded-full bg-[#70b895]" title={`Bid ${bid.amount}`} /> : null}
                      </div>
                      <div className="max-w-[9rem] truncate text-[11px] text-[#9C8F7D]">{t.name}</div>
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-[#EBD3AF]">
                      {credits(t.wallet)}
                      {t.lifeline_spend ? <div className="text-[10px] text-[#9C8F7D]">−{t.lifeline_spend} lifelines</div> : null}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold text-[#C6A269]">
                      {t.points}
                      <div className="text-[10px] font-normal text-[#9C8F7D]">#{t.rank}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}

function BidLog({ state }: { state: R3ConsoleState }) {
  const code = (id: number) => state.teams.find((t) => t.team_id === id)?.code ?? `#${id}`;
  return (
    <details className="rounded border border-[#51463A] bg-[#24211C]">
      <summary className="cursor-pointer px-4 py-2.5 text-base font-semibold text-[#EBD3AF]">
        Bid log · {state.bids.length} bid{state.bids.length === 1 ? '' : 's'}
        {state.lifelines.length ? ` · ${state.lifelines.length} lifeline${state.lifelines.length === 1 ? '' : 's'}` : ''}
      </summary>
      <div className="overflow-x-auto px-4 pb-4">
        {state.bids.length === 0 ? (
          <p className="text-sm text-[#9C8F7D]">No bids on this lot.</p>
        ) : (
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="border-b border-[#51463A] bg-[#302B24] text-left text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">
                <th className="py-1.5 pr-3">Team</th>
                <th className="py-1.5 pr-3 text-right">Amount</th>
                <th className="py-1.5 pr-3">Round</th>
                <th className="py-1.5 pr-3">Time</th>
                <th className="py-1.5">Entered by</th>
              </tr>
            </thead>
            <tbody>
              {state.bids.map((b) => (
                <tr key={b.id} className="border-b border-[#51463A]/50">
                  <td className="py-1.5 pr-3 font-mono font-bold">{code(b.team_id)}</td>
                  <td className="py-1.5 pr-3 text-right font-mono">{credits(b.amount)}</td>
                  <td className="py-1.5 pr-3">{b.bid_round}</td>
                  <td className="py-1.5 pr-3 font-mono text-[#9C8F7D]">{fmtTime(b.entered_at)}</td>
                  <td className="py-1.5 text-[#9C8F7D]">{b.entered_by ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {state.lifelines.length ? (
          <table className="mt-3 w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="border-b border-[#51463A] bg-[#302B24] text-left text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">
                <th className="py-1.5 pr-3">Team</th>
                <th className="py-1.5 pr-3">Lifeline</th>
                <th className="py-1.5 pr-3 text-right">Cost</th>
                <th className="py-1.5 pr-3">Time</th>
                <th className="py-1.5">Entered by</th>
              </tr>
            </thead>
            <tbody>
              {state.lifelines.map((l) => (
                <tr key={`${l.team_id}-${l.kind}`} className="border-b border-[#51463A]/50">
                  <td className="py-1.5 pr-3 font-mono font-bold">{code(l.team_id)}</td>
                  <td className="py-1.5 pr-3">{l.kind === 'hint' ? 'Hint' : `Extra time +${l.extra_seconds}s`}</td>
                  <td className="py-1.5 pr-3 text-right font-mono">{credits(l.cost)}</td>
                  <td className="py-1.5 pr-3 font-mono text-[#9C8F7D]">{fmtTime(l.used_at)}</td>
                  <td className="py-1.5 text-[#9C8F7D]">{l.entered_by ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </details>
  );
}
