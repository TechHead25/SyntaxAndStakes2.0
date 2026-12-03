'use client';

import { useRef, useState } from 'react';
import type { R3Api } from '@/lib/r3/api';
import type { R3Bid, R3ConsoleTeam, R3Lot } from '@/lib/r3/types';
import { credits, cx } from '../ui';

/**
 * One tile per team. Type a bid, press Enter: r3_place_bid runs and focus
 * jumps to the next open tile so the score desk can enter slips quickly.
 * Errors (over wallet, wrong increment) show inline in the tile.
 */
export function BidGrid({
  api,
  lot,
  teams,
  bids,
  increment,
  disabled,
  onChanged,
}: {
  api: R3Api;
  lot: R3Lot;
  teams: R3ConsoleTeam[];
  bids: R3Bid[];
  increment: number;
  disabled: boolean;
  onChanged: () => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState<Record<number, boolean>>({});
  const inputs = useRef<Map<number, HTMLInputElement>>(new Map());

  const roundBids = new Map(bids.filter((b) => b.bid_round === lot.bid_round).map((b) => [b.team_id, b]));
  const eligible = (teamId: number) => !lot.eligible_team_ids || lot.eligible_team_ids.includes(teamId);
  const open = teams.filter((t) => eligible(t.team_id));
  const top = Math.max(0, ...Array.from(roundBids.values()).map((b) => b.amount));

  const focusNext = (teamId: number) => {
    const idx = open.findIndex((t) => t.team_id === teamId);
    const next = open[idx + 1] ?? open[0];
    if (next) inputs.current.get(next.team_id)?.focus();
  };

  const submit = async (team: R3ConsoleTeam) => {
    const raw = (drafts[team.team_id] ?? '').trim();
    if (!raw) {
      focusNext(team.team_id);
      return;
    }
    const amount = Number(raw);
    if (!Number.isInteger(amount) || amount <= 0) {
      setErrors((e) => ({ ...e, [team.team_id]: 'Whole number above 0' }));
      return;
    }
    // Move on straight away so the desk can keep typing while this saves.
    setSaving((x) => ({ ...x, [team.team_id]: true }));
    focusNext(team.team_id);
    try {
      await api.placeBid(lot.id, team.team_id, amount);
      setErrors((e) => ({ ...e, [team.team_id]: '' }));
      setDrafts((d) => (d[team.team_id] === raw ? { ...d, [team.team_id]: '' } : d));
      await onChanged();
    } catch (err) {
      setErrors((e) => ({ ...e, [team.team_id]: err instanceof Error ? err.message : 'Bid refused' }));
    } finally {
      setSaving((x) => ({ ...x, [team.team_id]: false }));
    }
  };

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
      {teams.map((team) => {
        const can = eligible(team.team_id) && !disabled;
        const bid = roundBids.get(team.team_id);
        const err = errors[team.team_id];
        const leading = bid && bid.amount === top && top > 0;
        return (
          <div
            key={team.team_id}
            className={cx(
              'rounded border p-2',
              !eligible(team.team_id) && 'opacity-35',
              err ? 'border-[#C43D32]' : leading ? 'border-[#C6A269]' : 'border-[#51463A]',
              bid ? 'bg-[#2b271f]' : 'bg-[#171511]',
            )}
          >
            <div className="flex items-baseline justify-between gap-1">
              <span className="font-mono text-sm font-bold text-[#EBD3AF]">{team.code}</span>
              <span className="text-[10px] text-[#9C8F7D]">{credits(team.wallet)}</span>
            </div>
            <div className="truncate text-[11px] text-[#9C8F7D]" title={team.name}>{team.name}</div>
            <input
              ref={(el) => {
                if (el) inputs.current.set(team.team_id, el);
                else inputs.current.delete(team.team_id);
              }}
              inputMode="numeric"
              aria-label={`Bid for ${team.code}`}
              placeholder={bid ? String(bid.amount) : `×${increment}`}
              disabled={!can}
              aria-busy={!!saving[team.team_id]}
              value={drafts[team.team_id] ?? ''}
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9]/g, '');
                setDrafts((d) => ({ ...d, [team.team_id]: v }));
                if (errors[team.team_id]) setErrors((x) => ({ ...x, [team.team_id]: '' }));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void submit(team);
                }
              }}
              className="rounded mt-1 h-9 w-full border border-[#51463A] bg-[#0f0e0b] px-2 font-mono text-base text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none disabled:opacity-60"
            />
            <div className="mt-1 min-h-4 text-[11px] leading-tight">
              {saving[team.team_id] ? (
                <span className="text-[#9C8F7D]">Saving…</span>
              ) : err ? (
                <span className="text-[#f08072]">{err}</span>
              ) : bid ? (
                <span className={leading ? 'font-bold text-[#C6A269]' : 'text-[#70b895]'}>
                  Bid {credits(bid.amount)}
                  {leading ? ' · top' : ''}
                </span>
              ) : can ? (
                <span className="text-[#9C8F7D]">Enter ↵</span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
