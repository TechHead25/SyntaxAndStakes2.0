'use client';

import { useCallback, useEffect, useState } from 'react';
import { Timer } from '@/components/Timer';
import {
  setMockDisplayScenario,
  subscribeMockSync,
  type MockDisplayScenario,
} from '@/lib/mock';
import { usePoll } from '@/lib/usePoll';
import type {
  BoardKind,
  DisplayLeaderboard,
  DisplayLot,
  DisplayR1Row,
  DisplayR2Row,
  DisplayR3Row,
  DisplayState,
} from '@/lib/types';

export interface ProjectorDisplayProps {
  devMockEnabled: boolean;
  initialScenario?: MockDisplayScenario;
}

const MOCK_SCENARIOS: Array<{ value: MockDisplayScenario; label: string }> = [
  { value: 'live', label: 'Live Synced State' },
  { value: 'waiting', label: 'Waiting for Event' },
  { value: 'timer', label: 'Active Global Timer' },
  { value: 'paused', label: 'Paused Timer' },
  { value: 'r2_drop', label: 'Round 2 Drop' },
  { value: 'r3_bidding', label: 'Round 3 Bidding' },
  { value: 'r3_awarded', label: 'Round 3 Awarded' },
  { value: 'r3_awarded_none', label: 'Round 3 Awarded (No Bids)' },
  { value: 'r3_solving', label: 'Round 3 Solving' },
  { value: 'board_0', label: 'Board: 0 Teams' },
  { value: 'board_1', label: 'Board: 1 Team' },
  { value: 'board_few', label: 'Board: 2 Teams' },
  { value: 'board_5', label: 'Board: 5 Teams' },
  { value: 'board_r3', label: 'Board: R3 (15 Teams)' },
  { value: 'board_r2', label: 'Board: R2 (20 Teams)' },
  { value: 'board_r1', label: 'Board: R1 (30 Teams)' },
  { value: 'board_50', label: 'Board: R1 (50 Teams)' },
  { value: 'network_error', label: 'Simulated Network Failure' },
];

type AnyLeaderboardRow = DisplayR1Row | DisplayR2Row | DisplayR3Row;
type DensityTier = 'compactHero' | 'medium' | 'dense';

interface TierTokens {
  rowPad: string;
  rank: string;
  code: string;
  team: string;
  meta: string;
  score: string;
  scoreLabel: string;
  statusText: string;
}

function getDensityTier(rowsInColumn: number): DensityTier {
  if (rowsInColumn <= 5) return 'compactHero';
  if (rowsInColumn <= 11) return 'medium';
  return 'dense';
}

const TIER_TOKENS: Record<DensityTier, TierTokens> = {
  compactHero: {
    rowPad: 'px-6 py-5 2xl:px-8 2xl:py-6',
    rank: 'w-14 text-3xl 2xl:w-20 2xl:text-4xl',
    code: 'text-sm 2xl:text-base',
    team: 'text-2xl 2xl:text-3xl',
    meta: 'text-xs 2xl:text-sm',
    score: 'text-3xl 2xl:text-5xl',
    scoreLabel: 'text-xs 2xl:text-sm',
    statusText: 'text-xs 2xl:text-sm',
  },
  medium: {
    rowPad: 'px-4 py-1.5 2xl:px-6 2xl:py-2',
    rank: 'w-12 text-xl 2xl:w-16 2xl:text-2xl',
    code: 'text-xs 2xl:text-sm',
    team: 'text-lg 2xl:text-2xl',
    meta: 'text-[11px] 2xl:text-sm',
    score: 'text-xl 2xl:text-3xl',
    scoreLabel: 'text-[10px] 2xl:text-xs',
    statusText: 'text-xs 2xl:text-xs',
  },
  dense: {
    rowPad: 'px-4 py-0 2xl:px-5 2xl:py-0.5',
    rank: 'w-11 text-base 2xl:w-14 2xl:text-xl',
    code: 'text-xs 2xl:text-sm',
    team: 'text-sm 2xl:text-xl',
    meta: 'text-[11px] 2xl:text-xs',
    score: 'text-lg 2xl:text-2xl',
    scoreLabel: 'hidden 2xl:inline text-[10px]',
    statusText: 'text-[11px] 2xl:text-xs',
  },
};

function formatClockTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getRankTone(rank: number): {
  text: string;
  rail: string;
} {
  if (rank === 1) {
    return {
      text: 'text-[#C6A269]',
      rail: 'border-l-4 border-l-[#C6A269]',
    };
  }
  if (rank === 2) {
    return {
      text: 'text-[#D4D4D8]',
      rail: 'border-l-4 border-l-[#D4D4D8]',
    };
  }
  if (rank === 3) {
    return {
      text: 'text-[#C2855A]',
      rail: 'border-l-4 border-l-[#C2855A]',
    };
  }
  return {
    text: 'text-[#9C8F7D]',
    rail: 'border-l-4 border-l-transparent',
  };
}

