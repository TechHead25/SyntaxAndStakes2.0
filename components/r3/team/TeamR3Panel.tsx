'use client';

import { useState } from 'react';
import { useToast } from '@/components/Toast';
import type { R3Api } from '@/lib/r3/api';
import { secondsLeft } from '@/lib/r3/hooks';
import type { LifelineKind, R3TeamLot, R3TeamState } from '@/lib/r3/types';
import { Badge, Button, ConfirmButton, Countdown, credits, cx, EmptyState, fmtTime, Panel } from '../ui';

/**
 * A team's Round 3 screen: wallet, the live lot (riddle → sealed bid →
 * result → question, lifelines and answer), lot history and, when the admin
 * publishes it, the leaderboard. Everything comes from r3_team_state(), so
 * the server decides what this team may see.
 */
export function TeamR3Panel({
  api,
  state,
  now,
  offset,
  refresh,
}: {
  api: R3Api;
  state: R3TeamState;
  now: number;
  offset: number;
  refresh: () => Promise<void>;
}) {
  const lot = state.lot ?? null;
  const s = state.settings;

  return (
    <div className="space-y-4">
      {/* Scoreboard strip */}
      <div className="rounded grid grid-cols-2 border border-[#51463A] bg-[#24211C] sm:grid-cols-4">
        <Stat label="Wallet" value={credits(state.wallet)} sub={`of ${credits(s?.credits)} credits`} gold />
        <Stat label="Points" value={String(state.points ?? 0)} sub={`${state.solves ?? 0} correct`} />
        <Stat label="Rank" value={state.rank ? `#${state.rank}` : '—'} sub="of Round 3 teams" />
        <Stat label="Lots" value={`${state.lots_closed ?? 0}/${state.lots_total ?? 0}`} sub="closed" />
      </div>

      {state.event.paused_at ? (
        <p className="rounded border border-[#C43D32] bg-[#C43D32]/15 p-3 text-center text-sm font-semibold text-[#f08072]">
          The event is paused. Timers are stopped.
        </p>
      ) : null}
      {state.event.frozen ? (
        <p className="rounded border border-[#51463A] p-3 text-center text-sm text-[#9C8F7D]">Round 3 is frozen. Results are final.</p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          {!lot ? (
            <Panel title="Auction floor">
              <div className="py-10 text-center">
                <p className="text-3xl font-bold text-[#EBD3AF]">
                  {(state.lots_total ?? 0) > 0 && state.lots_closed === state.lots_total ? 'The auction is over' : 'Waiting for the next lot'}
                </p>
                <p className="mt-2 text-sm text-[#9C8F7D]">
                  {(state.lots_total ?? 0) > 0 && state.lots_closed === state.lots_total
                    ? 'Watch the projector for the final standings.'
                    : 'The auctioneer will open bidding shortly. This screen updates on its own.'}
                </p>
              </div>
            </Panel>
          ) : (
            <LotCard key={`${lot.id}-${lot.status}-${lot.bid_round}`} api={api} state={state} lot={lot} now={now} offset={offset} refresh={refresh} />
          )}
        </div>

        <div className="space-y-4">
          <Rules state={state} />
          <History state={state} />
          {state.leaderboard ? <Board state={state} /> : null}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, gold }: { label: string; value: string; sub?: string; gold?: boolean }) {
  return (
    <div className="border-b border-r border-[#51463A] px-4 py-3 sm:border-b-0 [&:nth-child(2)]:border-r-0 sm:[&:nth-child(2)]:border-r sm:last:border-r-0">
      <span className="block text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">{label}</span>
      <span className={cx('block font-mono text-3xl font-bold tabular-nums', gold ? 'text-[#C6A269]' : 'text-[#EBD3AF]')}>{value}</span>
      {sub ? <span className="block text-[11px] text-[#9C8F7D]">{sub}</span> : null}
    </div>
  );
}

function LotCard({
  api,
  state,
  lot,
  now,
  offset,
  refresh,
}: {
  api: R3Api;
  state: R3TeamState;
  lot: R3TeamLot;
  now: number;
  offset: number;
  refresh: () => Promise<void>;
}) {
  const paused = state.event.paused_at;
  return (
    <Panel
      title={`Lot ${lot.seq}${(state.lots_total ?? 0) ? ` of ${state.lots_total}` : ''}`}
      actions={<Badge tone={lot.lot_type === 'hint' ? 'gold' : 'muted'}>{lot.lot_type === 'hint' ? 'Hint lot' : 'Priority lot'}</Badge>}
    >
      {/* What is being auctioned */}
      {lot.status !== 'solving' ? (
        lot.riddle ? (
          <div className="mb-4 rounded-r border-l-4 border-[#C6A269] bg-[#171511] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#C6A269]">Riddle</p>
            <p className="mt-1 text-xl italic leading-relaxed text-[#EBD3AF]">{lot.riddle}</p>
          </div>
        ) : lot.title ? (
          <div className="mb-4 rounded-r border-l-4 border-[#C6A269] bg-[#171511] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#C6A269]">Challenge</p>
            <p className="mt-1 text-2xl font-bold text-[#EBD3AF]">{lot.title}</p>
          </div>
        ) : (
          <p className="mb-4 text-sm text-[#9C8F7D]">Mystery lot: no clue this time.</p>
        )
      ) : null}

      {lot.status === 'bidding' ? <Bidding api={api} state={state} lot={lot} seconds={secondsLeft(lot.bid_ends_at, now, offset, paused)} paused={!!paused} refresh={refresh} /> : null}
      {lot.status === 'awarded' ? <Awarded lot={lot} /> : null}
      {lot.status === 'solving' ? <Solving api={api} state={state} lot={lot} now={now} offset={offset} refresh={refresh} /> : null}
    </Panel>
  );
}

function Bidding({
  api,
  state,
  lot,
  seconds,
  paused,
  refresh,
}: {
  api: R3Api;
  state: R3TeamState;
  lot: R3TeamLot;
  seconds: number | null;
  paused: boolean;
  refresh: () => Promise<void>;
}) {
  const toast = useToast();
  const inc = state.settings?.increment ?? 10;
  const wallet = state.wallet ?? 0;
  const [value, setValue] = useState(lot.my_bid ? String(lot.my_bid) : '');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const amount = Number(value);
  const timeUp = seconds === 0;

  const bump = (d: number) => {
    const base = Number.isFinite(amount) ? amount : 0;
    const next = Math.min(wallet - (wallet % inc), Math.max(inc, base + d));
    setValue(String(next));
    setErr(null);
  };

  const place = async () => {
    if (!Number.isInteger(amount) || amount <= 0) return setErr('Enter a bid above 0');
    if (amount % inc !== 0) return setErr(`Bids go up in steps of ${inc}`);
    if (amount > wallet) return setErr(`You only have ${wallet} credits`);
    setSaving(true);
    try {
      await api.teamBid(amount);
      toast.success(lot.my_bid ? `Bid changed to ${amount}` : `Sealed bid of ${amount} placed`);
      setErr(null);
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Bid refused');
    } finally {
      setSaving(false);
    }
  };

  if (lot.is_rebid && !lot.in_rebid) {
    return (
      <div className="space-y-3">
        <Countdown label={`Re-bid · round ${lot.bid_round}`} seconds={seconds} paused={paused} size="lg" />
        <p className="rounded border border-[#51463A] p-4 text-center text-[#9C8F7D]">
          The top bids tied. Only the tied teams are re-bidding. Hang tight!
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Countdown label={lot.is_rebid ? `Tie! Re-bid round ${lot.bid_round}` : 'Bidding closes in'} seconds={seconds} paused={paused} size="lg" />
      {lot.is_rebid ? (
        <p className="rounded border border-[#C6A269] p-3 text-sm text-[#C6A269]">Your bid tied for the top. Place a new sealed bid to break the tie.</p>
      ) : null}

      <div className="rounded border border-[#51463A] bg-[#171511] p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">Your sealed bid</p>
        <p className="mt-1 text-sm text-[#9C8F7D]">
          Highest bid wins the right to answer. Only the winner pays. Other teams can&apos;t see your bid.
        </p>
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void place();
          }}
        >
          <div className="flex items-stretch gap-2">
            <Button size="lg" onClick={() => bump(-inc)} disabled={!lot.can_bid || timeUp} aria-label={`Lower by ${inc}`}>−</Button>
            <input
              inputMode="numeric"
              aria-label="Bid amount"
              value={value}
              disabled={!lot.can_bid || timeUp || saving}
              placeholder={`×${inc}`}
              title={`Bids go up in steps of ${inc}`}
              onChange={(e) => {
                setValue(e.target.value.replace(/\D/g, ''));
                setErr(null);
              }}
              className="rounded h-12 min-w-0 flex-1 border border-[#51463A] bg-[#0f0e0b] px-3 text-center font-mono text-3xl font-bold text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none disabled:opacity-50"
            />
            <Button size="lg" onClick={() => bump(inc)} disabled={!lot.can_bid || timeUp} aria-label={`Raise by ${inc}`}>+</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {[inc * 5, inc * 10, inc * 25].map((d) => (
              <Button key={d} size="sm" disabled={!lot.can_bid || timeUp} onClick={() => bump(d)}>
                +{d}
              </Button>
            ))}
            <Button size="sm" disabled={!lot.can_bid || timeUp || wallet < inc} onClick={() => { setValue(String(wallet - (wallet % inc))); setErr(null); }}>
              All in ({wallet - (wallet % inc)})
            </Button>
          </div>
          {err ? <p className="text-sm text-[#f08072]" role="alert">{err}</p> : null}
          <Button type="submit" variant="primary" size="xl" busy={saving} disabled={!lot.can_bid || timeUp || !value}>
            {lot.my_bid ? 'Change my bid' : 'Place sealed bid'}
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className={lot.my_bid ? 'font-bold text-[#70b895]' : 'text-[#9C8F7D]'}>
            {lot.my_bid ? `✓ Bid in: ${credits(lot.my_bid)} credits (you can change it until time is up)` : 'No bid placed yet'}
          </span>
          <span className="text-[#9C8F7D]">{lot.bids_in} team{lot.bids_in === 1 ? '' : 's'} have bid</span>
        </div>
        {timeUp ? <p className="mt-2 text-sm text-[#f08072]">Time is up. Waiting for the auctioneer to close bidding.</p> : null}
      </div>
    </div>
  );
}

function Awarded({ lot }: { lot: R3TeamLot }) {
  if (!lot.winner) {
    return <p className="py-8 text-center text-2xl font-bold text-[#9C8F7D]">No bids. This lot goes unsold.</p>;
  }
  return (
    <div className={cx('py-8 text-center', lot.i_won && 'rounded border-2 border-[#C6A269] bg-[#2b2418]')}>
      <p className="text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">Sold</p>
      <p className="mt-1 text-4xl font-bold text-[#C6A269]">{lot.i_won ? 'You won the lot!' : `${lot.winner.code} · ${lot.winner.name}`}</p>
      <p className="mt-2 font-mono text-xl text-[#EBD3AF]">for {credits(lot.winning_bid)} credits</p>
      <p className="mt-3 text-sm text-[#9C8F7D]">
        {lot.i_won ? 'The question appears here when solving starts. Get ready!' : 'Not yours this time. Save your credits for the next lot.'}
      </p>
    </div>
  );
}

function Solving({
  api,
  state,
  lot,
  now,
  offset,
  refresh,
}: {
  api: R3Api;
  state: R3TeamState;
  lot: R3TeamLot;
  now: number;
  offset: number;
  refresh: () => Promise<void>;
}) {
  const toast = useToast();
  const s = state.settings;
  const paused = state.event.paused_at;
  const myLeft = secondsLeft(lot.my_deadline, now, offset, paused);
  const prioLeft = secondsLeft(lot.priority_ends_at, now, offset, paused);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [buying, setBuying] = useState<LifelineKind | null>(null);
  const marked = lot.my_answer?.verdict != null;
  const usedHint = lot.lifelines.some((l) => l.kind === 'hint');
  const usedTime = lot.lifelines.find((l) => l.kind === 'time');
  const freeHint = lot.lot_type === 'hint' && lot.i_won;

  const submit = async () => {
    if (!text.trim()) return;
    setSaving(true);
    try {
      await api.teamAnswer(text);
      toast.success(lot.my_answer ? 'Answer updated' : 'Answer submitted');
      setText('');
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Answer refused');
    } finally {
      setSaving(false);
    }
  };

  const buy = async (kind: LifelineKind) => {
    setBuying(kind);
    try {
      const cost = await api.teamLifeline(kind);
      toast.success(kind === 'hint' ? `Hint unlocked (−${cost} credits)` : `+${s?.time_seconds}s added (−${cost} credits)`);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Lifeline refused');
    } finally {
      setBuying(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {lot.winner ? (
          <span className="text-[#9C8F7D]">
            Won by <b className="text-[#C6A269]">{lot.i_won ? 'your team' : `${lot.winner.code} · ${lot.winner.name}`}</b> for {credits(lot.winning_bid)}
          </span>
        ) : (
          <span className="text-[#9C8F7D]">Unsold lot</span>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Countdown label={usedTime ? `Your time (+${usedTime.extra_seconds}s)` : 'Time left'} seconds={myLeft} paused={!!paused} size="lg" />
        {lot.priority_ends_at && prioLeft !== null && prioLeft > 0 ? (
          <Countdown label={lot.i_won ? 'Your priority window' : 'Priority window (winner only)'} seconds={prioLeft} paused={!!paused} size="lg" />
        ) : null}
      </div>

      <div className="rounded border border-[#51463A] bg-[#171511] p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#C6A269]">Question</p>
        {lot.title ? <h3 className="mt-1 text-2xl font-bold text-[#EBD3AF]">{lot.title}</h3> : null}
        <p className="mt-2 whitespace-pre-wrap font-mono text-sm leading-relaxed text-[#EBD3AF]">{lot.prompt}</p>
        {lot.hint ? (
          <div className="rounded mt-3 border border-dashed border-[#C6A269] bg-[#2b2418] p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#C6A269]">{freeHint ? 'Your hint (hint lot)' : 'Hint lifeline'}</p>
            <p className="mt-1 text-sm text-[#EBD3AF]">{lot.hint}</p>
          </div>
        ) : null}
      </div>

      {lot.can_answer || lot.my_answer ? (
        <div className="rounded border border-[#51463A] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">Your answer</p>
          {lot.my_answer ? (
            <div className={cx('rounded mt-2 border p-3', lot.my_answer.verdict === 'correct' ? 'border-[#43866a] bg-[#1d2a1c]' : lot.my_answer.verdict === 'incorrect' ? 'border-[#C43D32] bg-[#2a1a17]' : 'border-[#51463A] bg-[#0f0e0b]')}>
              <p className="whitespace-pre-wrap break-words font-mono text-sm text-[#EBD3AF]">{lot.my_answer.answer}</p>
              <p className="mt-1 text-[11px] text-[#9C8F7D]">
                Submitted {fmtTime(lot.my_answer.answered_at)} ·{' '}
                {lot.my_answer.verdict === 'correct' ? (
                  <b className="text-[#70b895]">Correct! +100</b>
                ) : lot.my_answer.verdict === 'incorrect' ? (
                  <b className="text-[#f08072]">Incorrect</b>
                ) : (
                  'Waiting for the judges'
                )}
              </p>
            </div>
          ) : null}
          {lot.can_answer && !marked ? (
            <form
              className="mt-3 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <textarea
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={lot.my_answer ? 'Submit a new answer to replace the one above (allowed until it is marked)…' : 'Write your answer or code here…'}
                className="rounded w-full border border-[#51463A] bg-[#0f0e0b] p-3 font-mono text-sm text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none"
              />
              <Button type="submit" variant="primary" size="xl" busy={saving} disabled={!text.trim()}>
                {lot.my_answer ? 'Replace answer' : 'Submit answer'}
              </Button>
            </form>
          ) : null}
        </div>
      ) : (
        <p className="rounded border border-[#51463A] p-4 text-center text-[#9C8F7D]">{lot.answer_block ?? 'You are not answering this lot.'} Watch and learn!</p>
      )}

      {s?.lifelines_on && lot.can_answer && !marked ? (
        <div className="rounded border border-[#51463A] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">Lifelines · one of each per lot</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <LifelineButton
              title="Reveal hint"
              desc={freeHint ? 'You already have it: this is a hint lot.' : !lot.has_hint ? 'No hint for this lot.' : 'Unlock a hint for this question.'}
              cost={s.hint_cost}
              used={usedHint}
              disabled={freeHint || !lot.has_hint || (state.wallet ?? 0) < s.hint_cost}
              busy={buying === 'hint'}
              onBuy={() => void buy('hint')}
            />
            <LifelineButton
              title={`Extra time +${s.time_seconds}s`}
              desc="More time for your team only."
              cost={s.time_cost}
              used={!!usedTime}
              disabled={(state.wallet ?? 0) < s.time_cost}
              busy={buying === 'time'}
              onBuy={() => void buy('time')}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function LifelineButton({
  title,
  desc,
  cost,
  used,
  disabled,
  busy,
  onBuy,
}: {
  title: string;
  desc: string;
  cost: number;
  used: boolean;
  disabled: boolean;
  busy: boolean;
  onBuy: () => void;
}) {
  return (
    <div className={cx('rounded flex flex-col justify-between gap-2 border p-3', used ? 'border-[#43866a] bg-[#1d2a1c]' : 'border-[#51463A] bg-[#171511]')}>
      <div>
        <p className="font-bold text-[#EBD3AF]">{title}</p>
        <p className="text-xs text-[#9C8F7D]">{used ? 'Used on this lot.' : desc}</p>
      </div>
      {used ? (
        <Badge tone="green">Used · −{cost}</Badge>
      ) : (
        <ConfirmButton variant="secondary" size="sm" confirmLabel={`Spend ${cost} credits?`} disabled={disabled} busy={busy} onConfirm={onBuy}>
          Use for {cost} credits
        </ConfirmButton>
      )}
    </div>
  );
}

function Rules({ state }: { state: R3TeamState }) {
  const s = state.settings;
  if (!s) return null;
  return (
    <details className="rounded border border-[#51463A] bg-[#24211C]">
      <summary className="cursor-pointer px-4 py-2.5 text-base font-semibold text-[#EBD3AF]">How it works</summary>
      <ul className="list-disc space-y-1.5 px-8 pb-4 text-sm text-[#9C8F7D]">
        <li>Every team starts with {credits(s.credits)} credits.</li>
        <li>{s.riddle_mode ? 'Each lot opens with a riddle about the challenge.' : 'Each lot opens with its title.'} Place one sealed bid, in steps of {s.increment}.</li>
        <li>Highest bid wins and pays. Tied top bids go to a quick re-bid.</li>
        <li>{s.answer_mode === 'winner_only' ? 'Only the winning team answers the question.' : 'The winner answers first; after the priority window everyone can.'}</li>
        <li>Correct answer: +100 points. Fastest correct: +20 more.</li>
        {s.lifelines_on ? <li>Stuck? Buy a hint ({s.hint_cost}) or +{s.time_seconds}s ({s.time_cost}).</li> : null}
        <li>Ranking: points, then correct answers, then credits left.</li>
      </ul>
    </details>
  );
}

function History({ state }: { state: R3TeamState }) {
  const rows = state.history ?? [];
  return (
    <Panel title="Your auction history" bodyClassName="p-0">
      {rows.length === 0 ? (
        <div className="p-3">
          <EmptyState>No lots closed yet.</EmptyState>
        </div>
      ) : (
        <ul>
          {rows.map((h) => (
            <li key={h.seq} className="flex items-center justify-between gap-2 border-b border-[#51463A] px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="font-mono font-bold text-[#C6A269]">{h.seq}</span>{' '}
                <span className="text-[#EBD3AF]">{h.title}</span>
                <span className="block text-[11px] text-[#9C8F7D]">
                  {h.i_won ? `You won · −${h.winning_bid}` : h.winner_code ? `Won by ${h.winner_code}` : 'Unsold'}
                  {h.lifeline_spend ? ` · lifelines −${h.lifeline_spend}` : ''}
                </span>
              </span>
              {h.my_verdict === 'correct' ? <Badge tone="green">+100</Badge> : h.my_verdict === 'incorrect' ? <Badge tone="red">✗</Badge> : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Board({ state }: { state: R3TeamState }) {
  return (
    <Panel title="Leaderboard" bodyClassName="p-0">
      <table className="w-full text-sm">
        <tbody>
          {(state.leaderboard ?? []).map((r) => (
            <tr key={r.code} className={cx('border-b border-[#51463A]/60', r.code === state.team.code && 'bg-[#2b2418]')}>
              <td className="px-3 py-1.5 font-mono font-bold text-[#C6A269]">{r.rank}</td>
              <td className="px-1 py-1.5">
                <span className="font-mono font-bold text-[#EBD3AF]">{r.code}</span> <span className="text-[#9C8F7D]">{r.name}</span>
              </td>
              <td className="px-3 py-1.5 text-right font-mono font-bold text-[#EBD3AF]">{r.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
