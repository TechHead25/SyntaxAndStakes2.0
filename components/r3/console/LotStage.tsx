'use client';

import { useState } from 'react';
import type { R3Api } from '@/lib/r3/api';
import { secondsLeft } from '@/lib/r3/hooks';
import type { R3ConsoleState, R3Lot } from '@/lib/r3/types';
import { Badge, Button, ConfirmButton, Countdown, credits, Field, StatusChip, TextInput } from '../ui';
import { AnswerPanel } from './AnswerPanel';
import { BidGrid } from './BidGrid';

type Run = <T>(key: string, fn: () => Promise<T>, success?: string | ((r: T) => string)) => Promise<T | undefined>;

function num(v: string, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
}

/** Centre pane: the selected lot's controls, which change with its status. */
export function LotStage({
  api,
  state,
  lot,
  isAdmin,
  now,
  offset,
  run,
  busy,
  refresh,
}: {
  api: R3Api;
  state: R3ConsoleState;
  lot: R3Lot;
  isAdmin: boolean;
  now: number;
  offset: number;
  run: Run;
  busy: string | null;
  refresh: () => Promise<void>;
}) {
  const s = state.settings;
  const paused = state.event.paused_at;
  const frozen = state.event.frozen;
  const liveElsewhere = state.live_id !== null && state.live_id !== lot.id;
  const liveSeq = state.lots.find((l) => l.id === state.live_id)?.seq;
  const winner = state.teams.find((t) => t.team_id === lot.winner_team_id);
  const bidLeft = secondsLeft(lot.bid_ends_at, now, offset, paused);
  const solveLeft = secondsLeft(lot.solve_ends_at, now, offset, paused);
  const prioLeft = secondsLeft(lot.priority_ends_at, now, offset, paused);
  const inPriority = prioLeft !== null && prioLeft > 0;

  // Inputs keyed by lot so they reset when the selection changes.
  const [bidSecs, setBidSecs] = useState('');
  const [rebidSecs, setRebidSecs] = useState('');
  const [solveSecs, setSolveSecs] = useState('');
  const [prioSecs, setPrioSecs] = useState('');

  const roundBids = state.bids.filter((b) => b.bid_round === lot.bid_round);
  const top = roundBids.length ? Math.max(...roundBids.map((b) => b.amount)) : null;
  const topTeams = top === null ? [] : roundBids.filter((b) => b.amount === top);

  return (
    <div className="space-y-4">
      {/* Lot header */}
      <div className="rounded border border-[#51463A] bg-[#171511] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-bold text-[#C6A269]">LOT {lot.seq}</span>
          <StatusChip status={lot.status} />
          <Badge tone={lot.lot_type === 'hint' ? 'gold' : 'muted'}>{lot.lot_type === 'hint' ? 'Hint lot' : 'Priority lot'}</Badge>
          {lot.bid_round > 1 ? <Badge tone="red">Re-bid round {lot.bid_round}</Badge> : null}
        </div>
        <h3 className="mt-2 text-2xl font-bold text-[#EBD3AF]">{lot.title}</h3>
        {lot.teaser ? (
          <p className="mt-2 border-l-2 border-[#C6A269] pl-3 text-sm italic text-[#EBD3AF]">
            {s.riddle_mode ? 'Riddle: ' : 'Teaser (riddle mode off — teams see the title): '}
            {lot.teaser}
          </p>
        ) : null}
        <details className="mt-3 text-sm" open={lot.status === 'solving'}>
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">
            Question {lot.status === 'solving' || lot.status === 'closed' ? '(revealed to teams)' : '(hidden from teams until solving)'}
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-[#EBD3AF]">{lot.prompt || '—'}</p>
          {lot.hint ? (
            <p className="rounded mt-2 whitespace-pre-wrap border border-dashed border-[#C6A269] p-2 text-[#C6A269]">Hint: {lot.hint}</p>
          ) : null}
        </details>
      </div>

      {frozen ? (
        <p className="rounded border border-[#C43D32] p-3 text-sm text-[#f08072]">Round 3 is frozen. Nothing can change until an admin unfreezes it.</p>
      ) : null}

      {/* DRAFT → open bidding */}
      {lot.status === 'draft' ? (
        <div className="space-y-3">
          {liveElsewhere ? (
            <p className="rounded border border-[#C6A269] p-3 text-sm text-[#C6A269]">
              Lot {liveSeq} is still in progress. Close it before opening this one.
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr] sm:items-end">
            <Field label="Bid timer (seconds)">
              <TextInput
                inputMode="numeric"
                placeholder={String(lot.bid_seconds ?? s.bid_seconds)}
                value={bidSecs}
                onChange={(e) => setBidSecs(e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            <Button
              variant="primary"
              size="xl"
              disabled={liveElsewhere || frozen}
              busy={busy === 'open'}
              onClick={() =>
                void run('open', () => api.openBidding(lot.id, num(bidSecs, lot.bid_seconds ?? s.bid_seconds)), `Lot ${lot.seq}: bidding open`)
              }
            >
              Open bidding
            </Button>
          </div>
        </div>
      ) : null}

      {/* BIDDING */}
      {lot.status === 'bidding' ? (
        <div className="space-y-3">
          <Countdown label={lot.bid_round > 1 ? `Re-bid timer · round ${lot.bid_round}` : 'Bid timer'} seconds={bidLeft} paused={!!paused} size="lg" />
          {lot.eligible_team_ids ? (
            <p className="text-sm text-[#C6A269]">
              Tie! Only {state.teams.filter((t) => lot.eligible_team_ids?.includes(t.team_id)).map((t) => t.code).join(', ')} may bid in this round.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3 text-sm text-[#9C8F7D]">
            <span>
              Bids in: <b className="text-[#EBD3AF]">{roundBids.length}</b> /{' '}
              {lot.eligible_team_ids?.length ?? state.teams.length}
            </span>
            <span>
              Highest: <b className="text-[#C6A269]">{top === null ? '—' : credits(top)}</b>
              {topTeams.length > 1 ? <span className="ml-1 text-[#f08072]">(tie × {topTeams.length})</span> : null}
            </span>
            <span>Increment: {s.increment}</span>
          </div>
          <BidGrid
            key={lot.bid_round}
            api={api}
            lot={lot}
            teams={state.teams}
            bids={state.bids}
            increment={s.increment}
            disabled={frozen}
            onChanged={refresh}
          />
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr] sm:items-end">
            <Field label="Re-bid timer if tied">
              <TextInput
                inputMode="numeric"
                placeholder={String(s.rebid_seconds)}
                value={rebidSecs}
                onChange={(e) => setRebidSecs(e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            <Button
              variant="primary"
              size="xl"
              disabled={frozen}
              busy={busy === 'close-bid'}
              onClick={() =>
                void run('close-bid', () => api.closeBidding(lot.id, num(rebidSecs, s.rebid_seconds)), (r) =>
                  r === 'won' ? 'Bidding closed: we have a winner' : r === 'rebid' ? 'Tie: re-bid opened for the tied teams' : 'Bidding closed with no bids',
                )
              }
            >
              Close bidding
            </Button>
          </div>
        </div>
      ) : null}

      {/* AWARDED / SOLVING / CLOSED: winner banner */}
      {lot.status === 'awarded' || lot.status === 'solving' || lot.status === 'closed' ? (
        <div className={winner ? 'rounded border-2 border-[#C6A269] bg-[#2b2418] p-4 text-center' : 'rounded border border-[#51463A] p-4 text-center'}>
          {winner ? (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">Sold to</p>
              <p className="mt-1 text-4xl font-bold text-[#C6A269]">
                {winner.code} · {winner.name}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#EBD3AF]">{credits(lot.winning_bid)} credits</p>
            </>
          ) : (
            <p className="text-2xl font-bold text-[#9C8F7D]">No winner — no bids were placed</p>
          )}
        </div>
      ) : null}

      {lot.status === 'awarded' ? (
        <div className="space-y-3">
          {lot.lot_type === 'hint' && winner && lot.hint ? (
            <p className="rounded border border-dashed border-[#C6A269] p-3 text-sm text-[#C6A269]">
              Hint lot — hand this hint to {winner.code} on paper (it also appears on their team screen when solving starts): <b>{lot.hint}</b>
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Solve time (seconds)">
              <TextInput
                inputMode="numeric"
                placeholder={String(lot.solve_seconds ?? s.solve_seconds)}
                value={solveSecs}
                onChange={(e) => setSolveSecs(e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            {lot.lot_type === 'priority' && winner && s.answer_mode === 'priority_then_all' ? (
              <Field label="Priority window (seconds)" hint="Only the winner may answer during this window.">
                <TextInput
                  inputMode="numeric"
                  placeholder={String(s.priority_seconds)}
                  value={prioSecs}
                  onChange={(e) => setPrioSecs(e.target.value.replace(/\D/g, ''))}
                />
              </Field>
            ) : (
              <p className="self-end pb-2 text-xs text-[#9C8F7D]">
                {s.answer_mode === 'winner_only' ? 'Answer mode: only the winning team answers.' : 'No priority window for this lot.'}
              </p>
            )}
          </div>
          <Button
            variant="primary"
            size="xl"
            disabled={frozen}
            busy={busy === 'solve'}
            onClick={() => {
              const solve = num(solveSecs, lot.solve_seconds ?? s.solve_seconds);
              const prio = lot.lot_type === 'priority' && winner && s.answer_mode === 'priority_then_all'
                ? Math.min(prioSecs === '' ? s.priority_seconds : Number(prioSecs), solve)
                : null;
              void run('solve', () => api.startSolving(lot.id, solve, prio), `Lot ${lot.seq}: solving started`);
            }}
          >
            Start solving
          </Button>
          <div className="flex justify-end">
            <ConfirmButton variant="secondary" size="sm" disabled={frozen} busy={busy === 'close'} onConfirm={() => void run('close', () => api.closeLot(lot.id), `Lot ${lot.seq} closed`)}>
              Skip solving &amp; close lot
            </ConfirmButton>
          </div>
        </div>
      ) : null}

      {lot.status === 'solving' || lot.status === 'closed' ? (
        <div className="space-y-3">
          {lot.status === 'solving' ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <Countdown label="Solve time" seconds={solveLeft} paused={!!paused} size="lg" />
              {lot.priority_ends_at ? <Countdown label="Priority window" seconds={prioLeft} paused={!!paused} size="lg" /> : null}
            </div>
          ) : null}
          <h4 className="text-base font-semibold text-[#EBD3AF]">
            Answers &amp; marking <span className="font-normal normal-case tracking-normal text-[#9C8F7D]">· +100 correct, +20 fastest correct</span>
          </h4>
          <AnswerPanel
            api={api}
            lot={lot}
            teams={state.teams}
            answers={state.answers}
            lifelines={state.lifelines}
            settings={s}
            inPriority={inPriority}
            solveOver={solveLeft === 0}
            run={run}
            busy={busy}
          />
          {lot.status === 'solving' ? (
            <ConfirmButton variant="primary" size="xl" disabled={frozen} busy={busy === 'close'} confirmLabel="Click again to close the lot" onConfirm={() => void run('close', () => api.closeLot(lot.id), `Lot ${lot.seq} closed`)}>
              Close lot
            </ConfirmButton>
          ) : null}
        </div>
      ) : null}

      {isAdmin && lot.status !== 'draft' ? (
        <div className="rounded flex items-center justify-between gap-3 border border-[#C43D32]/50 p-3">
          <p className="text-xs text-[#9C8F7D]">
            <b className="text-[#f08072]">Admin undo:</b> deletes this lot&apos;s bids, answers and lifelines and returns it to draft. Wallets refund automatically.
          </p>
          <ConfirmButton size="sm" disabled={frozen} busy={busy === 'reset'} onConfirm={() => void run('reset', () => api.resetLot(lot.id), `Lot ${lot.seq} reset to draft`)}>
            Reset lot
          </ConfirmButton>
        </div>
      ) : null}
    </div>
  );
}