function getBoardMeta(board: BoardKind): {
  suit: string;
  title: string;
} {
  if (board === 'r1') {
    return { suit: '♦', title: '01 / HOUSIE STANDINGS' };
  }
  if (board === 'r2') {
    return { suit: '♠', title: '02 / CHAOS STANDINGS' };
  }
  return { suit: '♥', title: '03 / AUCTION STANDINGS' };
}

function isContiguousQualification(rows: AnyLeaderboardRow[]): boolean {
  let seenUnqualified = false;
  let hasAny = false;
  for (const row of rows) {
    const q = 'qualified' in row && Boolean(row.qualified);
    if (q) {
      hasAny = true;
      if (seenUnqualified) return false;
    } else {
      seenUnqualified = true;
    }
  }
  return hasAny;
}

function FlatScoreboardRow({
  board,
  row,
  tokens,
  showCutoffAfter,
  compactMeta,
}: {
  board: BoardKind;
  row: AnyLeaderboardRow;
  tokens: TierTokens;
  showCutoffAfter: boolean;
  compactMeta: boolean;
}) {
  const rankStyle = getRankTone(row.rank);
  const isQualified = 'qualified' in row && Boolean(row.qualified);
  const isTop3 = row.rank <= 3;

  const primaryScore =
    board === 'r1'
      ? (row as DisplayR1Row).score
      : board === 'r2'
        ? ((row as DisplayR2Row).avg_total ?? '—')
        : (row as DisplayR3Row).points;

  const scoreUnit = board === 'r1' ? 'PTS' : board === 'r2' ? 'AVG' : 'PTS';

  return (
    <div
      role="listitem"
      data-testid="leaderboard-row"
      className={`relative flex min-h-0 items-center justify-between gap-3 odd:bg-[#24211C]/70 even:bg-[#171511]/45 ${rankStyle.rail} ${tokens.rowPad} ${
        showCutoffAfter ? 'border-b-2 border-b-[#43866A]' : ''
      }`}
    >
      {/* Left: Rank + Code + Team Name */}
      <div className="flex min-w-0 flex-1 items-center gap-3 2xl:gap-4">
        <span
          className={`ss-font-display shrink-0 font-bold tabular-nums leading-none ${tokens.rank} ${rankStyle.text}`}
        >
          #{row.rank}
        </span>

        <span
          className={`shrink-0 font-mono font-bold tracking-wide text-[#C6A269] ${tokens.code}`}
        >
          {row.code}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2.5">
            <span
              className={`truncate font-bold tracking-wide text-[#EBD3AF] ${tokens.team}`}
            >
              {row.name}
            </span>
          </div>
          {board === 'r2' && (row as DisplayR2Row).theme ? (
            <p className={`truncate text-[#9C8F7D]/85 ${tokens.meta}`}>
              {(row as DisplayR2Row).theme}
            </p>
          ) : null}
        </div>
      </div>

      {/* Right: Secondary Info (omitted when constrained) + Dominant Score + Light Qualified Indicator */}
      <div className="flex shrink-0 items-center gap-4 2xl:gap-6">
        {board === 'r1' && !compactMeta ? (
          <span
            className={`hidden font-mono tabular-nums text-[#9C8F7D]/65 lg:inline ${tokens.meta}`}
          >
            {formatClockTime((row as DisplayR1Row).submitted_at)}
          </span>
        ) : board === 'r2' ? (
          <span
            className={`hidden font-mono tabular-nums text-[#9C8F7D]/80 sm:inline ${tokens.meta}`}
          >
            Integration:{' '}
            <strong className="font-semibold text-[#EBD3AF]/90">
              {(row as DisplayR2Row).avg_integration ?? '—'}
            </strong>
          </span>
        ) : board === 'r3' ? (
          <div
            className={`hidden items-center gap-3 font-mono tabular-nums text-[#9C8F7D]/80 sm:flex ${tokens.meta}`}
          >
            <span>
              Solves:{' '}
              <strong className="font-semibold text-[#EBD3AF]/90">
                {(row as DisplayR3Row).solves}
              </strong>
            </span>
            <span>
              Credits:{' '}
              <strong className="font-semibold text-[#C6A269]">
                {(row as DisplayR3Row).credits_left}
              </strong>
            </span>
          </div>
        ) : null}

        <div className="flex min-w-[3.5rem] items-baseline justify-end gap-1.5 text-right">
          <span
            className={`font-mono font-extrabold tabular-nums leading-none ${tokens.score} ${
              isTop3 ? 'text-[#C6A269]' : 'text-[#EBD3AF]'
            }`}
          >
            {primaryScore}
          </span>
          <span
            className={`font-bold uppercase tracking-wider text-[#9C8F7D]/75 ${tokens.scoreLabel}`}
          >
            {scoreUnit}
          </span>
        </div>

        {board !== 'r3' ? (
          <div className="flex w-16 justify-end 2xl:w-20">
            {isQualified ? (
              <span
                className={`inline-flex items-center gap-1 font-mono font-bold uppercase tracking-wider text-[#43866A] ${tokens.statusText}`}
              >
                <span aria-hidden="true">✓</span>
                <span>QUAL</span>
              </span>
            ) : (
              <span className="font-mono text-xs text-[#51463A]">—</span>
            )}
          </div>
        ) : null}
      </div>

      {showCutoffAfter ? (
        <span className="pointer-events-none absolute right-3 -bottom-2.5 z-10 rounded bg-[#43866A] px-2 py-0 text-[9px] font-bold uppercase tracking-widest text-[#EBD3AF]">
          Advancing Cutoff
        </span>
      ) : null}
    </div>
  );
}

