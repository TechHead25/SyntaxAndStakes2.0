'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/Toast';
import { getMockTeams, isDevMockEnabled } from '@/lib/mock';
import { callRpc } from '@/lib/rpc';
import { createClient } from '@/lib/supabase/client';
import type { TeamRow } from '@/lib/types';

interface ParsedTeamLine {
  lineNumber: number;
  name: string;
  members: string;
  error: string | null;
}

interface GeneratedCredential {
  code: string;
  access_code: string;
  name?: string;
}

function parseBulkLines(raw: string): ParsedTeamLine[] {
  const lines = raw.split(/\r?\n/);
  const result: ParsedTeamLine[] = [];

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    const pipeIndex = trimmed.indexOf('|');
    const name = (pipeIndex >= 0 ? trimmed.slice(0, pipeIndex) : trimmed).trim();
    const members = (pipeIndex >= 0 ? trimmed.slice(pipeIndex + 1) : '').trim();

    let error: string | null = null;
    if (!name) {
      error = 'Missing team name before "|"';
    } else if (name.length > 100) {
      error = 'Team name exceeds 100 characters';
    }

    result.push({
      lineNumber: idx + 1,
      name,
      members,
      error,
    });
  });

  return result;
}

function csvEscape(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function TeamsTab() {
  const toast = useToast();

  // Teams list state
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [teamsError, setTeamsError] = useState<string | null>(null);
  const [busyTeamId, setBusyTeamId] = useState<number | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [checkInFilter, setCheckInFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [roundFilter, setRoundFilter] = useState<'all' | '1' | '2' | '3'>('all');

  // Bulk registration state
  const [bulkText, setBulkText] = useState('');
  const [submittingBulk, setSubmittingBulk] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<string[]>([]);
  const [generatedCredentials, setGeneratedCredentials] = useState<
    GeneratedCredential[]
  >([]);

  const loadTeams = useCallback(async () => {
    setLoadingTeams(true);
    setTeamsError(null);
    try {
      if (isDevMockEnabled()) {
        setTeams(getMockTeams());
        return;
      }

      const supabase = createClient();
      const { data, error } = await supabase
        .from('teams')
        .select('id, code, name, members, checked_in, round_reached, created_at')
        .order('code', { ascending: true });

      if (error) {
        throw new Error(error.message);
      }

      setTeams((data ?? []) as TeamRow[]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load teams';
      setTeamsError(msg);
    } finally {
      setLoadingTeams(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadTeams();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadTeams]);

  const parsedLines = useMemo(() => parseBulkLines(bulkText), [bulkText]);
  const validTeams = useMemo(
    () => parsedLines.filter((l) => !l.error),
    [parsedLines],
  );
  const hasLineErrors = useMemo(
    () => parsedLines.some((l) => Boolean(l.error)),
    [parsedLines],
  );

  const handleBulkSubmit = async () => {
    setBulkError(null);
    setPartialErrors([]);

    if (parsedLines.length === 0) {
      setBulkError('Enter at least one team line before submitting.');
      return;
    }
    if (hasLineErrors) {
      setBulkError('Fix the highlighted invalid lines before submitting.');
      return;
    }

    setSubmittingBulk(true);
    try {
      const payload = validTeams.map(({ name, members }) => ({ name, members }));
      const response = await fetch('/api/admin/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (response.status === 404 || response.status === 405) {
        const msg =
          'POST /api/admin/teams is not available yet (pending M1 admin API route).';
        setBulkError(msg);
        toast.error(msg);
        return;
      }

      const body = (await response.json().catch(() => null)) as unknown;

      if (!response.ok) {
        const apiErr =
          body &&
          typeof body === 'object' &&
          'error' in body &&
          typeof (body as { error?: unknown }).error === 'string'
            ? (body as { error: string }).error
            : `Team creation failed (HTTP ${response.status}).`;
        setBulkError(apiErr);
        toast.error(apiErr);
        return;
      }

      const created: GeneratedCredential[] = [];
      const failures: string[] = [];

      const ingestItem = (item: unknown, idx: number) => {
        if (!item || typeof item !== 'object') return;
        const rec = item as Record<string, unknown>;
        if (typeof rec.error === 'string' && rec.error) {
          failures.push(`Row ${idx + 1}: ${rec.error}`);
          return;
        }
        if (typeof rec.code === 'string' && typeof rec.access_code === 'string') {
          created.push({
            code: rec.code,
            access_code: rec.access_code,
            name:
              typeof rec.name === 'string'
                ? rec.name
                : validTeams[idx]?.name,
          });
        }
      };

      if (Array.isArray(body)) {
        body.forEach(ingestItem);
      } else if (body && typeof body === 'object') {
        const obj = body as Record<string, unknown>;
        if (Array.isArray(obj.teams)) obj.teams.forEach(ingestItem);
        if (Array.isArray(obj.created)) obj.created.forEach(ingestItem);
        if (Array.isArray(obj.errors)) {
          obj.errors.forEach((e, i) => {
            if (typeof e === 'string') failures.push(e);
            else if (e && typeof e === 'object' && 'error' in e) {
              failures.push(`Row ${i + 1}: ${String((e as { error: unknown }).error)}`);
            }
          });
        }
      }

      setGeneratedCredentials(created);
      setPartialErrors(failures);
      if (created.length > 0) {
        setBulkText('');
        await loadTeams();
        toast.success(`Created ${created.length} team account(s).`);
      }
      if (failures.length > 0) {
        toast.error(`${failures.length} team(s) failed to create.`);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to reach /api/admin/teams';
      setBulkError(msg);
      toast.error(msg);
    } finally {
      setSubmittingBulk(false);
    }
  };

  const handleDownloadCsv = () => {
    if (generatedCredentials.length === 0) return;
    const header = ['code', 'name', 'access_code'];
    const rows = generatedCredentials.map((c) => [
      csvEscape(c.code),
      csvEscape(c.name ?? ''),
      csvEscape(c.access_code),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'syntax-stakes-team-credentials.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleCheckInToggle = async (team: TeamRow) => {
    if (busyTeamId !== null) return;
    setBusyTeamId(team.id);
    try {
      await callRpc('set_checked_in', {
        p_team: team.id,
        p_value: !team.checked_in,
      });
      await loadTeams();
      toast.success(
        `${team.code} marked ${!team.checked_in ? 'checked in' : 'not checked in'}.`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update check-in status',
      );
    } finally {
      setBusyTeamId(null);
    }
  };

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teams.filter((t) => {
      if (checkInFilter === 'yes' && !t.checked_in) return false;
      if (checkInFilter === 'no' && t.checked_in) return false;
      if (roundFilter !== 'all' && String(t.round_reached) !== roundFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.code.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.members.toLowerCase().includes(q)
      );
    });
  }, [teams, search, checkInFilter, roundFilter]);

  return (
    <div className="space-y-6">
      {/* Bulk Team Registration */}
      <section className="border border-neutral-300 bg-white p-5">
        <div className="border-b border-neutral-200 pb-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">
            Bulk Team Registration
          </h2>
          <p className="mt-1 text-xs text-neutral-600">
            Creates team records and login credentials via{' '}
            <code className="font-mono">POST /api/admin/teams</code>.
          </p>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <label
              htmlFor="bulk-teams-input"
              className="block text-xs font-semibold uppercase tracking-wider text-neutral-700"
            >
              Teams Input
            </label>
            <textarea
              id="bulk-teams-input"
              rows={7}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              disabled={submittingBulk}
              placeholder={'Null Pointers | Rohan, Meera\nStack Overflow | Aarav, Diya'}
              className="mt-1.5 block w-full rounded border border-neutral-300 bg-white p-3 font-mono text-xs text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none disabled:bg-neutral-100"
            />
          </div>

          <div className="border border-neutral-200 bg-neutral-50 p-4 text-xs text-neutral-700 lg:col-span-5">
            <p className="font-bold uppercase tracking-wider text-neutral-900">
              Accepted Input Format
            </p>
            <p className="mt-1.5 leading-relaxed">
              Enter one team per line using a pipe (<code className="font-mono">|</code>)
              separator:
            </p>
            <pre className="mt-2 overflow-x-auto rounded border border-neutral-200 bg-white p-2.5 font-mono text-[11px] text-neutral-900">
{`Team Name | Member 1, Member 2
Solo Team Name`}
            </pre>
            <ul className="mt-2.5 list-disc space-y-1 pl-4 text-[11px] text-neutral-600">
              <li>Team name is required (1–100 characters).</li>
              <li>Members list after <code className="font-mono">|</code> is optional.</li>
              <li>Blank lines are ignored.</li>
              <li>Access codes are shown once and never stored in browser storage.</li>
            </ul>
          </div>
        </div>

        {parsedLines.length > 0 ? (
          <div className="mt-4 overflow-x-auto border border-neutral-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-600">
                <tr>
                  <th className="px-3 py-2">Line</th>
                  <th className="px-3 py-2">Team Name</th>
                  <th className="px-3 py-2">Members</th>
                  <th className="px-3 py-2">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {parsedLines.map((line) => (
                  <tr
                    key={line.lineNumber}
                    className={line.error ? 'bg-red-50' : 'bg-white'}
                  >
                    <td className="px-3 py-1.5 font-mono text-neutral-500">
                      {line.lineNumber}
                    </td>
                    <td className="px-3 py-1.5 font-medium text-neutral-950">
                      {line.name || '—'}
                    </td>
                    <td className="px-3 py-1.5 text-neutral-700">
                      {line.members || '—'}
                    </td>
                    <td className="px-3 py-1.5">
                      {line.error ? (
                        <span className="font-semibold text-red-800">
                          {line.error}
                        </span>
                      ) : (
                        <span className="font-medium text-emerald-800">Ready</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {bulkError ? (
          <div
            role="alert"
            className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
          >
            {bulkError}
          </div>
        ) : null}

        {partialErrors.length > 0 ? (
          <div
            role="alert"
            className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
          >
            <p className="font-semibold">Partial failures reported:</p>
            <ul className="mt-1 list-disc pl-4">
              {partialErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleBulkSubmit}
            disabled={submittingBulk || validTeams.length === 0 || hasLineErrors}
            className="rounded border border-neutral-950 bg-neutral-950 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submittingBulk
              ? 'Creating Teams…'
              : `Create ${validTeams.length} Team(s)`}
          </button>
        </div>

        {/* One-time generated credentials display */}
        {generatedCredentials.length > 0 ? (
          <div className="mt-5 border border-emerald-700 bg-emerald-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                  Generated Access Codes (Shown Once)
                </p>
                <p className="text-xs text-emerald-900">
                  Download the CSV for badge printing before leaving or clearing.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="rounded border border-emerald-900 bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                >
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={() => setGeneratedCredentials([])}
                  className="rounded border border-emerald-800 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-100"
                >
                  Clear View
                </button>
              </div>
            </div>

            <div className="mt-3 overflow-x-auto border border-emerald-300 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-emerald-200 bg-emerald-50 text-[11px] uppercase tracking-wider text-emerald-950">
                  <tr>
                    <th className="px-3 py-2">Team Code</th>
                    <th className="px-3 py-2">Team Name</th>
                    <th className="px-3 py-2">Access Code</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-100">
                  {generatedCredentials.map((cred) => (
                    <tr key={cred.code}>
                      <td className="px-3 py-1.5 font-mono font-bold">
                        {cred.code}
                      </td>
                      <td className="px-3 py-1.5">{cred.name ?? '—'}</td>
                      <td className="px-3 py-1.5 font-mono font-semibold">
                        {cred.access_code}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>

      {/* Team Management Table */}
      <section className="border border-neutral-300 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">
              Team Management ({filteredTeams.length} / {teams.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={() => void loadTeams()}
            disabled={loadingTeams}
            className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-50"
          >
            {loadingTeams ? 'Refreshing…' : 'Refresh Teams'}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <label
              htmlFor="team-search"
              className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-600"
            >
              Search
            </label>
            <input
              id="team-search"
              type="search"
              placeholder="Filter by code, team name, or members…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="mt-1 block w-full rounded border border-neutral-300 px-3 py-1.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="checkin-filter"
              className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-600"
            >
              Check-in
            </label>
            <select
              id="checkin-filter"
              value={checkInFilter}
              onChange={(e) =>
                setCheckInFilter(e.target.value as 'all' | 'yes' | 'no')
              }
              className="mt-1 rounded border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            >
              <option value="all">All</option>
              <option value="yes">Checked in</option>
              <option value="no">Not checked in</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="round-filter"
              className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-600"
            >
              Round Reached
            </label>
            <select
              id="round-filter"
              value={roundFilter}
              onChange={(e) =>
                setRoundFilter(e.target.value as 'all' | '1' | '2' | '3')
              }
              className="mt-1 rounded border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            >
              <option value="all">All Rounds</option>
              <option value="1">Round 1</option>
              <option value="2">Round 2</option>
              <option value="3">Round 3</option>
            </select>
          </div>
        </div>

        {teamsError ? (
          <div
            role="alert"
            className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900"
          >
            {teamsError}
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto border border-neutral-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-600">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Team Name</th>
                <th className="px-3 py-2">Members</th>
                <th className="px-3 py-2">Checked In</th>
                <th className="px-3 py-2">Round Reached</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {filteredTeams.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-neutral-500">
                    {loadingTeams ? 'Loading teams…' : 'No matching teams found.'}
                  </td>
                </tr>
              ) : (
                filteredTeams.map((team) => (
                  <tr key={team.id} className="bg-white">
                    <td className="px-3 py-2 font-mono font-bold text-neutral-950">
                      {team.code}
                    </td>
                    <td className="px-3 py-2 font-medium text-neutral-900">
                      {team.name}
                    </td>
                    <td className="px-3 py-2 text-neutral-600">
                      {team.members || '—'}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                          team.checked_in
                            ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                            : 'border-neutral-300 bg-neutral-100 text-neutral-600'
                        }`}
                      >
                        {team.checked_in ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold">
                      R{team.round_reached}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCheckInToggle(team)}
                          disabled={busyTeamId !== null}
                          className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {busyTeamId === team.id
                            ? 'Updating…'
                            : team.checked_in
                              ? 'Undo Check-in'
                              : 'Check In'}
                        </button>
                        <button
                          type="button"
                          disabled
                          title="Reset access code requires a confirmed M1 backend endpoint (unavailable)."
                          className="cursor-not-allowed rounded border border-neutral-200 bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-400"
                        >
                          Reset Code
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-2.5 text-[11px] text-neutral-500">
          Note: Access code reset is disabled because no reset endpoint is
          defined in M1&apos;s backend contract.
        </p>
      </section>
    </div>
  );
}
