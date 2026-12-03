"use client";

import { useState } from "react";
import { r2 } from "@/app/_r2/api";
import { notify } from "@/app/_r2/m2";
import { useAction } from "@/app/_r2/hooks";
import { Badge } from "@/app/_r2/ui/Badge";
import { Button } from "@/app/_r2/ui/Button";
import { ConfirmDialog } from "@/app/_r2/ui/Dialog";
import { inputClass } from "@/app/_r2/ui/Field";
import { Empty, Panel } from "@/app/_r2/ui/States";
import { Spinner } from "@/app/_r2/ui/Button";
import { cx } from "@/app/_r2/ui/cx";
import { table, td, th, thead } from "@/app/_r2/ui/table";
import type { AdminData } from "./useAdminData";

export function JudgesTab({ data, refresh }: { data: AdminData; refresh: () => Promise<void> }) {
  const { busy, run } = useAction();
  const [saving, setSaving] = useState<number | null>(null);
  const [confirmAuto, setConfirmAuto] = useState(false);
  const [autoError, setAutoError] = useState<string | null>(null);
  const assignedTo = new Map(data.assignments.map((a) => [a.team_id, a.judge_id]));
  const themeBy = new Map(data.themes.map((t) => [t.id, t.title]));
  const entryBy = new Map(data.entries.map((e) => [e.team_id, e]));
  const scorers = new Map<number, Set<string>>();
  for (const s of data.scores) {
    if (!scorers.has(s.team_id)) scorers.set(s.team_id, new Set());
    scorers.get(s.team_id)!.add(s.judge_id);
  }
  const unassigned = data.teams.filter((t) => !assignedTo.has(t.id)).length;

  const autoAssign = () => {
    setAutoError(null);
    return run("auto", async () => {
      const n = await r2().autoAssign();
      await refresh();
      setConfirmAuto(false);
      notify.success(`Assigned ${n} teams across ${data.judges.length} judges`);
    }, (msg) => setAutoError(msg));
  };

  const assign = async (teamId: number, judgeId: string | null) => {
    setSaving(teamId);
    try {
      await r2().setAssignment(teamId, judgeId);
      await refresh();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Couldn’t save the assignment");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-5">
      <Panel
        title="Judge assignments"
        description="One judge per team. Judges can still score any Round 2 team from their “All teams” list."
        actions={
          <Button
            variant="primary"
            disabled={data.judges.length === 0}
            onClick={() => {
              setAutoError(null);
              setConfirmAuto(true);
            }}
          >
            Auto-assign judges
          </Button>
        }
      >
        {data.judges.length === 0 ? (
          <Empty title="No judge accounts">Create judge accounts in the Staff tab on /admin first.</Empty>
        ) : (
          <ul className="grid gap-px bg-zinc-200 sm:grid-cols-2 lg:grid-cols-4">
            {data.judges.map((j) => {
              const teams = data.assignments.filter((a) => a.judge_id === j.id).map((a) => a.team_id);
              const done = teams.filter((t) => scorers.get(t)?.has(j.id)).length;
              return (
                <li key={j.id} className="bg-white px-4 py-3">
                  <p className="truncate text-sm font-medium text-zinc-900">{j.display_name || "Unnamed judge"}</p>
                  <p className="mt-0.5 text-[13px] tabular-nums text-zinc-600">
                    {teams.length} {teams.length === 1 ? "team" : "teams"} · scored {done}/{teams.length}
                  </p>
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-zinc-100">
                    <div className="h-full bg-emerald-600" style={{ width: teams.length ? `${(done / teams.length) * 100}%` : 0 }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel
        title="Teams"
        description={unassigned ? `${unassigned} team${unassigned === 1 ? "" : "s"} without a judge.` : "Every Round 2 team has a judge."}
      >
        {data.teams.length === 0 ? (
          <Empty title="No Round 2 teams yet">Teams appear here once Round 1 qualifiers are confirmed.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={table}>
              <thead className={thead}>
                <tr>
                  <th className={th}>Team</th>
                  <th className={th}>Theme</th>
                  <th className={th}>Submission</th>
                  <th className={th}>Scored by</th>
                  <th className={cx(th, "w-72")}>Assigned judge</th>
                </tr>
              </thead>
              <tbody>
                {data.teams.map((t) => {
                  const e = entryBy.get(t.id);
                  const by = scorers.get(t.id);
                  const current = assignedTo.get(t.id) ?? "";
                  return (
                    <tr key={t.id}>
                      <td className={cx(td, "whitespace-nowrap")}>
                        <span className="font-semibold tabular-nums">{t.code}</span>
                        <span className="ml-2 text-zinc-600">{t.name}</span>
                      </td>
                      <td className={td}>{e?.theme_id ? themeBy.get(e.theme_id) : <span className="text-zinc-400">—</span>}</td>
                      <td className={td}>
                        {e?.submitted_at ? <Badge tone="success">Submitted</Badge> : <Badge tone="neutral">Missing</Badge>}
                      </td>
                      <td className={cx(td, "text-[13px] text-zinc-600")}>
                        {by?.size
                          ? [...by].map((id) => data.staff.find((p) => p.id === id)?.display_name ?? "Judge").join(", ")
                          : <span className="text-zinc-400">Not scored</span>}
                      </td>
                      <td className={td}>
                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Judge for ${t.code}`}
                            className={cx(inputClass, "h-8 text-[13px]", !current && "text-zinc-500")}
                            value={current}
                            disabled={saving === t.id}
                            onChange={(ev) => void assign(t.id, ev.target.value || null)}
                          >
                            <option value="">Unassigned</option>
                            {data.judges.map((j) => (
                              <option key={j.id} value={j.id}>
                                {j.display_name || "Unnamed judge"}
                              </option>
                            ))}
                          </select>
                          <span className="w-4">{saving === t.id && <Spinner />}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={confirmAuto}
        title="Auto-assign judges?"
        confirmLabel="Replace all assignments"
        confirmVariant="danger"
        busy={busy === "auto"}
        error={autoError}
        onConfirm={() => void autoAssign()}
        onClose={() => setConfirmAuto(false)}
      >
        <p>
          Shares the {data.teams.length} Round 2 teams evenly across the {data.judges.length} judges, in team-code order. This{" "}
          <strong className="font-semibold">replaces all {data.assignments.length} current assignments</strong>, including manual
          changes. Scores already saved are kept.
        </p>
      </ConfirmDialog>
    </div>
  );
}