function LeaderboardBoard({
  leaderboard,
  maxRows,
}: {
  leaderboard: DisplayLeaderboard;
  maxRows: 15 | 30;
}) {
  const [pageState, setPageState] = useState<{
    board: BoardKind;
    page: number;
  }>({ board: leaderboard.board, page: 0 });

  const allRows = leaderboard.rows;
  const totalPages = Math.max(1, Math.ceil(allRows.length / maxRows));
  const rawPage = pageState.board === leaderboard.board ? pageState.page : 0;
  const currentPage = Math.min(rawPage, totalPages - 1);
  const startIdx = currentPage * maxRows;
  const rows = allRows.slice(startIdx, startIdx + maxRows);

  // Keyboard page navigation (ArrowLeft / ArrowRight) when multi-page
  const goToPage = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, next));
      setPageState({ board: leaderboard.board, page: clamped });
    },
    [leaderboard.board, totalPages],
  );

  useEffect(() => {
    if (totalPages <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        goToPage(currentPage + 1);
      } else if (e.key === 'ArrowLeft') {
        goToPage(currentPage - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPage, goToPage, totalPages]);

  const confirmedQualifiedCount = allRows.filter(
    (r) => 'qualified' in r && Boolean(r.qualified),
  ).length;
  const hasConfirmedQualifiers = confirmedQualifiedCount > 0;
  const contiguousQualification = isContiguousQualification(allRows);
  const hiddenQualifiedCount = allRows.reduce(
    (acc, row, idx) =>
      (idx < startIdx || idx >= startIdx + maxRows) &&
      'qualified' in row &&
      Boolean(row.qualified)
        ? acc + 1
        : acc,
    0,
  );

  const split = rows.length > 15;
  const midpoint = split ? Math.ceil(rows.length / 2) : rows.length;
  const chunks = split
    ? [
        { items: rows.slice(0, midpoint), offset: 0 },
        { items: rows.slice(midpoint), offset: midpoint },
      ]
    : [{ items: rows, offset: 0 }];

  const rowsPerColumn = split ? midpoint : rows.length;
  const tier = getDensityTier(rowsPerColumn);
  const tokens = TIER_TOKENS[tier];
  const boardMeta = getBoardMeta(leaderboard.board);
  const isCompactHero = allRows.length > 0 && allRows.length <= 5;
  const compactMeta = split || rowsPerColumn >= 13;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 2xl:gap-3.5">
      {/* Broadcast Title & Qualification Summary */}
      <div className="shrink-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.24em] text-[#C6A269] 2xl:text-xs">
              <span className="text-[#C43D32]" aria-hidden="true">
                {boardMeta.suit}
              </span>
              <span>Live Tournament Scoreboard</span>
            </div>
            <h2 className="ss-font-display text-3xl uppercase leading-none tracking-wide text-[#EBD3AF] 2xl:text-5xl">
              {boardMeta.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {allRows.length > maxRows ? (
              <div className="flex items-center gap-2 rounded border border-[#51463A] bg-[#24211C] px-2.5 py-1 text-xs">
                <span className="font-mono text-[#EBD3AF]">
                  Rows {startIdx + 1}–{startIdx + rows.length} of {allRows.length}
                  {hiddenQualifiedCount > 0
                    ? ` · ${hiddenQualifiedCount} qualified off-screen`
                    : ''}
                </span>
                <div className="flex items-center gap-1 border-l border-[#51463A] pl-2">
                  {Array.from({ length: totalPages }, (_, pageIdx) => {
                    const pStart = pageIdx * maxRows + 1;
                    const pEnd = Math.min(
                      (pageIdx + 1) * maxRows,
                      allRows.length,
                    );
                    return (
                      <button
                        key={pageIdx}
                        type="button"
                        onClick={() => goToPage(pageIdx)}
                        className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269] ${
                          currentPage === pageIdx
                            ? 'bg-[#C6A269] text-[#171511]'
                            : 'bg-[#171511] text-[#9C8F7D] hover:text-[#EBD3AF]'
                        }`}
                      >
                        {pStart}–{pEnd}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {leaderboard.qualify_n !== null ? (
              hasConfirmedQualifiers ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-[#43866A] bg-[#43866A]/25 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#EBD3AF] 2xl:text-sm">
                    ✓ Confirmed Qualified: {confirmedQualifiedCount}
                  </span>
                  <span className="rounded border border-[#51463A] bg-[#24211C] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#C6A269] 2xl:text-sm">
                    {contiguousQualification
                      ? `Target: Top ${leaderboard.qualify_n}`
                      : `Manual Selection · Target ${leaderboard.qualify_n}`}
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-[#C6A269]/70 bg-[#24211C] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#C6A269] 2xl:text-sm">
                    Provisional Target: Top {leaderboard.qualify_n}
                  </span>
                  <span className="rounded border border-[#51463A] bg-[#171511] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#9C8F7D] 2xl:text-xs">
                    Awaiting Decision
                  </span>
                </div>
              )
            ) : (
              <span className="rounded border border-[#C6A269]/70 bg-[#24211C] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#C6A269] 2xl:text-sm">
                Championship Finals · {allRows.length} Teams
              </span>
            )}
          </div>
        </div>

        {/* Thin Poster Checkerboard Rule */}
        <div className="ss-checkerboard mt-2 h-1.5 w-full opacity-75 2xl:mt-2.5" />
      </div>

      {/* Unified Cohesive Scoreboard Surface */}
      {rows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded border border-[#51463A]/80 bg-[#24211C]/70 p-8">
          <div className="text-center">
            <p className="ss-font-display text-3xl uppercase tracking-wide text-[#EBD3AF]">
              No Standings Recorded Yet
            </p>
            <p className="mt-2 text-sm text-[#9C8F7D]">
              Verified scores will appear live once submissions are processed.
            </p>
          </div>
        </div>
      ) : isCompactHero ? (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center">
          <div
            role="list"
            aria-label="Tournament standings"
            className="divide-y divide-[#51463A]/50 overflow-hidden rounded border border-[#51463A] bg-[#24211C]/85"
          >
            {rows.map((row, idxInChunk) => {
              const globalIdx = startIdx + idxInChunk;
              const isQualified = 'qualified' in row && Boolean(row.qualified);
              const nextGlobalRow = allRows[globalIdx + 1];
              const nextIsQualified =
                nextGlobalRow !== undefined &&
                'qualified' in nextGlobalRow &&
                Boolean(nextGlobalRow.qualified);
              const showCutoffAfter =
                contiguousQualification &&
                isQualified &&
                nextGlobalRow !== undefined &&
                !nextIsQualified;

              return (
                <FlatScoreboardRow
                  key={`${row.rank}-${row.code}`}
                  board={leaderboard.board}
                  row={row}
                  tokens={tokens}
                  showCutoffAfter={showCutoffAfter}
                  compactMeta={false}
                />
              );
            })}
          </div>
        </div>
      ) : (
        <div
          className={`grid min-h-0 flex-1 w-full ${
            split ? 'grid-cols-1 gap-5 lg:grid-cols-2 2xl:gap-6' : 'grid-cols-1'
          }`}
        >
          {chunks.map((chunk, colIdx) => (
            <div
              key={colIdx}
              role="list"
              aria-label={`Tournament standings column ${colIdx + 1}`}
              className="grid min-h-0 flex-1 divide-y divide-[#51463A]/45 overflow-hidden rounded border border-[#51463A]/80 bg-[#24211C]/75"
              style={{
                gridTemplateRows: `repeat(${chunk.items.length}, minmax(0, 1fr))`,
              }}
            >
              {chunk.items.map((row, idxInChunk) => {
                const globalIdx = startIdx + chunk.offset + idxInChunk;
                const isQualified =
                  'qualified' in row && Boolean(row.qualified);
                const nextGlobalRow = allRows[globalIdx + 1];
                const nextIsQualified =
                  nextGlobalRow !== undefined &&
                  'qualified' in nextGlobalRow &&
                  Boolean(nextGlobalRow.qualified);
                const showCutoffAfter =
                  contiguousQualification &&
                  isQualified &&
                  nextGlobalRow !== undefined &&
                  !nextIsQualified;

                return (
                  <FlatScoreboardRow
                    key={`${row.rank}-${row.code}`}
                    board={leaderboard.board}
                    row={row}
                    tokens={tokens}
                    showCutoffAfter={showCutoffAfter}
                    compactMeta={compactMeta}
                  />
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LotStage({
  lot,
  pausedAt,
  serverNow,
}: {
  lot: DisplayLot;
  pausedAt: string | null;
  serverNow: string | null;
}) {
  const promptIsLong = (lot.prompt?.length ?? 0) > 260;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col justify-center gap-6 rounded border border-[#51463A] bg-[#24211C] p-8 2xl:p-12">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#51463A] pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded border border-[#C6A269] bg-[#171511] px-3.5 py-1 font-mono text-sm font-bold uppercase tracking-wider text-[#C6A269]">
            LOT #{lot.seq}
          </span>
          <span className="rounded border border-[#51463A] bg-[#171511] px-3 py-1 text-xs font-bold uppercase tracking-widest text-[#EBD3AF]">
            {lot.lot_type === 'priority' ? 'Priority Lot' : 'Hint Lot'}
          </span>
          {lot.bid_round > 1 && lot.status === 'bidding' ? (
            <span className="rounded border border-[#C6A269] bg-[#C6A269]/20 px-3 py-1 text-xs font-bold uppercase tracking-widest text-[#C6A269]">
              Re-bid Round {lot.bid_round}
            </span>
          ) : null}
        </div>

        <span
          className={`rounded border px-3.5 py-1 text-xs font-bold uppercase tracking-[0.18em] ${
            lot.status === 'bidding'
              ? 'border-[#C43D32] bg-[#C43D32] text-[#EBD3AF]'
              : lot.status === 'awarded'
                ? 'border-[#C6A269] bg-[#C6A269] text-[#171511]'
                : 'border-[#43866A] bg-[#43866A] text-[#EBD3AF]'
          }`}
        >
          {lot.status}
        </span>
      </div>

      {lot.status === 'bidding' ? (
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-3 lg:col-span-7">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#C6A269]">
              03 / AUCTION · LIVE TEASER
            </p>
            <h2 className="ss-font-display text-3xl uppercase leading-tight tracking-wide text-[#EBD3AF] 2xl:text-5xl">
              {lot.teaser || `Challenge Lot #${lot.seq}`}
            </h2>
          </div>
          <div className="border-t border-[#51463A] pt-6 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
            <Timer
              label="Bidding Closes In"
              endsAt={lot.bid_ends_at}
              pausedAt={pausedAt}
              serverNow={serverNow}
              syncServerClock={false}
              size="projector"
              theme="dark"
            />
          </div>
        </div>
      ) : null}

      {lot.status === 'awarded' ? (
        <div className="space-y-6">
          <p className="text-xl font-medium text-[#9C8F7D] 2xl:text-2xl">
            {lot.teaser}
          </p>
          <div className="rounded border border-[#C6A269]/60 bg-[#171511] p-6 2xl:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#C6A269]">
              Auction Result
            </p>
            {lot.winner ? (
              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-4">
                <div>
                  <span className="font-mono text-3xl font-bold text-[#EBD3AF] 2xl:text-5xl">
                    {lot.winner.code}
                  </span>
                  <span className="ss-font-display ml-4 text-3xl uppercase tracking-wide text-[#EBD3AF] 2xl:text-5xl">
                    {lot.winner.name}
                  </span>
                </div>
                <span className="font-mono text-3xl font-bold text-[#C6A269] 2xl:text-5xl">
                  {lot.winning_bid ?? 0} CREDITS
                </span>
              </div>
            ) : (
              <div className="mt-3">
                <p className="ss-font-display text-3xl uppercase tracking-wide text-[#EBD3AF] 2xl:text-4xl">
                  No Winner — Awarded Without Bids
                </p>
                <p className="mt-2 text-sm text-[#9C8F7D] 2xl:text-base">
                  Open to all Round 3 finalists with no priority lock when solving begins.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {lot.status === 'solving' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="ss-font-display text-3xl uppercase tracking-wide text-[#EBD3AF] 2xl:text-4xl">
              {lot.title ?? `Lot #${lot.seq}`}
            </h2>
            {lot.winner ? (
              <span className="rounded border border-[#C6A269] bg-[#171511] px-3.5 py-1 font-mono text-sm font-bold text-[#C6A269]">
                Winner: {lot.winner.code} ({lot.winner.name}) ·{' '}
                {lot.winning_bid ?? 0} Credits
              </span>
            ) : (
              <span className="rounded border border-[#51463A] bg-[#171511] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#EBD3AF]">
                Open to All Finalists
              </span>
            )}
          </div>

          <div className="rounded border border-[#51463A] bg-[#171511] p-6 2xl:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#C6A269]">
              Challenge Prompt
            </p>
            <div className="mt-3 max-h-[34vh] overflow-y-auto pr-2">
              <p
                className={`whitespace-pre-wrap leading-relaxed text-[#EBD3AF] ${
                  promptIsLong
                    ? 'text-base 2xl:text-xl'
                    : 'text-lg 2xl:text-2xl'
                }`}
              >
                {lot.prompt}
              </p>
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div className="rounded border border-[#51463A] bg-[#171511] p-5">
              <Timer
                label="Solve Time Remaining"
                endsAt={lot.solve_ends_at ?? null}
                pausedAt={pausedAt}
                serverNow={serverNow}
                syncServerClock={false}
                size="large"
                theme="dark"
              />
            </div>

            {lot.priority_ends_at ? (
              <div className="rounded border border-[#C6A269] bg-[#C6A269]/10 p-5">
                <Timer
                  label="Winner Priority Window"
                  endsAt={lot.priority_ends_at}
                  pausedAt={pausedAt}
                  serverNow={serverNow}
                  syncServerClock={false}
                  size="large"
                  theme="dark"
                />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ProjectorDisplay({
  devMockEnabled,
  initialScenario = 'live',
}: ProjectorDisplayProps) {
  const [scenario, setScenario] = useState<MockDisplayScenario>(() => {
    if (devMockEnabled) {
      setMockDisplayScenario(initialScenario);
      return initialScenario;
    }
    return 'live';
  });

  const {
    data: displayState,
    error: pollError,
    refresh,
  } = usePoll<DisplayState>('display_state', {}, 2000);

  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [maxLeaderboardRows, setMaxLeaderboardRows] = useState<15 | 30>(15);

  useEffect(() => {
    if (!devMockEnabled || scenario !== 'live') return;
    return subscribeMockSync(() => {
      void refresh();
    });
  }, [devMockEnabled, refresh, scenario]);

  useEffect(() => {
    const updateViewportCap = () => {
      const largeStage =
        window.innerWidth >= 1500 && window.innerHeight >= 860;
      setMaxLeaderboardRows(largeStage ? 30 : 15);
    };
    const id = window.setTimeout(updateViewportCap, 0);
    window.addEventListener('resize', updateViewportCap);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('resize', updateViewportCap);
    };
  }, []);

  useEffect(() => {
    if (!displayState?.server_now || pollError) return;
    const id = window.setTimeout(() => {
      setLastSyncedAt(displayState.server_now);
    }, 0);
    return () => window.clearTimeout(id);
  }, [displayState?.server_now, pollError]);

  useEffect(() => {
    const onChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const handleScenarioChange = (next: MockDisplayScenario) => {
    if (!devMockEnabled) return;
    setMockDisplayScenario(next);
    setScenario(next);
    void refresh();
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenEnabled) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen requests require user gesture; ignore browser refusal.
    }
  };

  const event = displayState?.event;
  const timer = displayState?.timer;
  const drops = displayState?.drops;
  const lot = displayState?.lot ?? null;
  const leaderboard = displayState?.leaderboard ?? null;
  const serverNow = displayState?.server_now ?? null;

  const isPaused = Boolean(event?.paused_at);
  const isStale = Boolean(pollError);
  const showDevControls =
    devMockEnabled && process.env.NODE_ENV === 'development' && !isFullscreen;

  const roundLabel =
    !event || event.round === 0
      ? 'PRE-EVENT'
      : event.round === 1
        ? '01 / HOUSIE'
        : event.round === 2
          ? '02 / CHAOS'
          : '03 / AUCTION';

  const roundStatusSuffix =
    event?.round === 1
      ? event.r1_open
        ? 'OPEN'
        : 'CLOSED'
      : event?.round === 2
        ? event.r2_open
          ? 'OPEN'
          : 'CLOSED'
        : event?.round === 3
          ? 'LIVE'
          : 'STANDBY';

  const hasTimer = Boolean(timer?.ends_at);
  const showDropStage =
    !leaderboard &&
    !lot &&
    Boolean(drops?.latest) &&
    (event?.round === 2 || !hasTimer);

  const showTimerStage =
    !leaderboard && !lot && !showDropStage && (hasTimer || isPaused);

  const dropBodyIsLong = (drops?.latest?.body?.length ?? 0) > 220;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#171511] text-[#EBD3AF] select-none">
      {/* Minimal Broadcast Header */}
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[#51463A]/80 bg-[#171511] px-6 py-2 2xl:px-10 2xl:py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="ss-font-display text-lg tracking-wide text-[#EBD3AF] 2xl:text-2xl">
              SYNTAX &amp; STAKES
            </span>
            <span className="ss-font-display inline-block -rotate-2 rounded border border-[#C43D32] bg-[#C43D32] px-1.5 py-0.5 text-xs leading-none text-[#EBD3AF] 2xl:text-sm">
              2.0
            </span>
          </div>

          <span className="h-4 w-px bg-[#51463A]" aria-hidden="true" />

          <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#C6A269] 2xl:text-sm">
            {roundLabel} · {roundStatusSuffix}
          </span>

          {isPaused ? (
            <span className="rounded border border-[#C43D32] bg-[#C43D32] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#EBD3AF]">
              PAUSED
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          {timer?.ends_at && !showTimerStage ? (
            <div className="rounded border border-[#51463A] bg-[#24211C] px-3 py-1">
              <Timer
                label={timer.label}
                endsAt={timer.ends_at}
                pausedAt={timer.paused_at}
                serverNow={serverNow}
                syncServerClock={false}
                size="compact"
                theme="dark"
              />
            </div>
          ) : null}

          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
              isStale
                ? 'border-[#C43D32] bg-[#C43D32]/20 text-[#EBD3AF]'
                : displayState
                  ? devMockEnabled
                    ? 'border-[#C6A269]/60 bg-[#24211C] text-[#C6A269]'
                    : 'border-[#43866A] bg-[#43866A]/20 text-[#EBD3AF]'
                  : 'border-[#51463A] bg-[#24211C] text-[#9C8F7D]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                isStale
                  ? 'bg-[#C43D32]'
                  : displayState
                    ? devMockEnabled
                      ? 'bg-[#C6A269]'
                      : 'bg-[#43866A]'
                    : 'bg-[#9C8F7D]'
              }`}
            />
            {isStale
              ? 'STALE'
              : displayState
                ? devMockEnabled
                  ? scenario === 'live'
                    ? 'MOCK SYNC'
                    : 'MOCK PREVIEW'
                  : 'LIVE'
                : 'SYNCING'}
          </span>

          {showDevControls ? (
            <select
              aria-label="Dev mock display scenario"
              value={scenario}
              onChange={(e) =>
                handleScenarioChange(e.target.value as MockDisplayScenario)
              }
              className="rounded border border-[#C6A269]/60 bg-[#24211C] px-2 py-0.5 text-[11px] font-medium text-[#C6A269] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269]"
            >
              {MOCK_SCENARIOS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Mock: {opt.label}
                </option>
              ))}
            </select>
          ) : null}

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="rounded border border-[#51463A]/80 bg-[#24211C] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#9C8F7D] transition-colors hover:border-[#C6A269] hover:text-[#EBD3AF] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269]"
          >
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
        </div>
      </header>

      {isStale ? (
        <div
          role="status"
          className="shrink-0 border-b border-[#C43D32] bg-[#C43D32]/20 px-6 py-2 text-xs font-medium text-[#EBD3AF] 2xl:px-10"
        >
          Connection interrupted ({pollError}). Showing last synchronized state from{' '}
          {formatClockTime(lastSyncedAt)}. Retrying automatically…
        </div>
      ) : null}

      {/* Main Presentation Stage */}
      <main className="flex min-h-0 flex-1 flex-col justify-center overflow-hidden px-6 py-2.5 2xl:px-10 2xl:py-5">
        {leaderboard ? (
          <LeaderboardBoard
            leaderboard={leaderboard}
            maxRows={maxLeaderboardRows}
          />
        ) : lot ? (
          <LotStage
            lot={lot}
            pausedAt={event?.paused_at ?? null}
            serverNow={serverNow}
          />
        ) : showDropStage && drops?.latest ? (
          <div className="mx-auto grid w-full max-w-6xl gap-6 lg:grid-cols-12">
            <div className="flex flex-col justify-between rounded border border-[#51463A] border-t-4 border-t-[#C43D32] bg-[#24211C] p-8 lg:col-span-8 2xl:p-10">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#51463A] pb-4">
                  <span className="rounded border border-[#C6A269] bg-[#171511] px-3 py-1 font-mono text-xs font-bold uppercase tracking-[0.18em] text-[#C6A269]">
                    02 / CHAOS · DROP {drops.latest.id} OF {drops.total}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-[#9C8F7D]">
                    Released {formatClockTime(drops.latest.release_at)}
                  </span>
                </div>
                <h2 className="ss-font-display mt-5 text-3xl uppercase tracking-wide text-[#EBD3AF] 2xl:text-5xl">
                  {drops.latest.title}
                </h2>
                <div className="mt-4 max-h-[38vh] overflow-y-auto pr-2">
                  <p
                    className={`whitespace-pre-wrap leading-relaxed text-[#EBD3AF]/90 ${
                      dropBodyIsLong
                        ? 'text-lg 2xl:text-xl'
                        : 'text-xl 2xl:text-2xl'
                    }`}
                  >
                    {drops.latest.body}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-6 rounded border border-[#51463A] bg-[#24211C] p-8 lg:col-span-4">
              {timer?.ends_at ? (
                <Timer
                  label={timer.label ?? 'Round 2 Remaining'}
                  endsAt={timer.ends_at}
                  pausedAt={timer.paused_at}
                  serverNow={serverNow}
                  syncServerClock={false}
                  size="large"
                  theme="dark"
                />
              ) : null}

              <div className="border-t border-[#51463A] pt-6">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#9C8F7D]">
                  Next Drop
                </p>
                {drops.next_at ? (
                  <div className="mt-3 space-y-2">
                    <Timer
                      endsAt={drops.next_at}
                      pausedAt={event?.paused_at ?? null}
                      serverNow={serverNow}
                      syncServerClock={false}
                      size="large"
                      theme="dark"
                    />
                    <p className="font-mono text-xs tabular-nums text-[#9C8F7D]">
                      Scheduled at {formatClockTime(drops.next_at)}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-lg font-semibold text-[#C6A269]">
                    All scheduled drops released
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : showTimerStage ? (
          <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center py-8 text-center">
            <div className="mb-5 flex items-center gap-3 text-xs font-bold uppercase tracking-[0.26em] text-[#C6A269]">
              <span aria-hidden="true">♦</span>
              <span>{roundLabel}</span>
              <span aria-hidden="true">♠</span>
            </div>

            <Timer
              label={timer?.label ?? 'Global Event Timer'}
              endsAt={timer?.ends_at ?? null}
              pausedAt={timer?.paused_at ?? event?.paused_at ?? null}
              serverNow={serverNow}
              syncServerClock={false}
              size="projector"
              theme="dark"
              className="items-center"
            />

            {isPaused ? (
              <div className="mt-7 rounded border border-[#C43D32] bg-[#C43D32]/20 px-6 py-3">
                <p className="ss-font-display text-xl uppercase tracking-[0.14em] text-[#EBD3AF] 2xl:text-2xl">
                  Event Paused — Deadlines Shift Automatically Upon Resume
                </p>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center text-center">
            <p className="text-xs font-bold uppercase tracking-[0.28em] text-[#C6A269] 2xl:text-sm">
              Coding Club BMSITM Presents
            </p>

            <div className="mt-4 flex flex-col items-center">
              <span className="ss-font-display text-6xl leading-[0.9] tracking-tight text-[#EBD3AF] 2xl:text-8xl">
                SYNTAX &amp;
              </span>
              <div className="mt-2 flex items-center gap-4">
                <span className="ss-font-display text-6xl leading-[0.9] tracking-tight text-[#C43D32] 2xl:text-8xl">
                  STAKES
                </span>
                <span className="ss-font-display inline-block -rotate-3 border-2 border-[#EBD3AF] px-4 py-1 text-4xl leading-none text-[#EBD3AF] 2xl:text-6xl">
                  2.0
                </span>
              </div>
            </div>

            <div
              className="mt-5 flex items-center gap-6 text-lg 2xl:text-2xl"
              aria-hidden="true"
            >
              <span className="text-[#C43D32]">♦</span>
              <span className="text-[#EBD3AF]">♠</span>
              <span className="text-[#C43D32]">♥</span>
              <span className="text-[#EBD3AF]">♣</span>
            </div>

            <p className="mt-4 text-lg font-semibold italic uppercase tracking-[0.2em] text-[#EBD3AF] 2xl:text-2xl">
              Three Rounds. One Winning Team.
            </p>

            <div className="ss-checkerboard mt-7 h-2.5 w-64 opacity-85" />

            <p className="mt-6 text-base font-medium tracking-wide text-[#9C8F7D] 2xl:text-xl">
              Waiting for host to open the next competition phase
            </p>

            <p className="mt-3 font-mono text-xs uppercase tracking-[0.22em] text-[#9C8F7D]/80">
              {displayState
                ? `Synchronized · Server Clock ${formatClockTime(serverNow)}`
                : 'Connecting to event state…'}
            </p>
          </div>
        )}
      </main>

      {/* Compact lot bar when a published leaderboard is on screen during Round 3 */}
      {leaderboard && lot ? (
        <footer className="shrink-0 border-t border-[#51463A] bg-[#24211C] px-6 py-2 text-sm 2xl:px-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="font-mono font-bold text-[#C6A269]">
                LIVE LOT #{lot.seq}
              </span>
              <span className="rounded border border-[#51463A] bg-[#171511] px-2 py-0.5 text-xs font-bold uppercase text-[#EBD3AF]">
                {lot.status}
              </span>
              <span className="text-[#EBD3AF]/90">{lot.teaser}</span>
            </div>
            {lot.winner ? (
              <span className="font-mono font-semibold text-[#C6A269]">
                Winner: {lot.winner.code} ({lot.winning_bid ?? 0} credits)
              </span>
            ) : null}
          </div>
        </footer>
      ) : null}
    </div>
  );
}
