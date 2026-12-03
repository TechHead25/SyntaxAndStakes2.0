'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Timer } from '@/components/Timer';
import { useToast } from '@/components/Toast';
import { callRpc } from '@/lib/rpc';
import type {
  BoardKind,
  DisplayState,
  EventStateRow,
  R1LeaderboardRow,
  R2LeaderboardRow,
  R3LeaderboardRow,
} from '@/lib/types';

export interface EventTabProps {
  displayState: DisplayState | null;
  eventState: EventStateRow | null;
  isStale?: boolean;
  onRefreshAll: () => Promise<void>;
}

type QualifySource = 'r1' | 'r2' | 'r3';

const ROUND_LABELS: Record<1 | 2 | 3, { num: string; name: string; full: string }> = {
  1: { num: '01', name: 'Housie', full: '01 / Housie' },
  2: { num: '02', name: 'Chaos', full: '02 / Chaos' },
  3: { num: '03', name: 'Auction', full: '03 / Auction' },
};

function formatTimestamp(iso: string | null): string {
  if (!iso) return 'None';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatBoardLabel(board: BoardKind | null): string {
  if (!board) return 'None';
  if (board === 'r1') return '01 / Housie';
  if (board === 'r2') return '02 / Chaos';
  return '03 / Auction';
}

export function EventTab({
  displayState,
  eventState,
  isStale = false,
  onRefreshAll,
}: EventTabProps) {
  const toast = useToast();

  // Global mutation lock key to prevent duplicate submissions
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Global Timer form state
  const [timerLabel, setTimerLabel] = useState('');
  const [timerMinutes, setTimerMinutes] = useState('15');

  // Round Controls state
  const [selectedRound, setSelectedRound] = useState<1 | 2 | 3>(1);
  const [roundMinutes, setRoundMinutes] = useState('45');
  const [confirmCloseRound, setConfirmCloseRound] = useState<1 | 2 | 3 | null>(
    null,
  );

  // Freeze confirmation state
  const [confirmFreezeRound, setConfirmFreezeRound] = useState<1 | 2 | 3 | null>(
    null,
  );

  // Qualification state
  const [qualifySource, setQualifySource] = useState<QualifySource>('r1');
  const [topNInput, setTopNInput] = useState('30');
  const topNEditedRef = useRef(false);
  const initializedSelectionRef = useRef(false);
  const [r1Rows, setR1Rows] = useState<R1LeaderboardRow[]>([]);
  const [r2Rows, setR2Rows] = useState<R2LeaderboardRow[]>([]);
  const [r3Rows, setR3Rows] = useState<R3LeaderboardRow[]>([]);
  const [selectedTeamIds, setSelectedTeamIds] = useState<number[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [confirmQualify, setConfirmQualify] = useState(false);

  const isPaused = Boolean(displayState?.event.paused_at ?? eventState?.paused_at);
  const currentRound = displayState?.event.round ?? eventState?.round ?? 0;
  const currentBoard = displayState?.event.board ?? eventState?.board ?? null;
  const configuredTarget =
    qualifySource === 'r1'
      ? (eventState?.r1_qualify_n ?? 30)
      : qualifySource === 'r2'
        ? (eventState?.r2_qualify_n ?? 15)
        : null;

  // Auto-expire two-click confirmations after 10 seconds to prevent stale accidental clicks.
  useEffect(() => {
    if (confirmCloseRound === null) return;
    const id = window.setTimeout(() => setConfirmCloseRound(null), 10_000);
    return () => window.clearTimeout(id);
  }, [confirmCloseRound]);

  useEffect(() => {
    if (confirmFreezeRound === null) return;
    const id = window.setTimeout(() => setConfirmFreezeRound(null), 10_000);
    return () => window.clearTimeout(id);
  }, [confirmFreezeRound]);

  useEffect(() => {
    if (!confirmQualify) return;
    const id = window.setTimeout(() => setConfirmQualify(false), 10_000);
    return () => window.clearTimeout(id);
  }, [confirmQualify]);

  // Sync authoritative configured target into Top N input before manual edits.
  useEffect(() => {
    if (topNEditedRef.current || qualifySource === 'r3' || !eventState) return;
    const authTarget =
      qualifySource === 'r1' ? eventState.r1_qualify_n : eventState.r2_qualify_n;
    const id = window.setTimeout(() => {
      setTopNInput(String(authTarget));
      const rows = qualifySource === 'r1' ? r1Rows : r2Rows;
      if (!initializedSelectionRef.current && rows.length > 0) {
        setSelectedTeamIds(rows.slice(0, authTarget).map((r) => r.team_id));
        initializedSelectionRef.current = true;
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [eventState, qualifySource, r1Rows, r2Rows]);

  const applyTopNSelection = useCallback(
    (
      source: QualifySource,
      nValue: number,
      r1: R1LeaderboardRow[],
      r2: R2LeaderboardRow[],
    ) => {
      const count = Math.max(0, nValue);
      if (source === 'r1') {
        setSelectedTeamIds(r1.slice(0, count).map((r) => r.team_id));
      } else if (source === 'r2') {
        setSelectedTeamIds(r2.slice(0, count).map((r) => r.team_id));
      } else {
        setSelectedTeamIds([]);
      }
      setConfirmQualify(false);
    },
    [],
  );

  const loadLeaderboard = useCallback(
    async (
      source: QualifySource,
      options?: { resetSelection?: boolean; overrideN?: number },
    ) => {
      setLoadingBoard(true);
      setBoardError(null);
      setConfirmQualify(false);
      try {
        if (source === 'r1') {
          const rows = await callRpc<R1LeaderboardRow[]>('r1_leaderboard');
          const safeRows = (rows ?? []).filter(
            (row): row is R1LeaderboardRow & { rank: number; score: number } =>
              row.rank !== null && row.score !== null,
          );
          setR1Rows(safeRows);
          if (options?.resetSelection) {
            const n =
              options.overrideN ??
              (Number.parseInt(topNInput, 10) || (eventState?.r1_qualify_n ?? 30));
            applyTopNSelection('r1', n, safeRows, r2Rows);
          } else {
            const validIds = new Set(safeRows.map((r) => r.team_id));
            setSelectedTeamIds((prev) => prev.filter((id) => validIds.has(id)));
          }
        } else if (source === 'r2') {
          const rows = await callRpc<R2LeaderboardRow[]>('r2_leaderboard');
          const safeRows = rows ?? [];
          setR2Rows(safeRows);
          if (options?.resetSelection) {
            const n =
              options.overrideN ??
              (Number.parseInt(topNInput, 10) || (eventState?.r2_qualify_n ?? 15));
            applyTopNSelection('r2', n, r1Rows, safeRows);
          } else {
            const validIds = new Set(safeRows.map((r) => r.team_id));
            setSelectedTeamIds((prev) => prev.filter((id) => validIds.has(id)));
          }
        } else {
          const rows = await callRpc<R3LeaderboardRow[]>('r3_leaderboard');
          setR3Rows(rows ?? []);
          setSelectedTeamIds([]);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to load leaderboard';
        setBoardError(msg);
        toast.error(msg);
      } finally {
        setLoadingBoard(false);
      }
    },
    [applyTopNSelection, eventState, r1Rows, r2Rows, toast, topNInput],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadLeaderboard('r1', {
        resetSelection: true,
        overrideN: eventState?.r1_qualify_n ?? 30,
      });
    }, 0);
    return () => window.clearTimeout(id);
    // Load initial R1 standings once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSourceChange = (next: QualifySource) => {
    setQualifySource(next);
    setConfirmQualify(false);
    topNEditedRef.current = false;
    initializedSelectionRef.current = false;
    const defaultN =
      next === 'r1'
        ? String(eventState?.r1_qualify_n ?? 30)
        : next === 'r2'
          ? String(eventState?.r2_qualify_n ?? 15)
          : '0';
    setTopNInput(defaultN);
    void loadLeaderboard(next, {
      resetSelection: true,
      overrideN: Number.parseInt(defaultN, 10),
    });
  };

  const handleTopNChange = (raw: string) => {
    topNEditedRef.current = true;
    setTopNInput(raw);
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      applyTopNSelection(qualifySource, parsed, r1Rows, r2Rows);
    }
  };

  const toggleTeamSelection = (teamId: number) => {
    setConfirmQualify(false);
    setSelectedTeamIds((prev) =>
      prev.includes(teamId)
        ? prev.filter((id) => id !== teamId)
        : [...prev, teamId],
    );
  };

  const tieBoundaryInfo = useMemo(() => {
    const n = Number.parseInt(topNInput, 10);
    if (Number.isNaN(n) || n <= 0) return null;

    if (qualifySource === 'r1' && r1Rows.length > n) {
      const cutoffRank = r1Rows[n - 1]?.rank;
      const nextRank = r1Rows[n]?.rank;
      if (cutoffRank !== undefined && cutoffRank === nextRank) {
        const tiedCodes = r1Rows
          .filter((r) => r.rank === cutoffRank)
          .map((r) => r.code);
        return `Tie at rank #${cutoffRank}: ${tiedCodes.join(', ')}. Review checkboxes below before confirming.`;
      }
    }

    if (qualifySource === 'r2' && r2Rows.length > n) {
      const cutoffRank = r2Rows[n - 1]?.rank;
      const nextRank = r2Rows[n]?.rank;
      if (cutoffRank !== undefined && cutoffRank === nextRank) {
        const tiedCodes = r2Rows
          .filter((r) => r.rank === cutoffRank)
          .map((r) => r.code);
        return `Tie at rank #${cutoffRank}: ${tiedCodes.join(', ')}. Review checkboxes below before confirming.`;
      }
    }

    return null;
  }, [qualifySource, r1Rows, r2Rows, topNInput]);

  const runMutation = async (
    key: string,
    fn: () => Promise<void>,
    successMessage: string,
    options?: { destructive?: boolean },
  ) => {
    if (busyKey) return;
    if (options?.destructive && isStale) {
      toast.error(
        'Connection is currently stale. Refresh event state before performing destructive operations.',
      );
      return;
    }
    setBusyKey(key);
    try {
      await fn();
      await onRefreshAll();
      toast.success(successMessage);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePause = () =>
    void runMutation(
      'pause',
      async () => {
        await callRpc('event_pause');
      },
      'Event paused.',
    );

  const handleResume = () =>
    void runMutation(
      'resume',
      async () => {
        const secs = await callRpc<number>('event_resume');
        toast.info(`Paused duration: ${secs}s (deadlines shifted).`);
      },
      'Event resumed.',
    );

  const handleTimerStart = () => {
    const mins = Number(timerMinutes);
    const seconds = Math.round(mins * 60);
    if (!Number.isFinite(mins) || mins <= 0 || seconds < 1) {
      toast.error('Enter a positive timer duration in minutes.');
      return;
    }
    void runMutation(
      'timer-start',
      async () => {
        await callRpc('timer_start', {
          p_label: timerLabel.trim() || null,
          p_seconds: seconds,
        });
      },
      isPaused
        ? `Timer preloaded at ${mins} min (paused until Resume).`
        : `Timer started (${mins} min).`,
    );
  };

  const handleTimerClear = () =>
    void runMutation(
      'timer-clear',
      async () => {
        await callRpc('timer_start', { p_label: '', p_seconds: 0 });
      },
      'Global timer cleared.',
    );

  const handleRoundOpen = () => {
    const trimmed = roundMinutes.trim();
    let parsedMinutes: number | null = null;
    if (trimmed !== '') {
      const num = Number(trimmed);
      if (!Number.isInteger(num) || num < 0) {
        toast.error(
          'Round duration must be 0 or a positive whole number of minutes.',
        );
        return;
      }
      parsedMinutes = num;
    }
    void runMutation(
      'round-open',
      async () => {
        await callRpc('round_open', {
          p_round: selectedRound,
          p_minutes: parsedMinutes,
        });
        setConfirmCloseRound(null);
      },
      `Round ${selectedRound} opened.`,
    );
  };

  const handleRoundClose = () => {
    if (confirmCloseRound !== selectedRound) {
      setConfirmCloseRound(selectedRound);
      return;
    }
    void runMutation(
      'round-close',
      async () => {
        await callRpc('round_close', { p_round: selectedRound });
        setConfirmCloseRound(null);
      },
      `Round ${selectedRound} closed.`,
      { destructive: true },
    );
  };

  const handleBoardChange = (board: BoardKind | null) =>
    void runMutation(
      `board-${board ?? 'none'}`,
      async () => {
        await callRpc('set_board', { p_board: board });
      },
      board
        ? `Projector board set to ${formatBoardLabel(board)}.`
        : 'Projector board cleared.',
    );

  const handleFreezeToggle = (round: 1 | 2 | 3, currentlyFrozen: boolean) => {
    if (!currentlyFrozen && confirmFreezeRound !== round) {
      setConfirmFreezeRound(round);
      return;
    }
    void runMutation(
      `freeze-${round}`,
      async () => {
        await callRpc('set_frozen', {
          p_round: round,
          p_frozen: !currentlyFrozen,
        });
        setConfirmFreezeRound(null);
      },
      currentlyFrozen ? `Round ${round} unfrozen.` : `Round ${round} frozen.`,
      { destructive: !currentlyFrozen },
    );
  };

  const handleQualifySubmit = () => {
    if (qualifySource === 'r3') return;
    const targetRound = qualifySource === 'r1' ? 2 : 3;
    if (!confirmQualify) {
      setConfirmQualify(true);
      return;
    }
    void runMutation(
      'qualify',
      async () => {
        const count = await callRpc<number>('set_qualified', {
          p_round: targetRound,
          p_team_ids: selectedTeamIds,
        });
        setConfirmQualify(false);
        await loadLeaderboard(qualifySource, { resetSelection: false });
        toast.info(`${count} team(s) now qualified for Round ${targetRound}.`);
      },
      `Updated Round ${targetRound} qualification.`,
      { destructive: true },
    );
  };

  const freezeStates: Array<{ round: 1 | 2 | 3; frozen: boolean }> = [
    { round: 1, frozen: eventState?.r1_frozen ?? false },
    { round: 2, frozen: eventState?.r2_frozen ?? false },
    { round: 3, frozen: eventState?.r3_frozen ?? false },
  ];

  const activeQualifyRows =
    qualifySource === 'r1' ? r1Rows : qualifySource === 'r2' ? r2Rows : [];

  const activeRoundLabel =
    currentRound === 1 || currentRound === 2 || currentRound === 3
      ? ROUND_LABELS[currentRound].full
      : 'Pre-Event Standby';

  const timerLabelLower = (displayState?.timer.label ?? '').toLowerCase();
  const hasRoundLabelMismatch =
    Boolean(displayState?.timer.ends_at) &&
    Boolean(timerLabelLower) &&
    currentRound > 0 &&
    ((currentRound === 1 &&
      (timerLabelLower.includes('round 2') || timerLabelLower.includes('round 3'))) ||
      (currentRound === 2 &&
        (timerLabelLower.includes('round 1') || timerLabelLower.includes('round 3'))) ||
      (currentRound === 3 &&
        (timerLabelLower.includes('round 1') || timerLabelLower.includes('round 2'))));

  return (
    <div className="space-y-6">
      {/* ABOVE THE FOLD: Live Stage & Global Event Clock */}
      <section className="rounded border border-[#51463A]/80 bg-[#24211C] p-5">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Active Round + Deadlines */}
          <div className="space-y-4 lg:col-span-4">
            <div className="flex items-center justify-between border-b border-[#51463A]/60 pb-2">
              <h2 className="text-base font-bold text-[#EBD3AF]">
                Live Competition State
              </h2>
              <span
                className={`rounded border px-2 py-0.5 text-xs font-bold ${
                  isPaused
                    ? 'border-[#C43D32] bg-[#C43D32]/20 text-[#EBD3AF]'
                    : 'border-[#43866A] bg-[#43866A]/20 text-[#EBD3AF]'
                }`}
              >
                {isPaused ? 'Paused' : 'Running'}
              </span>
            </div>

            <div>
              <p className="text-xs text-[#B8AA95]">Active Round</p>
              <p className="ss-font-display mt-0.5 text-3xl text-[#EBD3AF]">
                {activeRoundLabel}
              </p>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-[#B8AA95]">
                <span>
                  Housie:{' '}
                  <strong
                    className={
                      displayState?.event.r1_open
                        ? 'text-[#43866A]'
                        : 'text-[#EBD3AF]'
                    }
                  >
                    {displayState?.event.r1_open ? 'Open' : 'Closed'}
                  </strong>
                  {displayState?.event.r1_deadline
                    ? ` (until ${formatTimestamp(displayState.event.r1_deadline)})`
                    : ''}
                </span>
                <span>
                  Chaos:{' '}
                  <strong
                    className={
                      displayState?.event.r2_open
                        ? 'text-[#43866A]'
                        : 'text-[#EBD3AF]'
                    }
                  >
                    {displayState?.event.r2_open ? 'Open' : 'Closed'}
                  </strong>
                  {displayState?.event.r2_deadline
                    ? ` (until ${formatTimestamp(displayState.event.r2_deadline)})`
                    : ''}
                </span>
              </div>
            </div>

            <div className="border-t border-[#51463A]/50 pt-3 text-xs text-[#B8AA95]">
              <span>Projector Board: </span>
              <strong className="font-semibold text-[#C6A269]">
                {formatBoardLabel(currentBoard)}
              </strong>
              {displayState?.lot ? (
                <span className="ml-2">
                  · Lot #{displayState.lot.seq} ({displayState.lot.status})
                </span>
              ) : null}
            </div>
          </div>

          {/* Global Countdown + Emergency Pause / Resume */}
          <div className="border-t border-[#51463A]/60 pt-5 lg:col-span-4 lg:border-t-0 lg:border-x lg:px-6 lg:pt-0">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-bold text-[#EBD3AF]">
                Global Event Clock
              </h2>
              <span className="text-[11px] text-[#B8AA95]">
                Independent of active round
              </span>
            </div>

            <div className="mt-3">
              <Timer
                label={displayState?.timer.label ?? 'No active timer'}
                endsAt={displayState?.timer.ends_at ?? null}
                pausedAt={displayState?.timer.paused_at ?? null}
                serverNow={displayState?.server_now ?? null}
                syncServerClock={false}
                size="large"
                theme="dark"
              />
            </div>

            {hasRoundLabelMismatch ? (
              <p className="mt-2 text-xs text-[#C6A269]">
                Note: Timer label ({displayState?.timer.label}) differs from active round ({activeRoundLabel}).
              </p>
            ) : null}

            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handlePause}
                disabled={isPaused || busyKey !== null}
                className="min-h-[44px] rounded border border-[#C43D32] bg-[#C43D32] px-4 py-2.5 text-sm font-bold uppercase tracking-wider text-[#EBD3AF] transition-colors hover:bg-[#A63128] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EBD3AF] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busyKey === 'pause' ? 'Pausing…' : 'PAUSE EVENT'}
              </button>
              <button
                type="button"
                onClick={handleResume}
                disabled={!isPaused || busyKey !== null}
                className="min-h-[44px] rounded border border-[#43866A] bg-[#43866A] px-4 py-2.5 text-sm font-bold uppercase tracking-wider text-[#EBD3AF] transition-colors hover:bg-[#366E57] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EBD3AF] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busyKey === 'resume' ? 'Resuming…' : 'RESUME EVENT'}
              </button>
            </div>
          </div>

          {/* Timer Setter */}
          <div className="border-t border-[#51463A]/60 pt-5 lg:col-span-4 lg:border-t-0 lg:pt-0">
            <h2 className="text-base font-bold text-[#EBD3AF]">
              Set Global Timer
            </h2>
            <p className="mt-0.5 text-xs text-[#B8AA95]">
              {isPaused
                ? 'Event is paused: starting a timer preloads it frozen until Resume.'
                : 'Broadcasts a countdown across admin consoles and the projector.'}
            </p>

            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label
                    htmlFor="timer-label"
                    className="block text-xs font-medium text-[#B8AA95]"
                  >
                    Label
                  </label>
                  <input
                    id="timer-label"
                    type="text"
                    placeholder="e.g. Round 2 Build"
                    value={timerLabel}
                    onChange={(e) => setTimerLabel(e.target.value)}
                    disabled={busyKey !== null}
                    className="mt-1 block w-full rounded border border-[#51463A] bg-[#171511] px-3 py-2 text-sm text-[#EBD3AF] placeholder:text-[#9C8F7D]/60 focus:border-[#C6A269] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="timer-minutes"
                    className="block text-xs font-medium text-[#B8AA95]"
                  >
                    Minutes
                  </label>
                  <input
                    id="timer-minutes"
                    type="number"
                    min="1"
                    step="any"
                    value={timerMinutes}
                    onChange={(e) => setTimerMinutes(e.target.value)}
                    disabled={busyKey !== null}
                    className="mt-1 block w-full rounded border border-[#51463A] bg-[#171511] px-3 py-2 font-mono text-sm text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleTimerStart}
                  disabled={busyKey !== null}
                  className="min-h-[40px] rounded border border-[#C6A269] bg-[#C6A269] px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-[#171511] hover:bg-[#D6B57E] disabled:opacity-50"
                >
                  {busyKey === 'timer-start' ? 'Starting…' : 'Start Timer'}
                </button>
                <button
                  type="button"
                  onClick={handleTimerClear}
                  disabled={busyKey !== null}
                  className="min-h-[40px] rounded border border-[#51463A] bg-[#171511] px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#EBD3AF] hover:border-[#9C8F7D] disabled:opacity-50"
                >
                  {busyKey === 'timer-clear' ? 'Clearing…' : 'Clear Timer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ABOVE THE FOLD ROW 2: Round Controls + Projector Output */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Round Controls */}
        <section className="rounded border border-[#51463A]/80 bg-[#24211C] p-5">
          <div className="flex items-center justify-between border-b border-[#51463A]/60 pb-3">
            <h2 className="text-base font-bold text-[#EBD3AF]">
              Round Controls
            </h2>
            <span className="text-xs text-[#B8AA95]">
              Open sets active round
            </span>
          </div>

          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              {([1, 2, 3] as const).map((r) => {
                const isSelected = selectedRound === r;
                const isLiveRound = currentRound === r;
                const roundIsOpen =
                  r === 1
                    ? Boolean(displayState?.event.r1_open)
                    : r === 2
                      ? Boolean(displayState?.event.r2_open)
                      : currentRound === 3;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setSelectedRound(r);
                      setConfirmCloseRound(null);
                    }}
                    className={`rounded border px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-[#C6A269] bg-[#EBD3AF] text-[#171511]'
                        : 'border-[#51463A] bg-[#171511] text-[#EBD3AF] hover:border-[#9C8F7D]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px] font-mono font-bold">
                      <span>{ROUND_LABELS[r].num}</span>
                      <span
                        className={
                          roundIsOpen
                            ? isSelected
                              ? 'text-[#2D614B]'
                              : 'text-[#43866A]'
                            : 'opacity-60'
                        }
                      >
                        {isLiveRound ? 'Active' : roundIsOpen ? 'Open' : 'Closed'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-sm font-bold">
                      {ROUND_LABELS[r].name}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="w-40">
                <label
                  htmlFor="round-minutes"
                  className="block text-xs font-medium text-[#B8AA95]"
                >
                  Duration (minutes)
                </label>
                <input
                  id="round-minutes"
                  type="number"
                  min="0"
                  step="1"
                  value={roundMinutes}
                  onChange={(e) => setRoundMinutes(e.target.value)}
                  disabled={busyKey !== null}
                  className="mt-1 block w-full rounded border border-[#51463A] bg-[#171511] px-3 py-2 font-mono text-sm text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleRoundOpen}
                disabled={busyKey !== null}
                className="min-h-[42px] rounded border border-[#C6A269] bg-[#C6A269] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#171511] hover:bg-[#D6B57E] disabled:opacity-50"
              >
                {busyKey === 'round-open'
                  ? 'Opening…'
                  : `Open Round ${selectedRound}`}
              </button>

              {confirmCloseRound === selectedRound ? (
                <>
                  <button
                    type="button"
                    onClick={handleRoundClose}
                    disabled={busyKey !== null}
                    className="min-h-[42px] rounded border border-[#C43D32] bg-[#C43D32] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#EBD3AF] hover:bg-[#A63128] disabled:opacity-50"
                  >
                    {busyKey === 'round-close'
                      ? 'Closing…'
                      : `Confirm Close R${selectedRound}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCloseRound(null)}
                    disabled={busyKey !== null}
                    className="min-h-[42px] rounded border border-[#51463A] bg-[#171511] px-3 py-2 text-xs text-[#B8AA95] hover:text-[#EBD3AF]"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleRoundClose}
                  disabled={busyKey !== null}
                  className="min-h-[42px] rounded border border-[#C43D32]/70 bg-[#171511] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#C43D32] hover:border-[#C43D32] hover:bg-[#C43D32]/15 disabled:opacity-50"
                >
                  Close Round {selectedRound}
                </button>
              )}
            </div>

            <p className="text-xs text-[#B8AA95]">
              {selectedRound === 3
                ? 'Opening Round 3 activates the auction stage; lots manage individual timers.'
                : 'Enter 0 or leave blank to open without a fixed deadline.'}
            </p>
          </div>
        </section>

        {/* Projector Output Control */}
        <section className="flex flex-col justify-between rounded border border-[#51463A]/80 bg-[#24211C] p-5">
          <div>
            <div className="flex items-center justify-between border-b border-[#51463A]/60 pb-3">
              <h2 className="text-base font-bold text-[#EBD3AF]">
                Projector Output
              </h2>
              <a
                href="/display"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded border border-[#C6A269]/70 bg-[#171511] px-3 py-1 text-xs font-bold text-[#C6A269] transition-colors hover:bg-[#C6A269] hover:text-[#171511]"
              >
                Open Projector ↗
              </a>
            </div>
            <p className="mt-3 text-xs text-[#B8AA95]">
              Choose which scoreboard is currently shown on the stage display, or return to the active stage feed.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {(
              [
                { value: null, label: 'None (Stage Feed)' },
                { value: 'r1', label: '01 / Housie Board' },
                { value: 'r2', label: '02 / Chaos Board' },
                { value: 'r3', label: '03 / Auction Board' },
              ] as const
            ).map((opt) => {
              const active = currentBoard === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => handleBoardChange(opt.value)}
                  disabled={busyKey !== null}
                  className={`min-h-[44px] rounded border px-3 py-2 text-xs font-bold tracking-wide transition-colors disabled:opacity-50 ${
                    active
                      ? 'border-[#C43D32] bg-[#C43D32] text-[#EBD3AF]'
                      : 'border-[#51463A] bg-[#171511] text-[#EBD3AF] hover:border-[#C6A269]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* BELOW THE FOLD: Qualification & Authoritative Standings */}
      <section className="rounded border border-[#51463A]/80 bg-[#24211C] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#51463A]/60 pb-4">
          <div>
            <h2 className="text-base font-bold text-[#EBD3AF]">
              Qualification &amp; Authoritative Standings
            </h2>
            <p className="mt-1 text-xs text-[#B8AA95]">
              Review standings, inspect ties without auto-breaking them, and advance selected teams to the next round.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'r1', label: '01 Housie → Qualify R2' },
                { id: 'r2', label: '02 Chaos → Qualify R3' },
                { id: 'r3', label: '03 Auction Standings' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSourceChange(opt.id)}
                className={`min-h-[38px] rounded border px-3 py-1.5 text-xs font-bold transition-colors ${
                  qualifySource === opt.id
                    ? 'border-[#C6A269] bg-[#EBD3AF] text-[#171511]'
                    : 'border-[#51463A] bg-[#171511] text-[#B8AA95] hover:text-[#EBD3AF]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            {qualifySource !== 'r3' ? (
              <div>
                <label
                  htmlFor="qualify-top-n"
                  className="block text-xs font-medium text-[#B8AA95]"
                >
                  Top N Quick-Select{' '}
                  {configuredTarget !== null ? (
                    <span className="text-[#C6A269]">
                      (Configured target: {configuredTarget})
                    </span>
                  ) : null}
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    id="qualify-top-n"
                    type="number"
                    min="0"
                    step="1"
                    value={topNInput}
                    onChange={(e) => handleTopNChange(e.target.value)}
                    className="w-24 rounded border border-[#51463A] bg-[#171511] px-3 py-1.5 font-mono text-sm text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none"
                  />
                  {configuredTarget !== null &&
                  topNInput !== String(configuredTarget) ? (
                    <button
                      type="button"
                      onClick={() => {
                        topNEditedRef.current = false;
                        setTopNInput(String(configuredTarget));
                        applyTopNSelection(
                          qualifySource,
                          configuredTarget,
                          r1Rows,
                          r2Rows,
                        );
                      }}
                      className="rounded border border-[#51463A] bg-[#171511] px-2.5 py-1.5 text-xs text-[#C6A269] hover:border-[#C6A269]"
                    >
                      Use Target ({configuredTarget})
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() =>
                void loadLeaderboard(qualifySource, { resetSelection: false })
              }
              disabled={loadingBoard}
              className="min-h-[38px] rounded border border-[#51463A] bg-[#171511] px-3.5 py-1.5 text-xs font-semibold text-[#EBD3AF] hover:border-[#C6A269] disabled:opacity-50"
            >
              {loadingBoard ? 'Loading…' : 'Refresh Standings'}
            </button>
          </div>

          {qualifySource !== 'r3' ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-[#B8AA95]">
                Selected:{' '}
                <strong className="font-mono text-[#C6A269]">
                  {selectedTeamIds.length}
                </strong>{' '}
                of {activeQualifyRows.length} loaded for Round{' '}
                {qualifySource === 'r1' ? 2 : 3}
              </span>

              {confirmQualify ? (
                <>
                  <button
                    type="button"
                    onClick={handleQualifySubmit}
                    disabled={busyKey !== null}
                    className="min-h-[40px] rounded border border-[#C43D32] bg-[#C43D32] px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-[#EBD3AF] hover:bg-[#A63128] disabled:opacity-50"
                  >
                    {busyKey === 'qualify'
                      ? 'Saving…'
                      : `Confirm Qualify ${selectedTeamIds.length} Teams`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmQualify(false)}
                    disabled={busyKey !== null}
                    className="min-h-[40px] rounded border border-[#51463A] bg-[#171511] px-3 py-1.5 text-xs text-[#B8AA95] hover:text-[#EBD3AF]"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleQualifySubmit}
                  disabled={busyKey !== null || activeQualifyRows.length === 0}
                  className="min-h-[40px] rounded border border-[#C6A269] bg-[#C6A269] px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-[#171511] hover:bg-[#D6B57E] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Apply Qualification
                </button>
              )}
            </div>
          ) : (
            <span className="text-xs text-[#B8AA95]">
              Final championship round — auction results update live.
            </span>
          )}
        </div>

        {confirmQualify && selectedTeamIds.length === 0 ? (
          <div
            role="alert"
            className="mt-3 rounded border border-[#C43D32] bg-[#C43D32]/20 px-3.5 py-2.5 text-xs font-semibold text-[#EBD3AF]"
          >
            Warning: 0 teams selected. Confirming will clear Round{' '}
            {qualifySource === 'r1' ? 2 : 3} qualification for all teams!
          </div>
        ) : null}

        {tieBoundaryInfo ? (
          <div
            role="status"
            className="mt-3 rounded border border-[#C6A269] bg-[#C6A269]/15 px-3.5 py-2.5 text-xs font-medium text-[#EBD3AF]"
          >
            <span className="font-bold text-[#C6A269]">Tie Notice: </span>
            {tieBoundaryInfo}
          </div>
        ) : null}

        {boardError ? (
          <div
            role="alert"
            className="mt-3 rounded border border-[#C43D32] bg-[#C43D32]/15 px-3.5 py-2.5 text-xs text-[#EBD3AF]"
          >
            {boardError}
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto rounded border border-[#51463A]/70 bg-[#171511]">
          {qualifySource === 'r1' ? (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#51463A] bg-[#302B24] text-xs font-bold text-[#B8AA95]">
                <tr>
                  <th className="px-3 py-2.5">Qualify</th>
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Team</th>
                  <th className="px-3 py-2.5 text-right">Score</th>
                  <th className="px-3 py-2.5 text-right">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#51463A]/50">
                {r1Rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-8 text-center text-sm text-[#9C8F7D]"
                    >
                      No Round 1 standings available yet.
                    </td>
                  </tr>
                ) : (
                  r1Rows.map((row) => {
                    const checked = selectedTeamIds.includes(row.team_id);
                    return (
                      <tr
                        key={row.team_id}
                        className={
                          checked ? 'bg-[#43866A]/15' : 'hover:bg-[#24211C]/70'
                        }
                      >
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            aria-label={`Select ${row.code} for Round 2`}
                            checked={checked}
                            onChange={() => toggleTeamSelection(row.team_id)}
                            className="h-4 w-4 accent-[#C6A269]"
                          />
                        </td>
                        <td
                          className={`px-3 py-2.5 font-mono font-bold tabular-nums ${
                            (row.rank ?? 0) === 1
                              ? 'text-[#C6A269]'
                              : (row.rank ?? 0) <= 3
                                ? 'text-[#EBD3AF]'
                                : 'text-[#B8AA95]'
                          }`}
                        >
                          #{row.rank ?? '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold text-[#C6A269]">
                          {row.code}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-[#EBD3AF]">
                          {row.name}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-[#EBD3AF]">
                          {row.score}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-[#B8AA95]">
                          {formatTimestamp(row.submitted_at)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : qualifySource === 'r2' ? (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#51463A] bg-[#302B24] text-xs font-bold text-[#B8AA95]">
                <tr>
                  <th className="px-3 py-2.5">Qualify</th>
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Team</th>
                  <th className="px-3 py-2.5">Theme</th>
                  <th className="px-3 py-2.5 text-right">Avg Total</th>
                  <th className="px-3 py-2.5 text-right">Avg Integration</th>
                  <th className="px-3 py-2.5 text-right">Judges</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#51463A]/50">
                {r2Rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-8 text-center text-sm text-[#9C8F7D]"
                    >
                      No Round 2 standings available yet.
                    </td>
                  </tr>
                ) : (
                  r2Rows.map((row) => {
                    const checked = selectedTeamIds.includes(row.team_id);
                    return (
                      <tr
                        key={row.team_id}
                        className={
                          checked ? 'bg-[#43866A]/15' : 'hover:bg-[#24211C]/70'
                        }
                      >
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            aria-label={`Select ${row.code} for Round 3`}
                            checked={checked}
                            onChange={() => toggleTeamSelection(row.team_id)}
                            className="h-4 w-4 accent-[#C6A269]"
                          />
                        </td>
                        <td
                          className={`px-3 py-2.5 font-mono font-bold tabular-nums ${
                            row.rank === 1
                              ? 'text-[#C6A269]'
                              : row.rank <= 3
                                ? 'text-[#EBD3AF]'
                                : 'text-[#B8AA95]'
                          }`}
                        >
                          #{row.rank}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold text-[#C6A269]">
                          {row.code}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-[#EBD3AF]">
                          {row.name}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-[#B8AA95]">
                          {row.theme ?? '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-[#EBD3AF]">
                          {row.avg_total ?? 'Unscored'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-[#B8AA95]">
                          {row.avg_integration ?? '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-[#B8AA95]">
                          {row.judges}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#51463A] bg-[#302B24] text-xs font-bold text-[#B8AA95]">
                <tr>
                  <th className="px-3 py-2.5">Rank</th>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Team</th>
                  <th className="px-3 py-2.5 text-right">Points</th>
                  <th className="px-3 py-2.5 text-right">Solves</th>
                  <th className="px-3 py-2.5 text-right">Credits Left</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#51463A]/50">
                {r3Rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-8 text-center text-sm text-[#9C8F7D]"
                    >
                      No Round 3 standings available yet.
                    </td>
                  </tr>
                ) : (
                  r3Rows.map((row) => (
                    <tr key={row.team_id} className="hover:bg-[#24211C]/70">
                      <td
                        className={`px-3 py-2.5 font-mono font-bold tabular-nums ${
                          row.rank === 1
                            ? 'text-[#C6A269]'
                            : row.rank <= 3
                              ? 'text-[#EBD3AF]'
                              : 'text-[#B8AA95]'
                        }`}
                      >
                        #{row.rank}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-[#C6A269]">
                        {row.code}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[#EBD3AF]">
                        {row.name}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-[#EBD3AF]">
                        {row.points}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-[#B8AA95]">
                        {row.solves}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[#C6A269]">
                        {row.credits_left}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* BELOW THE FOLD: Freeze Controls (Compact Strip) */}
      <section className="rounded border border-[#51463A]/80 bg-[#24211C] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#51463A]/60 pb-3">
          <h2 className="text-base font-bold text-[#EBD3AF]">
            Freeze Controls
          </h2>
          <span className="text-xs text-[#B8AA95]">
            Freezing blocks submissions, claims, or scoring for that round (two-click confirmation).
          </span>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {freezeStates.map(({ round, frozen }) => (
            <div
              key={round}
              className="flex items-center justify-between gap-3 border-b border-[#51463A]/40 pb-3 md:border-b-0 md:border-r md:pr-4 md:pb-0 last:border-0 last:pr-0"
            >
              <div>
                <p className="text-sm font-bold text-[#EBD3AF]">
                  {ROUND_LABELS[round].full}
                </p>
                <p
                  className={`text-xs font-semibold ${
                    frozen ? 'text-[#C43D32]' : 'text-[#43866A]'
                  }`}
                >
                  {frozen ? 'Frozen (Locked)' : 'Writable'}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {!frozen && confirmFreezeRound === round ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleFreezeToggle(round, frozen)}
                      disabled={busyKey !== null}
                      className="min-h-[36px] rounded border border-[#C43D32] bg-[#C43D32] px-2.5 py-1 text-xs font-bold text-[#EBD3AF] hover:bg-[#A63128] disabled:opacity-50"
                    >
                      Confirm Freeze
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmFreezeRound(null)}
                      disabled={busyKey !== null}
                      className="min-h-[36px] rounded border border-[#51463A] bg-[#171511] px-2 py-1 text-xs text-[#B8AA95] hover:text-[#EBD3AF]"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleFreezeToggle(round, frozen)}
                    disabled={busyKey !== null}
                    className={`min-h-[36px] rounded border px-3 py-1 text-xs font-bold transition-colors disabled:opacity-50 ${
                      frozen
                        ? 'border-[#C6A269] bg-[#171511] text-[#C6A269] hover:bg-[#C6A269] hover:text-[#171511]'
                        : 'border-[#C43D32]/70 bg-[#171511] text-[#C43D32] hover:bg-[#C43D32]/15'
                    }`}
                  >
                    {frozen ? 'Unfreeze' : 'Freeze'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
