'use client';

import { useState } from 'react';
import type { R3Api } from '@/lib/r3/api';
import type { AnswerMode, R3ConsoleState, R3SettingsColumns } from '@/lib/r3/types';
import { useAction } from '../console/useAction';
import { Button, ConfirmButton, Field, Panel, TextInput, Toggle } from '../ui';

function fromState(s: R3ConsoleState['settings']): R3SettingsColumns {
  return {
    r3_credits: s.credits, r3_increment: s.increment, r3_riddle_mode: s.riddle_mode,
    r3_answer_mode: s.answer_mode, r3_lifelines_on: s.lifelines_on, r3_hint_cost: s.hint_cost,
    r3_time_cost: s.time_cost, r3_time_seconds: s.time_seconds, r3_bid_seconds: s.bid_seconds,
    r3_rebid_seconds: s.rebid_seconds, r3_priority_seconds: s.priority_seconds, r3_solve_seconds: s.solve_seconds,
  };
}

const NUMBER_FIELDS: Array<{ key: keyof R3SettingsColumns; label: string; hint?: string; min: number }> = [
  { key: 'r3_credits', label: 'Starting credits', hint: 'Every wallet starts here.', min: 0 },
  { key: 'r3_increment', label: 'Bid increment', hint: 'Bids must be a multiple of this.', min: 1 },
  { key: 'r3_bid_seconds', label: 'Bid timer (s)', hint: 'Default when a lot has none.', min: 1 },
  { key: 'r3_rebid_seconds', label: 'Re-bid timer (s)', hint: 'Used when the top bids tie.', min: 1 },
  { key: 'r3_solve_seconds', label: 'Solve time (s)', hint: 'Default when a lot has none.', min: 1 },
  { key: 'r3_priority_seconds', label: 'Priority window (s)', hint: 'Only in “priority then all” mode.', min: 0 },
];

const LIFELINE_FIELDS: Array<{ key: keyof R3SettingsColumns; label: string; min: number }> = [
  { key: 'r3_hint_cost', label: 'Hint lifeline cost', min: 0 },
  { key: 'r3_time_cost', label: 'Extra-time lifeline cost', min: 0 },
  { key: 'r3_time_seconds', label: 'Extra time granted (s)', min: 1 },
];

/** Round 3 rules, saved to event_state. Also the Round 3 freeze switch. */
export function SettingsPanel({ api, state, refresh }: { api: R3Api; state: R3ConsoleState; refresh: () => Promise<void> }) {
  const { busy, run } = useAction(refresh);
  const saved = fromState(state.settings);
  const [form, setForm] = useState<R3SettingsColumns>(saved);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const started = state.lots.some((l) => l.status !== 'draft');

  const set = <K extends keyof R3SettingsColumns>(k: K, v: R3SettingsColumns[K]) => setForm((f) => ({ ...f, [k]: v }));
  const numberInput = (f: { key: keyof R3SettingsColumns; label: string; hint?: string; min: number }) => (
    <Field key={f.key} label={f.label} hint={f.hint}>
      <TextInput
        inputMode="numeric"
        value={String(form[f.key])}
        onChange={(e) => {
          const n = Number(e.target.value.replace(/\D/g, ''));
          set(f.key, Math.max(f.min, Number.isFinite(n) ? n : f.min) as never);
        }}
      />
    </Field>
  );

  const invalid = form.r3_increment < 1 || form.r3_credits % form.r3_increment !== 0;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Auction rules">
        <div className="grid gap-3 sm:grid-cols-2">{NUMBER_FIELDS.map(numberInput)}</div>
        {invalid ? <p className="mt-2 text-xs text-[#e0786e]">Starting credits should be a multiple of the increment.</p> : null}
        {started && form.r3_credits !== saved.r3_credits ? (
          <p className="mt-2 text-xs text-[#C6A269]">Lots have already run: changing starting credits changes every wallet right away.</p>
        ) : null}
      </Panel>

      <Panel title="Modes">
        <div className="space-y-2">
          <Toggle
            checked={form.r3_riddle_mode}
            onChange={(v) => set('r3_riddle_mode', v)}
            label="Riddle mode"
            description="On: teams see only the lot's riddle while bidding. Off: they see the lot title instead."
          />
          <Toggle
            checked={form.r3_lifelines_on}
            onChange={(v) => set('r3_lifelines_on', v)}
            label="Lifelines"
            description="Answering teams may buy a hint or extra time with credits."
          />
          <Field label="Who answers a lot">
            <div className="grid grid-cols-2 gap-2">
              {([
                ['winner_only', 'Winner only', 'Only the team that won the bid answers.'],
                ['priority_then_all', 'Priority, then all', 'Winner answers first; after the priority window any team may.'],
              ] as Array<[AnswerMode, string, string]>).map(([v, label, desc]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => set('r3_answer_mode', v)}
                  className={`border p-2 text-left text-xs ${form.r3_answer_mode === v ? 'border-[#C6A269] bg-[#2b2418] text-[#EBD3AF]' : 'border-[#51463A] text-[#9C8F7D]'}`}
                >
                  <b className="block uppercase tracking-wider">{label}</b>
                  {desc}
                </button>
              ))}
            </div>
          </Field>
        </div>
      </Panel>

      <Panel title="Lifeline prices">
        <div className="grid gap-3 sm:grid-cols-3">{LIFELINE_FIELDS.map(numberInput)}</div>
        <p className="mt-2 text-[11px] text-[#9C8F7D]">
          Each lifeline can be used once per lot per team, only while that team may answer. Costs come out of the wallet and are refunded if the lot is reset.
        </p>
      </Panel>

      <Panel title="Save & freeze">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="lg" disabled={!dirty || invalid} busy={busy === 'save'} onClick={() => void run('save', () => api.saveSettings(form), 'Round 3 settings saved')}>
            Save settings
          </Button>
          <Button variant="ghost" disabled={!dirty} onClick={() => setForm(saved)}>
            Discard changes
          </Button>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#51463A] pt-4">
          <p className="text-xs text-[#9C8F7D]">
            {state.event.frozen ? (
              <b className="text-[#e0786e]">Round 3 is frozen: bids, answers and verdicts are locked.</b>
            ) : (
              'Freeze Round 3 once the appeal window closes. Nobody can change scores while frozen.'
            )}
          </p>
          {state.event.frozen ? (
            <Button busy={busy === 'freeze'} onClick={() => void run('freeze', () => api.setFrozen(false), 'Round 3 unfrozen')}>
              Unfreeze
            </Button>
          ) : (
            <ConfirmButton busy={busy === 'freeze'} onConfirm={() => void run('freeze', () => api.setFrozen(true), 'Round 3 frozen')}>
              Freeze Round 3
            </ConfirmButton>
          )}
        </div>
      </Panel>
    </div>
  );
}
