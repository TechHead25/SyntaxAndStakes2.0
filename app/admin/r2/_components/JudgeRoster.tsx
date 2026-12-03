"use client";

import type { ReactNode } from "react";
import { Badge } from "@/app/_r2/ui/Badge";
import { Empty, Panel } from "@/app/_r2/ui/States";
import { cx } from "@/app/_r2/ui/cx";
import { table, td, th, thead } from "@/app/_r2/ui/table";
import { fmtTime } from "@/app/_r2/time";
import type { AdminData } from "./useAdminData";

export interface JudgeLoad {
  id: string;
  name: string;
  assigned: number;
  done: number;
  pending: number;
  waiting: number; // assigned teams with no submission yet
  lastSaved: string | null;
}

/** Per-judge workload and progress. "Done" counts only assigned teams. */
export function judgeLoads(d: AdminData): JudgeLoad[] {
  const submitted = new Set(d.entries.filter((e) => e.submitted_at).map((e) => e.team_id));
  return d.judges.map((j) => {
    const mine = d.assignments.filter((a) => a.judge_id === j.id).map((a) => a.team_id);
    const sheets = d.scores.filter((s) => s.judge_id === j.id);
    const scored = new Set(sheets.map((s) => s.team_id));
    const done = mine.filter((t) => scored.has(t)).length;
    const waiting = mine.filter((t) => !scored.has(t) && !submitted.has(t)).length;
    const last = sheets.map((s) => s.updated_at).sort().at(-1) ?? null;
    return { id: j.id, name: j.display_name || "Judge", assigned: mine.length, done, pending: mine.length - done - waiting, waiting, lastSaved: last };
  });
}

export function JudgeRoster({ data: d }: { data: AdminData }) {
  const loads = judgeLoads(d);
  const counts = loads.map((l) => l.assigned);
  const spread = counts.length ? Math.max(...counts) - Math.min(...counts) : 0;
  const assignedTo = new Map(d.assignments.map((a) => [a.team_id, a.judge_id]));
  const unassigned = d.teams.filter((t) => !assignedTo.has(t.id));
  const stray = d.scores.filter((s) => assignedTo.get(s.team_id) !== s.judge_id);
  const multi = [...new Set(d.scores.map((s) => s.team_id))].filter((t) => d.scores.filter((s) => s.team_id === t).length > 1);
  const code = (id: number) => d.allTeams.find((t) => t.id === id)?.code ?? `#${id}`;
  const name = (id: string) => d.staff.find((p) => p.id === id)?.display_name ?? "Unknown judge";
  const totalAssigned = d.assignments.length;
  const totalDone = loads.reduce((n, l) => n + l.done, 0);

  return (
    <div className="space-y-5">
      <Panel
        title="Judge roster and progress"
        description={`${totalDone} of ${totalAssigned} assigned evaluations complete. One judge per team; every judge uses the same rubric.`}
        actions={
          spread > 1 ? (
            <Badge tone="warning" dot>
              Workload uneven ({Math.min(...counts)}–{Math.max(...counts)} teams)
            </Badge>
          ) : loads.length ? (
            <Badge tone="success" dot>
              Workload balanced
            </Badge>
          ) : null
        }
      >
        {loads.length === 0 ? (
          <Empty title="No judge accounts">Judge accounts are created by the event admin (M1/M2 staff tools).</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={table}>
              <thead className={thead}>
                <tr>
                  <th className={th}>Judge</th>
                  <th className={cx(th, "text-right")}>Assigned</th>
                  <th className={cx(th, "text-right")}>Completed</th>
                  <th className={cx(th, "text-right")}>Pending</th>
                  <th className={cx(th, "text-right")}>No submission yet</th>
                  <th className={cx(th, "w-48")}>Progress</th>
                  <th className={th}>Last saved</th>
                </tr>
              </thead>
              <tbody>
                {loads.map((l) => {
                  const pct = l.assigned ? Math.round((l.done / l.assigned) * 100) : 0;
                  return (
                    <tr key={l.id}>
                      <td className={cx(td, "font-medium")}>{l.name}</td>
                      <td className={cx(td, "text-right tabular-nums")}>{l.assigned}</td>
                      <td className={cx(td, "text-right tabular-nums")}>{l.done}</td>
                      <td className={cx(td, "text-right tabular-nums")}>{l.pending > 0 ? <span className="font-semibold text-amber-800">{l.pending}</span> : 0}</td>
                      <td className={cx(td, "text-right tabular-nums text-zinc-500")}>{l.waiting}</td>
                      <td className={td}>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded-full bg-zinc-100" aria-hidden>
                            <div className="h-1.5 rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="w-9 text-right text-[12px] tabular-nums text-zinc-600">{pct}%</span>
                        </div>
                      </td>
                      <td className={cx(td, "tabular-nums text-zinc-600")}>{l.lastSaved ? fmtTime(l.lastSaved) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Conflicts and coverage" description="Checked continuously against assignments and saved score sheets.">
        <ul className="divide-y divide-zinc-100 text-sm">
          <Check ok={unassigned.length === 0} label="Every Round 2 team has a judge">
            {unassigned.map((t) => t.code).join(", ")}
          </Check>
          <Check ok={stray.length === 0} label="Every score sheet is from the team's assigned judge">
            {stray.map((s) => `${code(s.team_id)} by ${name(s.judge_id)}`).join("; ")}
            {stray.length > 0 && " · keep it, or invalidate it in the Recovery centre. Until then it counts in the average."}
          </Check>
          <Check ok={multi.length === 0} label="One score sheet per team" warnOnly>
            {multi.map((t) => `${code(t)} has ${d.scores.filter((s) => s.team_id === t).length} sheets (averaged)`).join("; ")}
          </Check>
          <Check ok={!loads.some((l) => l.assigned === 0) || d.teams.length === 0} label="Every judge has teams" warnOnly>
            {loads.filter((l) => l.assigned === 0).map((l) => l.name).join(", ")}
          </Check>
        </ul>
        <p className="border-t border-zinc-200 px-4 py-2.5 text-[12px] text-zinc-500">
          A team can’t be assigned to two judges: the database keeps one judge per team. Today the database lets any judge save a score for any Round 2 team; the judge
          page only offers assigned teams. Database enforcement is a separate M1 proposal.
        </p>
      </Panel>
    </div>
  );
}

function Check({ ok, label, children, warnOnly }: { ok: boolean; label: string; children?: ReactNode; warnOnly?: boolean }) {
  return (
    <li className="flex items-start gap-3 px-4 py-2.5">
      <Badge tone={ok ? "success" : warnOnly ? "info" : "warning"} dot>
        {ok ? "OK" : warnOnly ? "Note" : "Check"}
      </Badge>
      <div className="min-w-0">
        <p className="font-medium text-zinc-900">{label}</p>
        {!ok && <p className="text-[13px] text-zinc-600">{children}</p>}
      </div>
    </li>
  );
}
