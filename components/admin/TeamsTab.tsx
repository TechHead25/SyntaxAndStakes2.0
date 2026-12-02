'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/Toast';
import {
  getMockTeams,
  isDevMockEnabled,
  subscribeMockSync,
} from '@/lib/mock';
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

function parseBulkLines(raw: string, existingTeams: TeamRow[]): ParsedTeamLine[] {
  const lines = raw.split(/\r?\n/);
  const result: ParsedTeamLine[] = [];
  const seenInBatch = new Set<string>();
  const existingNames = new Set(
    existingTeams.map((t) => t.name.trim().toLowerCase()),
  );

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    const pipeIndex = trimmed.indexOf('|');
    const name = (pipeIndex >= 0 ? trimmed.slice(0, pipeIndex) : trimmed).trim();
    const members = (pipeIndex >= 0 ? trimmed.slice(pipeIndex + 1) : '').trim();
    const normalized = name.toLowerCase();

    let error: string | null = null;
    if (!name) {
      error = 'Missing team name before "|"';
    } else if (name.length > 100) {
      error = 'Team name exceeds 100 characters';
    } else if (seenInBatch.has(normalized)) {
      error = 'Duplicate team name in batch';
    } else if (existingNames.has(normalized)) {
      error = 'Team name already exists';
    }

    if (name) {
      seenInBatch.add(normalized);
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

  useEffect(() => {
    if (!isDevMockEnabled()) return;
    return subscribeMockSync(() => {
      void loadTeams();
    });
  }, [loadTeams]);

  const parsedLines = useMemo(
    () => parseBulkLines(bulkText, teams),
    [bulkText, teams],
  );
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

    if (isDevMockEnabled()) {
      const msg =
        'Development mock mode is active: team provisioning requires the live M1 backend API (POST /api/admin/teams). Live requests are disabled in mock mode.';
      setBulkError(msg);
      toast.info(msg);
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
          'Team provisioning endpoint (/api/admin/teams) is not available yet.';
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
              failures.push(
                `Row ${i + 1}: ${String((e as { error: unknown }).error)}`,
              );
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
      <section className="rounded border border-[#51463A] bg-[#24211C] p-5">
        <div className="border-b border-[#51463A]/80 pb-3">
          <h2 className="ss-font-display text-lg uppercase tracking-wider text-[#EBD3AF]">
            Bulk Team Registration
          </h2>
          <p className="mt-1 text-xs text-[#9C8F7D]">
            Register participating squads in batches and generate one-time login passcodes.
          </p>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <label
              htmlFor="bulk-teams-input"
              className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#9C8F7D]"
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
              className="mt-1.5 block w-full rounded border border-[#51463A] bg-[#171511] p-3 font-mono text-xs text-[#EBD3AF] placeholder:text-[#9C8F7D]/60 focus:border-[#C6A269] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="rounded border border-[#51463A] bg-[#171511] p-4 text-xs text-[#9C8F7D] lg:col-span-5">
            <p className="font-bold uppercase tracking-[0.16em] text-[#C6A269]">
              Accepted Input Format
            </p>
            <p className="mt-2 leading-relaxed">
              Enter one team per line using a pipe (<code className="font-mono text-[#EBD3AF]">|</code>)
              separator:
            </p>
            <pre className="mt-2 overflow-x-auto rounded border border-[#51463A] bg-[#24211C] p-2.5 font-mono text-[11px] text-[#EBD3AF]">
{`Team Name | Member 1, Member 2
Solo Team Name`}
            </pre>
            <ul className="mt-3 list-disc space-y-1 pl-4 text-[11px] text-[#9C8F7D]">
              <li>Team name is required (1–100 characters).</li>
              <li>Members list after <code className="font-mono text-[#EBD3AF]">|</code> is optional.</li>
              <li>Blank lines are ignored automatically.</li>
              <li>Access codes are shown once and never stored in browser storage.</li>
            </ul>
          </div>
        </div>

        {parsedLines.length > 0 ? (
          <div className="mt-4 overflow-x-auto rounded border border-[#51463A] bg-[#171511]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#51463A] bg-[#302B24] text-[11px] font-bold uppercase tracking-wider text-[#9C8F7D]">
                <tr>
                  <th className="px-3 py-2">Line</th>
                  <th className="px-3 py-2">Team Name</th>
                  <th className="px-3 py-2">Members</th>
                  <th className="px-3 py-2">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#51463A]/60">
                {parsedLines.map((line) => (
                  <tr
                    key={line.lineNumber}
                    className={line.error ? 'bg-[#C43D32]/15' : ''}
                  >
                    <td className="px-3 py-2 font-mono text-[#9C8F7D]">
                      {line.lineNumber}
                    </td>
                    <td className="px-3 py-2 font-medium text-[#EBD3AF]">
                      {line.name || '—'}
                    </td>
                    <td className="px-3 py-2 text-[#9C8F7D]">
                      {line.members || '—'}
                    </td>
                    <td className="px-3 py-2">
                      {line.error ? (
                        <span className="font-semibold text-[#C43D32]">
                          {line.error}
                        </span>
                      ) : (
                        <span className="font-semibold text-[#43866A]">Ready</span>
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
            className="mt-4 rounded border border-[#C43D32] bg-[#C43D32]/15 px-3.5 py-2.5 text-xs font-medium text-[#EBD3AF]"
          >
            {bulkError}
          </div>
        ) : null}

        {partialErrors.length > 0 ? (
          <div
            role="alert"
            className="mt-3 rounded border border-[#C6A269] bg-[#C6A269]/15 px-3.5 py-2.5 text-xs text-[#EBD3AF]"
          >
            <p className="font-bold text-[#C6A269]">Partial failures reported:</p>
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
            className="rounded border border-[#C6A269] bg-[#C6A269] px-5 py-2 text-xs font-bold uppercase tracking-[0.14em] text-[#171511] transition-colors hover:bg-[#D6B57E] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submittingBulk
              ? 'Creating Teams…'
              : `Create ${validTeams.length} Team(s)`}
          </button>
        </div>

        {/* One-time generated credentials display */}
        {generatedCredentials.length > 0 ? (
          <div className="mt-5 rounded border border-[#43866A] bg-[#43866A]/15 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#EBD3AF]">
                  Generated Access Codes (Shown Once)
                </p>
                <p className="text-xs text-[#9C8F7D]">
                  Download the CSV for badge printing before leaving or clearing.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="rounded border border-[#C6A269] bg-[#C6A269] px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-[#171511] hover:bg-[#D6B57E]"
                >
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={() => setGeneratedCredentials([])}
                  className="rounded border border-[#51463A] bg-[#171511] px-3.5 py-1.5 text-xs font-semibold text-[#EBD3AF] hover:border-[#9C8F7D]"
                >
                  Clear View
                </button>
              </div>
            </div>

            <div className="mt-3 overflow-x-auto rounded border border-[#43866A]/60 bg-[#171511]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#51463A] bg-[#302B24] text-[11px] uppercase tracking-wider text-[#C6A269]">
                  <tr>
                    <th className="px-3 py-2">Team Code</th>
                    <th className="px-3 py-2">Team Name</th>
                    <th className="px-3 py-2">Access Code</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#51463A]/60">
                  {generatedCredentials.map((cred) => (
                    <tr key={cred.code}>
                      <td className="px-3 py-2 font-mono font-bold text-[#C6A269]">
                        {cred.code}
                      </td>
                      <td className="px-3 py-2 text-[#EBD3AF]">
                        {cred.name ?? '—'}
                      </td>
                      <td className="px-3 py-2 font-mono font-bold text-[#EBD3AF]">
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
      <section className="rounded border border-[#51463A] bg-[#24211C] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#51463A]/80 pb-3">
          <div>
            <h2 className="ss-font-display text-lg uppercase tracking-wider text-[#EBD3AF]">
              Registered Teams ({filteredTeams.length} / {teams.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={() => void loadTeams()}
            disabled={loadingTeams}
            className="rounded border border-[#51463A] bg-[#171511] px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#EBD3AF] hover:border-[#C6A269] disabled:opacity-50"
          >
            {loadingTeams ? 'Refreshing…' : 'Refresh Teams'}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <label
              htmlFor="team-search"
              className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#9C8F7D]"
            >
              Search
            </label>
            <input
              id="team-search"
              type="search"
              placeholder="Filter by code, team name, or members…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="mt-1 block w-full rounded border border-[#51463A] bg-[#171511] px-3 py-2 text-sm text-[#EBD3AF] placeholder:text-[#9C8F7D]/60 focus:border-[#C6A269] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="checkin-filter"
              className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#9C8F7D]"
            >
              Check-in
            </label>
            <select
              id="checkin-filter"
              value={checkInFilter}
              onChange={(e) =>
                setCheckInFilter(e.target.value as 'all' | 'yes' | 'no')
              }
              className="mt-1 rounded border border-[#51463A] bg-[#171511] px-3 py-2 text-sm text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none"
            >
              <option value="all">All</option>
              <option value="yes">Checked in</option>
              <option value="no">Not checked in</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="round-filter"
              className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#9C8F7D]"
            >
              Round Reached
            </label>
            <select
              id="round-filter"
              value={roundFilter}
              onChange={(e) =>
                setRoundFilter(e.target.value as 'all' | '1' | '2' | '3')
              }
              className="mt-1 rounded border border-[#51463A] bg-[#171511] px-3 py-2 text-sm text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none"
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
            className="mt-4 rounded border border-[#C43D32] bg-[#C43D32]/15 px-3.5 py-2.5 text-xs text-[#EBD3AF]"
          >
            {teamsError}
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto rounded border border-[#51463A] bg-[#171511]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#51463A] bg-[#302B24] text-[11px] font-bold uppercase tracking-wider text-[#9C8F7D]">
              <tr>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Team Name</th>
                <th className="px-3 py-2.5">Members</th>
                <th className="px-3 py-2.5">Checked In</th>
                <th className="px-3 py-2.5">Round Reached</th>
                <th className="px-3 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#51463A]/60">
              {filteredTeams.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-8 text-center text-[#9C8F7D]"
                  >
                    {loadingTeams ? 'Loading teams…' : 'No matching teams found.'}
                  </td>
                </tr>
              ) : (
                filteredTeams.map((team) => (
                  <tr key={team.id} className="hover:bg-[#24211C]/70">
                    <td className="px-3 py-2.5 font-mono text-sm font-bold text-[#C6A269]">
                      {team.code}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-[#EBD3AF]">
                      {team.name}
                    </td>
                    <td className="px-3 py-2.5 text-[#9C8F7D]">
                      {team.members || '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          team.checked_in
                            ? 'border-[#43866A] bg-[#43866A]/20 text-[#EBD3AF]'
                            : 'border-[#51463A] bg-[#24211C] text-[#9C8F7D]'
                        }`}
                      >
                        {team.checked_in ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono font-bold text-[#EBD3AF]">
                      R{team.round_reached}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCheckInToggle(team)}
                          disabled={busyTeamId !== null}
                          className="rounded border border-[#51463A] bg-[#24211C] px-2.5 py-1 text-xs font-semibold text-[#EBD3AF] transition-colors hover:border-[#C6A269] disabled:cursor-not-allowed disabled:opacity-50"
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
                          title="Reset access code requires a confirmed backend endpoint."
                          className="cursor-not-allowed rounded border border-[#51463A]/50 bg-[#171511] px-2.5 py-1 text-xs font-medium text-[#9C8F7D]/50"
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

        <p className="mt-3 text-[11px] text-[#9C8F7D]">
          Note: Direct passcode reset is disabled in this console until a dedicated reset endpoint is enabled.
        </p>
      </section>
    </div>
  );
}
