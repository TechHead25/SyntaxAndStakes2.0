'use client';

import { useState } from 'react';
import type { R3Api } from '@/lib/r3/api';
import type { LotType, R3ConsoleState, R3Lot, R3LotDraft } from '@/lib/r3/types';
import { useAction } from '../console/useAction';
import { Badge, Button, ConfirmButton, EmptyState, Field, Panel, StatusChip, TextInput } from '../ui';

const EMPTY: Omit<R3LotDraft, 'seq'> = {
  title: '', teaser: '', prompt: '', lot_type: 'priority', hint: '', bid_seconds: null, solve_seconds: null,
};

function toDraft(l: R3Lot): R3LotDraft {
  return {
    seq: l.seq, title: l.title, teaser: l.teaser, prompt: l.prompt, lot_type: l.lot_type,
    hint: l.hint, bid_seconds: l.bid_seconds, solve_seconds: l.solve_seconds,
  };
}

const area = 'rounded w-full border border-[#51463A] bg-[#171511] px-3 py-2 text-sm text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none';

/** Admin challenge editor: lots in order, content columns only (M1 contract). */
export function LotsEditor({ api, state, refresh }: { api: R3Api; state: R3ConsoleState; refresh: () => Promise<void> }) {
  const { busy, run } = useAction(refresh);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState<R3LotDraft | null>(null);
  const nextSeq = Math.max(0, ...state.lots.map((l) => l.seq)) + 1;

  const startNew = () => {
    setEditing('new');
    setDraft({ ...EMPTY, seq: nextSeq });
  };
  const startEdit = (l: R3Lot) => {
    setEditing(l.id);
    setDraft(toDraft(l));
  };
  const cancel = () => {
    setEditing(null);
    setDraft(null);
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.title.trim()) return;
    const id = editing === 'new' ? null : (editing as number);
    const ok = await run('save', () => api.upsertLot(id, { ...draft, title: draft.title.trim() }), id === null ? 'Lot added' : 'Lot saved');
    if (ok !== undefined) cancel();
  };

  const set = <K extends keyof R3LotDraft>(k: K, v: R3LotDraft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const secs = (v: string) => (v === '' ? null : Math.max(1, Number(v.replace(/\D/g, '')) || 1));

  const editingLot = typeof editing === 'number' ? state.lots.find((l) => l.id === editing) : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Panel
        title={`Lots · ${state.lots.length}`}
        actions={<Button size="sm" variant="primary" onClick={startNew}>+ Add lot</Button>}
        bodyClassName="p-0"
      >
        {state.lots.length === 0 ? (
          <div className="p-4">
            <EmptyState>No lots yet. The event plan expects 6–8.</EmptyState>
          </div>
        ) : (
          <ul>
            {state.lots.map((l) => (
              <li key={l.id} className="flex items-start gap-3 border-b border-[#51463A] px-4 py-3">
                <span className="w-7 shrink-0 font-mono text-lg font-bold text-[#C6A269]">{l.seq}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#EBD3AF]">{l.title}</span>
                    <StatusChip status={l.status} />
                    <Badge tone={l.lot_type === 'hint' ? 'gold' : 'muted'}>{l.lot_type}</Badge>
                    {!l.prompt.trim() ? <Badge tone="red">No question</Badge> : null}
                    {l.lot_type === 'hint' && !l.hint.trim() ? <Badge tone="red">No hint</Badge> : null}
                  </div>
                  {l.teaser ? <p className="mt-1 line-clamp-2 text-xs italic text-[#9C8F7D]">{l.teaser}</p> : null}
                  <p className="mt-1 text-[11px] text-[#9C8F7D]">
                    Bid {l.bid_seconds ?? state.settings.bid_seconds}s · Solve {l.solve_seconds ?? state.settings.solve_seconds}s
                    {l.bid_seconds === null || l.solve_seconds === null ? ' (defaults)' : ''}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" onClick={() => startEdit(l)}>Edit</Button>
                  {l.status === 'draft' ? (
                    <ConfirmButton size="sm" variant="danger" confirmLabel="Delete?" busy={busy === `del:${l.id}`}
                      onConfirm={() => void run(`del:${l.id}`, () => api.deleteLot(l.id), `Lot ${l.seq} deleted`)}>
                      Delete
                    </ConfirmButton>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={editing === 'new' ? 'New lot' : editing ? `Edit lot ${draft?.seq ?? ''}` : 'Lot details'}>
        {!draft ? (
          <EmptyState>Pick a lot to edit, or add a new one.</EmptyState>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {editingLot && editingLot.status !== 'draft' ? (
              <p className="rounded border border-[#C6A269] p-2 text-xs text-[#C6A269]">
                This lot is {editingLot.status}. Edits show on screens immediately.
              </p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-[6rem_1fr]">
              <Field label="Lot no.">
                <TextInput inputMode="numeric" value={draft.seq} onChange={(e) => set('seq', Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1))} />
              </Field>
              <Field label="Title (shown when solving starts)">
                <TextInput required value={draft.title} onChange={(e) => set('title', e.target.value)} />
              </Field>
            </div>
            <Field label="Riddle / teaser" hint="Shown during bidding when riddle mode is on (Settings). Keep it cryptic.">
              <textarea rows={2} className={area} value={draft.teaser} onChange={(e) => set('teaser', e.target.value)} />
            </Field>
            <Field label="Lot type">
              <div className="grid grid-cols-2 gap-2">
                {(['priority', 'hint'] as LotType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => set('lot_type', t)}
                    className={`rounded border p-2 text-left text-xs ${draft.lot_type === t ? 'border-[#C6A269] bg-[#2b2418] text-[#EBD3AF]' : 'border-[#51463A] text-[#9C8F7D]'}`}
                  >
                    <b className="block font-semibold text-[#EBD3AF]">{t}</b>
                    {t === 'priority' ? 'Winner gets an exclusive answering window.' : 'Winner receives the hint for free.'}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Question (hidden until solving)">
              <textarea rows={5} className={`${area} font-mono`} value={draft.prompt} onChange={(e) => set('prompt', e.target.value)} />
            </Field>
            <Field label="Hint" hint="Free for the winner of a hint lot; any answering team can buy it as a lifeline.">
              <textarea rows={2} className={area} value={draft.hint} onChange={(e) => set('hint', e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Bid seconds" hint={`Blank = default (${state.settings.bid_seconds}s)`}>
                <TextInput inputMode="numeric" value={draft.bid_seconds ?? ''} onChange={(e) => set('bid_seconds', secs(e.target.value))} />
              </Field>
              <Field label="Solve seconds" hint={`Blank = default (${state.settings.solve_seconds}s)`}>
                <TextInput inputMode="numeric" value={draft.solve_seconds ?? ''} onChange={(e) => set('solve_seconds', secs(e.target.value))} />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button onClick={cancel}>Cancel</Button>
              <Button type="submit" variant="primary" busy={busy === 'save'} disabled={!draft.title.trim()}>
                {editing === 'new' ? 'Add lot' : 'Save lot'}
              </Button>
            </div>
          </form>
        )}
      </Panel>
    </div>
  );
}
