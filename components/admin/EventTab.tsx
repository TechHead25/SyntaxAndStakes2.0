'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
  onRefreshAll: () => Promise<void>;
}

type QualifySource = 'r1' | 'r2' | 'r3';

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

export function EventTab({
  displayState,
  eventState,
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

  const applyTopNSelection = useCallback(
    (source: QualifySource, nValue: number, r1: R1LeaderboardRow[], r2: R2LeaderboardRow[]) => {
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
    async (source: QualifySource, overrideN?: number) => {
      setLoadingBoard(true);
      setBoardError(null);
      try {
        if (source === 'r1') {
          const rows = await callRpc<R1LeaderboardRow[]>('r1_leaderboard');
          const safeRows = rows ?? [];
          setR1Rows(safeRows);
          const n =
            overrideN ??
            (Number.parseInt(topNInput, 10) || (eventState?.r1_qualify_n ?? 30));
          applyTopNSelection('r1', n, safeRows, r2Rows);
        } else if (source === 'r2') {
          const rows = await callRpc<R2LeaderboardRow[]>('r2_leaderboard');
          const safeRows = rows ?? [];
          setR2Rows(safeRows);
          const n =
            overrideN ??
            (Number.parseInt(topNInput, 10) || (eventState?.r2_qualify_n ?? 15));
          applyTopNSelection('r2', n, r1Rows, safeRows);
        } else {
          const rows = await callRpc<R3LeaderboardRow[]>('r3_leaderboard');
          setR3Rows(rows ?? []);
          setSelectedTeamIds([]);
          setConfirmQualify(false);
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
      void loadLeaderboard('r1', eventState?.r1_qualify_n ?? 30);
    }, 0);
    return () => window.clearTimeout(id);
    // Load initial R1 standings once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSourceChange = (next: QualifySource) => {
    setQualifySource(next);
    setConfirmQualify(false);
    const defaultN =
      next === 'r1'
        ? String(eventState?.r1_qualify_n ?? 30)
        : next === 'r2'
          ? String(eventState?.r2_qualify_n ?? 15)
          : '0';
    setTopNInput(defaultN);
    void loadLeaderboard(next, Number.parseInt(defaultN, 10));
  };

  const handleTopNChange = (raw: string) => {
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
        return `Tie at rank ${cutoffRank}: ${tiedCodes.join(', ')}. Review checkboxes below before confirming.`;
      }
    }

    if (qualifySource === 'r2' && r2Rows.length > n) {
      const cutoffRank = r2Rows[n - 1]?.rank;
      const nextRank = r2Rows[n]?.rank;
      if (cutoffRank !== undefined && cutoffRank === nextRank) {
        const tiedCodes = r2Rows
          .filter((r) => r.rank === cutoffRank)
          .map((r) => r.code);
        return `Tie at rank ${cutoffRank}: ${tiedCodes.join(', ')}. Review checkboxes below before confirming.`;
      }
    }

    return null;
  }, [qualifySource, r1Rows, r2Rows, topNInput]);

  const runMutation = async (
    key: string,
    fn: () => Promise<void>,
    successMessage: string,
  ) => {
    if (busyKey) return;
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
      `Timer started (${mins} min).`,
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
        toast.error('Round duration must be 0 or a positive whole number of minutes.');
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
    );
  };

  const handleBoardChange = (board: BoardKind | null) =>
    void runMutation(
      `board-${board ?? 'none'}`,
      async () => {
        await callRpc('set_board', { p_board: board });
      },
      board ? `Projector board set to ${board.toUpperCase()}.` : 'Projector board cleared.',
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
      currentlyFrozen
        ? `Round ${round} unfrozen.`
        : `Round ${round} frozen.`,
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
        await loadLeaderboard(qualifySource);
        toast.info(`${count} team(s) now qualified for Round ${targetRound}.`);
      },
      `Updated Round ${targetRound} qualification.`,
    );
  };

  const freezeStates: Array<{ round: 1 | 2 | 3; frozen: boolean }> = [
    { round: 1, frozen: eventState?.r1_frozen ?? false },
    { round: 2, frozen: eventState?.r2_frozen ?? false },
    { round: 3, frozen: eventState?.r3_frozen ?? false },
  ];

  const activeQualifyRows =
    qualifySource === 'r1'
      ? r1Rows
      : qualifySource === 'r2'
        ? r2Rows
        : [];

  return (
    <div className="space-y-6">
      {/* Top Row: Event Overview + Emergency Pause / Global Timer */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Event Overview */}
        <section className="border border-neutral-300 bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">
                Event Overview
              </h2>
              <p className="text-xs text-neutral-500">
                Authoritative state from display_state() and event_state
              </p>
            </div>
            <span
              className={`rounded border px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider ${
                isPaused
                  ? 'border-amber-700 bg-amber-50 text-amber-950'
                  : 'border-emerald-700 bg-emerald-50 text-emerald-950'
              }`}
            >
              {isPaused ? 'PAUSED' : 'RUNNING'}
            </span>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Current Round
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-neutral-950">
                {currentRound === 0 ? 'Pre-Event' : `Round ${currentRound}`}
              </p>
              <p className="mt-1 text-xs text-neutral-600">
                R1: {displayState?.event.r1_open ? 'Open' : 'Closed'} · R2:{' '}
                {displayState?.event.r2_open ? 'Open' : 'Closed'}
              </p>
            </div>

            <div className="border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Published Board
              </p>
              <p className="mt-1 font-mono text-xl font-bold uppercase text-neutral-950">
                {currentBoard ?? 'None'}
              </p>
              <p className="mt-1 text-xs text-neutral-600">
                {displayState?.lot
                  ? `Lot #${displayState.lot.seq}: ${displayState.lot.status}`
                  : 'No live auction lot'}
              </p>
            </div>

            <div className="border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Global Timer
              </p>
              <div className="mt-1">
                <Timer
                  label={displayState?.timer.label ?? 'Idle'}
                  endsAt={displayState?.timer.ends_at ?? null}
                  pausedAt={displayState?.timer.paused_at ?? null}
                  serverNow={displayState?.server_now ?? null}
                  syncServerClock={false}
                  size="default"
                />
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-2 text-xs text-neutral-600 sm:grid-cols-2">
            <div className="rounded border border-neutral-200 px-3 py-2">
              <span className="font-semibold text-neutral-800">R1 Deadline:</span>{' '}
              <span className="font-mono">
                {formatTimestamp(displayState?.event.r1_deadline ?? null)}
              </span>
            </div>
            <div className="rounded border border-neutral-200 px-3 py-2">
              <span className="font-semibold text-neutral-800">R2 Deadline:</span>{' '}
              <span className="font-mono">
                {formatTimestamp(displayState?.event.r2_deadline ?? null)}
              </span>
            </div>
          </div>
        </section>

        {/* Global Timer & Emergency Pause */}
        <section className="border border-neutral-300 bg-white p-5 lg:col-span-5">
          <div className="border-b border-neutral-200 pb-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">
              Global Timer &amp; Event Clock
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handlePause}
              disabled={isPaused || busyKey !== null}
              className="rounded border border-red-900 bg-red-700 px-4 py-3.5 text-sm font-bold uppercase tracking-wider text-white hover:bg-red-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busyKey === 'pause' ? 'Pausing…' : 'PAUSE EVENT'}
            </button>
            <button
              type="button"
              onClick={handleResume}
              disabled={!isPaused || busyKey !== null}
              className="rounded border border-emerald-900 bg-emerald-700 px-4 py-3.5 text-sm font-bold uppercase tracking-wider text-white hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busyKey === 'resume' ? 'Resuming…' : 'RESUME EVENT'}
            </button>
          </div>

          <div className="mt-4 space-y-3 border-t border-neutral-200 pt-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="timer-label"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-600"
                >
                  Timer Label
                </label>
                <input
                  id="timer-label"
                  type="text"
                  placeholder="e.g. Round 2 Build"
                  value={timerLabel}
                  onChange={(e) => setTimerLabel(e.target.value)}
                  disabled={busyKey !== null}
                  className="mt-1 block w-full rounded border border-neutral-300 px-3 py-1.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="timer-minutes"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-600"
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
                  className="mt-1 block w-full rounded border border-neutral-300 px-3 py-1.5 font-mono text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleTimerStart}
                disabled={busyKey !== null}
                className="rounded border border-neutral-950 bg-neutral-950 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyKey === 'timer-start' ? 'Starting…' : 'Start Timer'}
              </button>
              <button
                type="button"
                onClick={handleTimerClear}
                disabled={busyKey !== null}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-neutral-800 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyKey === 'timer-clear' ? 'Clearing…' : 'Clear Timer'}
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Middle Row: Round Controls | Projector Control | Freeze Controls */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Round Controls */}
        <section className="border border-neutral-300 bg-white p-5">
          <h2 className="border-b border-neutral-200 pb-3 text-sm font-bold uppercase tracking-wider text-neutral-950">
            Round Controls
          </h2>

          <div className="mt-4 space-y-4">
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-600">
                Select Round
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {([1, 2, 3] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setSelectedRound(r);
                      setConfirmCloseRound(null);
                    }}
                    className={`rounded border px-3 py-2 text-xs font-semibold uppercase tracking-wider ${
                      selectedRound === r
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100'
                    }`}
                  >
                    Round {r}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="round-minutes"
                className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-600"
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
                className="mt-1 block w-full rounded border border-neutral-300 px-3 py-1.5 font-mono text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-neutral-500">
                {selectedRound === 3
                  ? 'Round 3 sets the active round; individual lots manage their own timers.'
                  : 'Enter 0 or leave blank for no deadline.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRoundOpen}
                disabled={busyKey !== null}
                className="rounded border border-neutral-950 bg-neutral-950 px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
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
                    className="rounded border border-red-800 bg-red-700 px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busyKey === 'round-close'
                      ? 'Closing…'
                      : `Confirm Close R${selectedRound}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCloseRound(null)}
                    disabled={busyKey !== null}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleRoundClose}
                  disabled={busyKey !== null}
                  className="rounded border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-red-800 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Close Round {selectedRound}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Projector Control */}
        <section className="border border-neutral-300 bg-white p-5">
          <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">
              Projector Control
            </h2>
            <a
              href="/display"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded border border-neutral-900 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-900 hover:bg-neutral-100"
            >
              Open Projector
            </a>
          </div>

          <p className="mt-3 text-xs text-neutral-600">
            Select which leaderboard is published to <code className="font-mono">/display</code>.
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {(
              [
                { value: null, label: 'None' },
                { value: 'r1', label: 'Round 1' },
                { value: 'r2', label: 'Round 2' },
                { value: 'r3', label: 'Round 3' },
              ] as const
            ).map((opt) => {
              const active = currentBoard === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => handleBoardChange(opt.value)}
                  disabled={busyKey !== null}
                  className={`rounded border px-3 py-2.5 text-xs font-semibold uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-50 ${
                    active
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Freeze Controls */}
        <section className="border border-neutral-300 bg-white p-5">
          <h2 className="border-b border-neutral-200 pb-3 text-sm font-bold uppercase tracking-wider text-neutral-950">
            Freeze Controls
          </h2>
          <p className="mt-3 text-xs text-neutral-600">
            Freezing blocks scoring/claims/submissions for that round. Freezing
            requires two-click confirmation.
          </p>

          <div className="mt-3 space-y-2.5">
            {freezeStates.map(({ round, frozen }) => (
              <div
                key={round}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-neutral-200 bg-neutral-50 px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-900">
                    Round {round}
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      frozen
                        ? 'border-red-700 bg-red-50 text-red-900'
                        : 'border-neutral-300 bg-white text-neutral-600'
                    }`}
                  >
                    {frozen ? 'Frozen' : 'Writable'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {!frozen && confirmFreezeRound === round ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleFreezeToggle(round, frozen)}
                        disabled={busyKey !== null}
                        className="rounded border border-red-800 bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                      >
                        Confirm Freeze
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmFreezeRound(null)}
                        disabled={busyKey !== null}
                        className="rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-100"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleFreezeToggle(round, frozen)}
                      disabled={busyKey !== null}
                      className={`rounded border px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${
                        frozen
                          ? 'border-neutral-900 bg-white text-neutral-900 hover:bg-neutral-100'
                          : 'border-red-300 bg-white text-red-800 hover:bg-red-50'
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

      {/* Qualification Management */}
      <section className="border border-neutral-300 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 pb-4">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">
              Qualification &amp; Authoritative Standings
            </h2>
            <p className="mt-1 text-xs text-neutral-600">
              Uses <code className="font-mono">r1_leaderboard()</code>,{' '}
              <code className="font-mono">r2_leaderboard()</code>, and{' '}
              <code className="font-mono">r3_leaderboard()</code>. In{' '}
              <code className="font-mono">schema.sql</code>,{' '}
              <code className="font-mono">set_qualified(p_round, p_team_ids)</code>{' '}
              advances selected teams to Round 2 (from R1) or Round 3 (from R2)
              and resets unselected teams above that threshold.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'r1', label: 'R1 → Qualify R2' },
                { id: 'r2', label: 'R2 → Qualify R3' },
                { id: 'r3', label: 'R3 Standings' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSourceChange(opt.id)}
                className={`rounded border px-3 py-1.5 text-xs font-semibold uppercase tracking-wider ${
                  qualifySource === opt.id
                    ? 'border-neutral-950 bg-neutral-950 text-white'
                    : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100'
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
                  className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-600"
                >
                  Top N Teams
                </label>
                <input
                  id="qualify-top-n"
                  type="number"
                  min="0"
                  step="1"
                  value={topNInput}
                  onChange={(e) => handleTopNChange(e.target.value)}
                  className="mt-1 w-28 rounded border border-neutral-300 px-3 py-1.5 font-mono text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
                />
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void loadLeaderboard(qualifySource)}
              disabled={loadingBoard}
              className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-50"
            >
              {loadingBoard ? 'Loading…' : 'Refresh Standings'}
            </button>
          </div>

          {qualifySource !== 'r3' ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-neutral-700">
                Selected: <strong className="font-mono">{selectedTeamIds.length}</strong>{' '}
                team(s) for Round {qualifySource === 'r1' ? 2 : 3}
              </span>

              {confirmQualify ? (
                <>
                  <button
                    type="button"
                    onClick={handleQualifySubmit}
                    disabled={busyKey !== null}
                    className="rounded border border-red-800 bg-red-700 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-red-800 disabled:opacity-50"
                  >
                    {busyKey === 'qualify'
                      ? 'Saving…'
                      : `Confirm Qualify ${selectedTeamIds.length} Teams`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmQualify(false)}
                    disabled={busyKey !== null}
                    className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-700 hover:bg-neutral-100"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleQualifySubmit}
                  disabled={busyKey !== null || activeQualifyRows.length === 0}
                  className="rounded border border-neutral-950 bg-neutral-950 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Apply Qualification
                </button>
              )}
            </div>
          ) : (
            <span className="text-xs text-neutral-500">
              Round 3 is the final round; qualification applies to Rounds 2 and 3.
            </span>
          )}
        </div>

        {tieBoundaryInfo ? (
          <div
            role="status"
            className="mt-3 rounded border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950"
          >
            {tieBoundaryInfo}
          </div>
        ) : null}

        {boardError ? (
          <div
            role="alert"
            className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900"
          >
            {boardError}
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto border border-neutral-200">
          {qualifySource === 'r1' ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-600">
                <tr>
                  <th className="px-3 py-2">Qualify</th>
                  <th className="px-3 py-2">Rank</th>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Team</th>
                  <th className="px-3 py-2">Score</th>
                  <th className="px-3 py-2">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {r1Rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-neutral-500">
                      No Round 1 standings available yet.
                    </td>
                  </tr>
                ) : (
                  r1Rows.map((row) => {
                    const checked = selectedTeamIds.includes(row.team_id);
                    return (
                      <tr
                        key={row.team_id}
                        className={checked ? 'bg-emerald-50/40' : 'bg-white'}
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${row.code} for Round 2`}
                            checked={checked}
                            onChange={() => toggleTeamSelection(row.team_id)}
                          />
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold">
                          #{row.rank}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold">
                          {row.code}
                        </td>
                        <td className="px-3 py-2 text-neutral-900">{row.name}</td>
                        <td className="px-3 py-2 font-mono">{row.score}</td>
                        <td className="px-3 py-2 font-mono text-neutral-600">
                          {formatTimestamp(row.submitted_at)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : qualifySource === 'r2' ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-600">
                <tr>
                  <th className="px-3 py-2">Qualify</th>
                  <th className="px-3 py-2">Rank</th>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Team</th>
                  <th className="px-3 py-2">Theme</th>
                  <th className="px-3 py-2">Avg Total</th>
                  <th className="px-3 py-2">Avg Integration</th>
                  <th className="px-3 py-2">Judges</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {r2Rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-neutral-500">
                      No Round 2 standings available yet.
                    </td>
                  </tr>
                ) : (
                  r2Rows.map((row) => {
                    const checked = selectedTeamIds.includes(row.team_id);
                    return (
                      <tr
                        key={row.team_id}
                        className={checked ? 'bg-emerald-50/40' : 'bg-white'}
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${row.code} for Round 3`}
                            checked={checked}
                            onChange={() => toggleTeamSelection(row.team_id)}
                          />
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold">
                          #{row.rank}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold">
                          {row.code}
                        </td>
                        <td className="px-3 py-2 text-neutral-900">{row.name}</td>
                        <td className="px-3 py-2 text-neutral-700">
                          {row.theme ?? '—'}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {row.avg_total ?? 'Unscored'}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {row.avg_integration ?? '—'}
                        </td>
                        <td className="px-3 py-2 font-mono">{row.judges}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-600">
                <tr>
                  <th className="px-3 py-2">Rank</th>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Team</th>
                  <th className="px-3 py-2">Points</th>
                  <th className="px-3 py-2">Solves</th>
                  <th className="px-3 py-2">Credits Left</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {r3Rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-neutral-500">
                      No Round 3 standings available yet.
                    </td>
                  </tr>
                ) : (
                  r3Rows.map((row) => (
                    <tr key={row.team_id} className="bg-white">
                      <td className="px-3 py-2 font-mono font-semibold">
                        #{row.rank}
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold">
                        {row.code}
                      </td>
                      <td className="px-3 py-2 text-neutral-900">{row.name}</td>
                      <td className="px-3 py-2 font-mono">{row.points}</td>
                      <td className="px-3 py-2 font-mono">{row.solves}</td>
                      <td className="px-3 py-2 font-mono">{row.credits_left}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Round Management Navigation */}
      <section className="border border-neutral-300 bg-white p-5">
        <h2 className="border-b border-neutral-200 pb-3 text-sm font-bold uppercase tracking-wider text-neutral-950">
          Round Management Modules
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Link
            href="/admin/r1"
            className="block rounded border border-neutral-300 bg-neutral-50 p-4 hover:border-neutral-950 hover:bg-white"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-950">
              Round 1 Console →
            </p>
            <p className="mt-1 text-xs text-neutral-600">
              Question bank, decoys, grid generation, and print sheets (M3).
            </p>
          </Link>
          <Link
            href="/admin/r2"
            className="block rounded border border-neutral-300 bg-neutral-50 p-4 hover:border-neutral-950 hover:bg-white"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-950">
              Round 2 Console →
            </p>
            <p className="mt-1 text-xs text-neutral-600">
              Themes, drops schedule, judge assignments, and offline records (M4).
            </p>
          </Link>
          <Link
            href="/admin/r3"
            className="block rounded border border-neutral-300 bg-neutral-50 p-4 hover:border-neutral-950 hover:bg-white"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-950">
              Round 3 Console →
            </p>
            <p className="mt-1 text-xs text-neutral-600">
              Auction lots, credit settings, and bid/solve controls (M5).
            </p>
          </Link>
        </div>
      </section>
    </div>
  );
}
