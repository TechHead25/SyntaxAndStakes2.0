'use client';

import { usePoll } from '@/lib/usePoll';
import type { TeamState } from '@/lib/types';

export function TeamRound1Result() {
  const { data, error } = usePoll<TeamState>('team_state', undefined, 5000);
  if (!data && !error) return <main className="p-6 text-sm text-neutral-500">Loading your Round 1 result…</main>;
  if (error) return <main className="p-6 text-sm text-red-700">{error}</main>;
  if (!data) return null;
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Round 1 Result</p>
        <h1 className="mt-1 text-3xl font-bold text-neutral-950">{data.team.code} — {data.team.name}</h1>
      </header>
      <section className="rounded border border-neutral-200 bg-white p-6">
        <p className="text-sm text-neutral-500">Final validated score</p>
        {data.r1.result.entered ? (
          <>
            <p className="mt-1 text-4xl font-bold text-neutral-950">{data.r1.result.score}/7</p>
            <p className="mt-2 text-sm text-neutral-600">Sheet submitted: {data.r1.result.submitted_at ? new Date(data.r1.result.submitted_at).toLocaleString() : '—'}</p>
            <p className="mt-1 text-sm text-neutral-600">Current rank: {data.r1.result.rank ?? '—'}</p>
          </>
        ) : <p className="mt-2 font-semibold text-amber-700">Result not entered yet.</p>}
      </section>
      {data.r1.leaderboard && (
        <section className="overflow-hidden rounded border border-neutral-200 bg-white">
          <div className="border-b border-neutral-200 p-4"><h2 className="font-semibold">Round 1 leaderboard</h2></div>
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 text-xs uppercase text-neutral-500"><tr><th className="px-4 py-3">Rank</th><th className="px-4 py-3">Team</th><th className="px-4 py-3">Score</th><th className="px-4 py-3">Submitted</th></tr></thead>
            <tbody className="divide-y divide-neutral-100">
              {data.r1.leaderboard.map((row) => <tr key={row.code}><td className="px-4 py-3">{row.rank}</td><td className="px-4 py-3">{row.code} — {row.name}</td><td className="px-4 py-3">{row.score}/7</td><td className="px-4 py-3">{new Date(row.submitted_at).toLocaleString()}</td></tr>)}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
