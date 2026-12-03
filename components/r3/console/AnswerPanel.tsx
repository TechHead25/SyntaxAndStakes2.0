'use client';

import { useState } from 'react';
import type { R3Api } from '@/lib/r3/api';
import type { R3Answer, R3ConsoleTeam, R3Lifeline, R3Lot, R3Settings, Verdict } from '@/lib/r3/types';
import { Badge, Button, cx, fmtTime } from '../ui';

/** "HH:MM:SS" typed by the desk → ISO on today's date (device clock). */
function collectedIso(value: string): string | null {
  if (!value) return null;
  const [h, m, s] = value.split(':').map((x) => Number(x));
  const d = new Date();
  d.setHours(h || 0, m || 0, s || 0, 0);
  return d.toISOString();
}

export function AnswerPanel({
  api,
  lot,
  teams,
  answers,
  lifelines,
  settings,
  inPriority,
  solveOver,
  run,
  busy,
}: {
  api: R3Api;
  lot: R3Lot;
  teams: R3ConsoleTeam[];
  answers: R3Answer[];
  lifelines: R3Lifeline[];
  settings: R3Settings;
  inPriority: boolean;
  solveOver: boolean;
  run: <T>(key: string, fn: () => Promise<T>, success?: string | ((r: T) => string)) => Promise<T | undefined>;
  busy: string | null;
}) {
  const winnerOnly = settings.answer_mode === 'winner_only';
  const answering = winnerOnly
    ? teams.filter((t) => t.team_id === lot.winner_team_id)
    : [...teams].sort((a, b) => {
        // winner first, then teams that already answered, then the rest
        const w = (t: R3ConsoleTeam) => (t.team_id === lot.winner_team_id ? 0 : answers.some((x) => x.team_id === t.team_id) ? 1 : 2);
        return w(a) - w(b) || a.code.localeCompare(b.code);
      });

  if (answering.length === 0) {
    return (
      <p className="rounded border border-dashed border-[#51463A] p-4 text-sm text-[#9C8F7D]">
        No team won this lot, so nobody answers it. Close the lot to move on.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {answering.map((team) => (
        <AnswerTile
          key={team.team_id}
          api={api}
          lot={lot}
          team={team}
          answer={answers.find((a) => a.team_id === team.team_id) ?? null}
          lifelines={lifelines.filter((l) => l.team_id === team.team_id)}
          settings={settings}
          locked={!winnerOnly && inPriority && team.team_id !== lot.winner_team_id}
          solveOver={solveOver}
          run={run}
          busy={busy}
        />
      ))}
    </div>
  );
}

function AnswerTile({
  api,
  lot,
  team,
  answer,
  lifelines,
  settings,
  locked,
  solveOver,
  run,
  busy,
}: {
  api: R3Api;
  lot: R3Lot;
  team: R3ConsoleTeam;
  answer: R3Answer | null;
  lifelines: R3Lifeline[];
  settings: R3Settings;
  locked: boolean;
  solveOver: boolean;
  run: <T>(key: string, fn: () => Promise<T>, success?: string | ((r: T) => string)) => Promise<T | undefined>;
  busy: string | null;
}) {
  const [text, setText] = useState('');
  const [at, setAt] = useState('');
  const isWinner = team.team_id === lot.winner_team_id;
  const hasHint = lifelines.some((l) => l.kind === 'hint');
  const hasTime = lifelines.some((l) => l.kind === 'time');
  const k = (s: string) => `${s}:${team.team_id}`;
  const marked = answer?.verdict != null;
  const closed = lot.status === 'closed';

  const submit = async () => {
    const ok = await run(k('answer'), () => api.submitAnswer(lot.id, team.team_id, text, collectedIso(at)), `${team.code}: answer saved`);
    if (ok !== undefined) {
      setText('');
      setAt('');
    }
  };

  const judge = (v: Verdict | null) =>
    run(k('judge'), () => api.judge(lot.id, team.team_id, v), v ? `${team.code} marked ${v}` : `${team.code} verdict cleared`);

  return (
    <div
      className={cx(
        'rounded border p-3',
        answer?.verdict === 'correct' ? 'border-[#43866a] bg-[#1d2a1c]' : answer?.verdict === 'incorrect' ? 'border-[#C43D32] bg-[#2a1a17]' : 'border-[#51463A] bg-[#171511]',
        locked && 'opacity-50',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-base font-bold text-[#EBD3AF]">{team.code}</span>
        <span className="text-sm text-[#9C8F7D]">{team.name}</span>
        {isWinner ? <Badge tone="gold">Lot winner</Badge> : null}
        {lifelines.map((l) => (
          <Badge key={l.kind} tone="red">
            {l.kind === 'hint' ? 'Hint' : `+${l.extra_seconds}s`} −{l.cost}
          </Badge>
        ))}
        {locked ? <Badge>Priority window</Badge> : null}
        {answer?.fastest ? <Badge tone="green">Fastest +20</Badge> : null}
        {answer?.verdict === 'correct' ? <Badge tone="green">+100</Badge> : null}
      </div>

      {answer ? (
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-start">
          <div className="min-w-0">
            <p className="rounded whitespace-pre-wrap break-words border border-[#51463A] bg-[#0f0e0b] p-2 font-mono text-sm text-[#EBD3AF]">
              {answer.answer}
            </p>
            <p className="mt-1 text-[11px] text-[#9C8F7D]">
              Collected {fmtTime(answer.answered_at)} · entered by {answer.entered_by ?? '—'}
              {answer.judged_by ? ` · marked by ${answer.judged_by}` : ''}
            </p>
          </div>
          <div className="flex gap-1">
            <Button
              variant={answer.verdict === 'correct' ? 'success' : 'secondary'}
              size="lg"
              aria-label={`Mark ${team.code} correct`}
              busy={busy === k('judge')}
              onClick={() => void judge('correct')}
            >
              ✓
            </Button>
            <Button
              variant={answer.verdict === 'incorrect' ? 'danger' : 'secondary'}
              size="lg"
              aria-label={`Mark ${team.code} incorrect`}
              busy={busy === k('judge')}
              onClick={() => void judge('incorrect')}
            >
              ✗
            </Button>
            {marked ? (
              <Button size="lg" onClick={() => void judge(null)} title="Clear verdict">
                Clear
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {!marked && !closed ? (
        <form
          className="mt-2 grid gap-2 sm:grid-cols-[1fr_9rem_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <textarea
            aria-label={`Answer slip for ${team.code}`}
            placeholder={answer ? 'Replace answer (resubmit before marking)…' : 'Type the answer slip…'}
            value={text}
            disabled={locked}
            rows={2}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void submit();
              }
            }}
            className="rounded min-h-10 border border-[#51463A] bg-[#0f0e0b] px-2 py-1.5 font-mono text-sm text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none"
          />
          <input
            type="time"
            step={1}
            aria-label="Slip collected at"
            title="Time the slip was collected (blank = now)"
            value={at}
            disabled={locked}
            onChange={(e) => setAt(e.target.value)}
            className="rounded h-10 border border-[#51463A] bg-[#0f0e0b] px-2 font-mono text-sm text-[#EBD3AF] [color-scheme:dark] focus:border-[#C6A269] focus:outline-none"
          />
          <Button type="submit" variant="primary" disabled={locked || !text.trim()} busy={busy === k('answer')}>
            Save
          </Button>
        </form>
      ) : null}

      {settings.lifelines_on && lot.status === 'solving' && !marked && !locked && !solveOver ? (
        <div className="mt-2 flex flex-wrap gap-2 border-t border-[#51463A] pt-2">
          <span className="self-center text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">
            Lifeline (slip team)
          </span>
          <Button
            size="sm"
            disabled={hasHint || !lot.hint.trim() || (lot.lot_type === 'hint' && isWinner) || team.wallet < settings.hint_cost}
            busy={busy === k('hint')}
            onClick={() => void run(k('hint'), () => api.applyLifeline(lot.id, team.team_id, 'hint'), `${team.code}: hint bought`)}
          >
            Hint −{settings.hint_cost}
          </Button>
          <Button
            size="sm"
            disabled={hasTime || team.wallet < settings.time_cost}
            busy={busy === k('time')}
            onClick={() => void run(k('time'), () => api.applyLifeline(lot.id, team.team_id, 'time'), `${team.code}: +${settings.time_seconds}s`)}
          >
            +{settings.time_seconds}s −{settings.time_cost}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
