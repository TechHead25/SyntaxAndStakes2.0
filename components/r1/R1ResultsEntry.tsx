'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/Toast';
import {
  listR1Results,
  recordR1Result,
  type R1ResultAdminRow,
} from '@/lib/r1/results.service';

function toLocalInput(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

function validTimestamp(value: string): boolean {
  const parsed = Date.parse(value);
  return Boolean(value) && !Number.isNaN(parsed) && parsed <= Date.now();
}

export function R1ResultsEntry() {
  const toast = useToast();
  const [rows, setRows] = useState<R1ResultAdminRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [score, setScore] = useState('');
  const [submittedAt, setSubmittedAt] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const next = await listR1Results();
      setRows(next);
      if (selectedId === null && next[0]) select(next[0], false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load results.');
    } finally {
      setLoading(false);
    }
  }, [selectedId, toast]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  function select(row: R1ResultAdminRow, focus = true) {
    setSelectedId(row.team_id);
    setScore(row.score === null ? '' : String(row.score));
    setSubmittedAt(toLocalInput(row.submitted_at));
    if (focus) document.getElementById('r1-result-score')?.focus();
  }

  const selected = rows.find((row) => row.team_id === selectedId) ?? null;
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query
      ? rows.filter((row) => `${row.code} ${row.name}`.toLowerCase().includes(query))
      : rows;
  }, [rows, search]);
  const entered = rows.filter((row) => row.entered || row.score !== null).length;

  async function save() {
    if (!selected) return;
    const numericScore = Number(score);
    if (!/^\d+$/.test(score) || !Number.isInteger(numericScore) || numericScore < 0 || numericScore > 7) {
      toast.error('Score must be an integer from 0 to 7.');
      return;
    }
    if (!validTimestamp(submittedAt)) {
      toast.error('Submission time is required and cannot be in the future.');
      return;
    }
    if (selected.score !== null && !window.confirm(`Overwrite the existing result for ${selected.code}?`)) {
      return;
    }
    setSaving(true);
    try {
      const saved = await recordR1Result(
        selected.team_id,
        numericScore,
        new Date(submittedAt).toISOString(),
      );
      setRows((current) =>
        current.map((row) => (row.team_id === saved.team_id ? saved : row)),
      );
      toast.success(`Result saved for ${selected.code}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save result.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="r1-admin-theme mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Round 1</p>
          <h1 className="mt-1 text-2xl font-bold text-neutral-950">Manual Result Entry</h1>
          <p className="mt-1 text-sm text-neutral-600">Enter the final score checked from the paper sheet.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex h-9 w-9 items-center justify-center rounded border border-neutral-300 bg-white p-0 text-sm font-medium leading-none text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Refresh results"
            title="Refresh results"
          >
            {loading ? '…' : '↻'}
          </button>
          <Link
            href="/admin/r1"
            className="rounded border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            Back to Round 1 Admin
          </Link>
          <div className="rounded border border-neutral-200 bg-white px-4 py-3 text-sm font-semibold">
            Results entered: {entered}/{rows.length}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="overflow-hidden rounded border border-neutral-200 bg-white">
          <div className="border-b border-neutral-200 p-4">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search team code or name"
              className="w-full rounded border border-neutral-300 px-3 py-2 text-sm"
              aria-label="Search teams"
            />
          </div>
          {loading ? <p className="p-4 text-sm text-neutral-500">Loading teams…</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
                  <tr>
                    <th className="px-4 py-3">Team</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Submission</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filtered.map((row) => (
                    <tr
                      key={row.team_id}
                      className={
                        row.team_id === selectedId
                          ? 'bg-[#24211C]'
                          : ''
                      }
                    >
                      <td className="px-4 py-3">
                        <button type="button" className="text-left" onClick={() => select(row)}>
                          <span className="font-semibold text-neutral-950">{row.code}</span>
                          <span className="block text-neutral-600">{row.name}</span>
                        </button>
                      </td>
                      <td className="px-4 py-3">{row.score === null ? '—' : `${row.score}/7`}</td>
                      <td className="px-4 py-3 text-xs text-neutral-600">{row.submitted_at ? new Date(row.submitted_at).toLocaleString() : '—'}</td>
                      <td className="px-4 py-3">
                        <span className={row.score === null ? 'text-amber-700' : 'text-emerald-700'}>
                          {row.score === null ? 'Not entered' : 'Entered'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => select(row)}
                          className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
                          aria-label={`${row.score === null ? 'Add' : 'Edit'} result for ${row.code}`}
                        >
                          {row.score === null ? 'Add result' : 'Edit'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="h-fit rounded border border-neutral-200 bg-white p-5">
          <h2 className="font-semibold text-neutral-950">{selected ? `${selected.code} — ${selected.name}` : 'Select a team'}</h2>
          {selected && (
            <form className="mt-5 space-y-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
              <label className="block text-sm font-medium text-neutral-700">
                Final validated score (0–7)
                <input id="r1-result-score" type="number" min="0" max="7" step="1" value={score} onChange={(event) => setScore(event.target.value)} className="mt-1 w-full rounded border border-neutral-300 px-3 py-2" />
              </label>
              <label className="block text-sm font-medium text-neutral-700">
                Sheet submission time
                <input type="datetime-local" value={submittedAt} max={toLocalInput(new Date().toISOString())} onChange={(event) => setSubmittedAt(event.target.value)} className="mt-1 w-full rounded border border-neutral-300 px-3 py-2" />
              </label>
              {selected.updated_at && <p className="text-xs text-neutral-500">Last updated: {new Date(selected.updated_at).toLocaleString()}{selected.entered_by_name ? ` by ${selected.entered_by_name}` : ''}</p>}
              <button type="submit" disabled={saving} className="w-full rounded bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50">{saving ? 'Saving…' : selected.score === null ? 'Save result' : 'Update result'}</button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
