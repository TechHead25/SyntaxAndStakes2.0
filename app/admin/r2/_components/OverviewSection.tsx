"use client";

import type { ReactNode } from "react";
import { Badge, type Tone } from "@/app/_r2/ui/Badge";
import { Panel } from "@/app/_r2/ui/States";
import { cx, focusRing } from "@/app/_r2/ui/cx";
import { fmtTime, fmtTimeShort } from "@/app/_r2/time";
import type { AdminData } from "./useAdminData";
import type { SectionId } from "./AdminR2";
import { PHASE_ORDER, type Phase } from "./phase";
import { nextDrop, releasedCount } from "./util";

export function OverviewSection({
  data: d,
  eventNow,
  phase,
  warnings,
  go,
}: {
  data: AdminData;
  eventNow: number;
  phase: Phase;
  warnings: { tone: Tone; text: string; section: string }[];
  go: (id: SectionId) => void;
}) {
  const entryBy = new Map(d.entries.map((e) => [e.team_id, e]));
  const withTheme = d.teams.filter((t) => entryBy.get(t.id)?.theme_id).length;
  const submitted = d.teams.filter((t) => entryBy.get(t.id)?.submitted_at).length;
  const released = eventNow ? releasedCount(d.drops, eventNow) : 0;
  const next = eventNow ? nextDrop(d.drops, eventNow) : null;
  const assigned = new Set(d.assignments.map((a) => a.team_id));
  const assignedTo = new Map(d.assignments.map((a) => [a.team_id, a.judge_id]));
  const evaluated = d.teams.filter((t) => d.scores.some((s) => s.team_id === t.id && assignedTo.get(t.id) === s.judge_id)).length;
  const qualified = d.allTeams.filter((t) => t.round_reached >= 3).length;
  const started = d.audit.filter((a) => a.table_name === "event_state" && a.new_data?.r2_open === true && a.old_data?.r2_open === false).at(0);
  const phaseIdx = PHASE_ORDER.findIndex((p) => p.id === (phase.id === "setup" ? "ready" : phase.id === "paused" || phase.id === "overtime" ? "live" : phase.id));

  return (
    <div className="space-y-5">
      <section className="rounded-md border border-zinc-200 bg-white">
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-wider text-zinc-500">Competition status</p>
            <p className="mt-1 text-[20px] font-semibold">{phase.label}</p>
            <p className="mt-0.5 max-w-xl text-sm text-zinc-600">{phase.summary}</p>
          </div>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm">
            <dt className="text-zinc-500">Started</dt>
            <dd className="tabular-nums">{started ? fmtTime(started.at) : d.event.r2_open || d.event.r2_deadline ? "Yes" : "Not yet"}</dd>
            <dt className="text-zinc-500">Deadline</dt>
            <dd className="tabular-nums">{d.event.r2_deadline ? fmtTime(d.event.r2_deadline) : "Not set"}</dd>
            <dt className="text-zinc-500">Clock</dt>
            <dd>{d.event.paused_at ? <span className="font-medium text-amber-800">Paused since {fmtTimeShort(d.event.paused_at)}</span> : "Running (server time)"}</dd>
          </dl>
        </div>
        <ol className="flex flex-wrap border-t border-zinc-200" aria-label="Round 2 stages">
          {PHASE_ORDER.map((p, i) => (
            <li
              key={p.id}
              aria-current={i === phaseIdx ? "step" : undefined}
              className={cx(
                "flex flex-1 items-center gap-2 border-r border-zinc-200 px-4 py-2.5 text-[13px] last:border-r-0",
                i < phaseIdx ? "text-zinc-500" : i === phaseIdx ? "bg-zinc-900 font-semibold text-white" : "text-zinc-400",
              )}
            >
              <span className={cx("grid h-5 w-5 place-items-center rounded-full text-[11px] tabular-nums", i === phaseIdx ? "bg-white text-zinc-900" : i < phaseIdx ? "bg-emerald-600 text-white" : "bg-zinc-200 text-zinc-600")}>
                {i < phaseIdx ? "✓" : i + 1}
              </span>
              {p.label}
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Registered teams" value={d.allTeams.length} sub={`${d.teams.length} qualified for Round 2`} onClick={() => go("teams")} />
        <Metric label="Theme selection" value={`${withTheme}/${d.teams.length}`} sub={d.event.r2_themes_open === false ? "Selection closed" : "Selection open"} pct={d.teams.length ? withTheme / d.teams.length : 0} onClick={() => go("themes")} />
        <Metric label="Submissions" value={`${submitted}/${d.teams.length}`} sub="Teams with a link or recorded note" pct={d.teams.length ? submitted / d.teams.length : 0} onClick={() => go("teams")} />
        <Metric
          label="Drops"
          value={`${released}/${d.drops.length}`}
          sub={next ? `Next: Drop ${next.id} at ${fmtTimeShort(next.release_at)}` : released === d.drops.length && released > 0 ? "All released" : "None scheduled"}
          pct={d.drops.length ? released / d.drops.length : 0}
          onClick={() => go("drops")}
        />
        <Metric label="Judge assignment" value={`${assigned.size}/${d.teams.length}`} sub={`${d.judges.length} judges`} pct={d.teams.length ? assigned.size / d.teams.length : 0} onClick={() => go("judges")} />
        <Metric label="Evaluations" value={`${evaluated}/${submitted}`} sub="Submitted teams scored by their judge" pct={submitted ? evaluated / submitted : 0} onClick={() => go("judges")} />
        <Metric label="Score sheets" value={d.scores.length} sub={`${new Set(d.scores.map((s) => s.team_id)).size} teams have at least one`} onClick={() => go("results")} />
        <Metric label="Round 3 qualified" value={qualified} sub={`Qualifier line: top ${d.event.r2_qualify_n}`} onClick={() => go("results")} />
      </div>

      <Panel title="Warnings and outstanding actions" description="Worked out from the live database state.">
        {warnings.length === 0 ? (
          <p className="px-4 py-6 text-sm text-zinc-600">Nothing needs attention right now.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {warnings.map((w, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="flex items-center gap-2.5">
                  <Badge tone={w.tone} dot>
                    {w.tone === "danger" ? "Critical" : w.tone === "warning" ? "Check" : "Note"}
                  </Badge>
                  {w.text}
                </span>
                <button type="button" onClick={() => go(w.section as SectionId)} className={cx("shrink-0 rounded text-[13px] font-medium text-blue-700 hover:underline", focusRing)}>
                  Open {w.section === "control" ? "round control" : w.section} →
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Recent activity" description="Last Round 2 changes from the audit log, by anyone.">
        <ActivityList data={d} limit={8} />
      </Panel>
    </div>
  );
}

function Metric({ label, value, sub, pct, onClick }: { label: string; value: ReactNode; sub: string; pct?: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cx("rounded-md border border-zinc-200 bg-white px-4 py-3 text-left transition-colors hover:border-zinc-300", focusRing)}>
      <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="mt-1 text-[22px] font-semibold leading-tight tabular-nums">{value}</p>
      {pct !== undefined && (
        <div className="mt-2 h-1.5 rounded-full bg-zinc-100" aria-hidden>
          <div className="h-1.5 rounded-full bg-emerald-600" style={{ width: `${Math.round(Math.min(1, pct) * 100)}%` }} />
        </div>
      )}
      <p className="mt-1.5 truncate text-[12px] text-zinc-500">{sub}</p>
    </button>
  );
}

/** Plain-language lines for audit rows, newest first. */
export function describeAudit(a: AdminData["audit"][number], d: AdminData): string {
  const team = (id: unknown) => d.allTeams.find((t) => t.id === Number(id))?.code ?? `team ${String(id)}`;
  const o = a.old_data ?? {};
  const n = a.new_data ?? {};
  switch (a.table_name) {
    case "r2_entries":
      if (a.op === "DELETE") return `${team(o.team_id)}: entry removed`;
      if (o.theme_id && !n.theme_id) return `${team(n.team_id)}: theme unlocked`;
      if (!o.theme_id && n.theme_id) return `${team(n.team_id)}: chose ${d.themes.find((t) => t.id === Number(n.theme_id))?.title ?? "a theme"}`;
      if (n.submitted_at !== o.submitted_at) return `${team(n.team_id)}: ${a.actor_role === "admin" ? "submission recorded by staff" : "submitted"} ${String(n.url ?? n.note ?? "")}`;
      return `${team(n.team_id ?? o.team_id)}: entry updated`;
    case "r2_scores":
      if (a.op === "INVALIDATE") return `Score for ${team(o.team_id)} invalidated: ${String(n.reason ?? "")}`;
      if (a.op === "DELETE") return `Score sheet for ${team(o.team_id)} removed`;
      return `${judgeName(d, String(n.judge_id))} ${a.op === "INSERT" ? "scored" : "updated the score for"} ${team(n.team_id)}`;
    case "r2_drops":
      if (!n.release_at) return `Drop ${String(n.id ?? o.id)} returned to draft`;
      return `Drop ${String(n.id)} ${o.release_at ? "rescheduled" : "scheduled"} for ${fmtTimeShort(String(n.release_at))}`;
    case "r2_assignments":
      if (a.op === "DELETE") return `${team(o.team_id)}: judge unassigned`;
      return `${team(n.team_id)} assigned to ${judgeName(d, String(n.judge_id))}`;
    case "event_state": {
      const changes: string[] = [];
      if (o.r2_open !== n.r2_open) changes.push(n.r2_open ? "Round 2 opened" : "Round 2 closed");
      if (o.r2_deadline !== n.r2_deadline) changes.push(n.r2_deadline ? `deadline set to ${fmtTimeShort(String(n.r2_deadline))}` : "deadline cleared");
      if (o.paused_at !== n.paused_at) changes.push(n.paused_at ? "event paused" : "event resumed");
      if (o.r2_frozen !== n.r2_frozen) changes.push(n.r2_frozen ? "scoring frozen" : "judging reopened");
      if (o.r2_themes_open !== n.r2_themes_open && n.r2_themes_open !== undefined) changes.push(n.r2_themes_open ? "theme selection opened" : "theme selection closed");
      if (o.board !== n.board) changes.push(n.board ? `projector board: ${String(n.board).toUpperCase()}` : "projector board cleared");
      return changes.length ? capital(changes.join(", ")) : "Event settings changed";
    }
    case "teams":
      return `${team(n.id ?? o.id)}: round ${String(o.round_reached)} → ${String(n.round_reached)}`;
    default:
      return `${a.table_name} ${a.op.toLowerCase()}`;
  }
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const judgeName = (d: AdminData, id: string) => d.staff.find((p) => p.id === id)?.display_name ?? "A judge";

export function ActivityList({ data: d, limit, filter }: { data: AdminData; limit: number; filter?: (a: AdminData["audit"][number]) => boolean }) {
  const rows = d.audit.filter((a) => (filter ? filter(a) : true)).slice(0, limit);
  if (rows.length === 0) return <p className="px-4 py-6 text-sm text-zinc-500">No activity recorded yet.</p>;
  return (
    <ul className="divide-y divide-zinc-100">
      {rows.map((a) => (
        <li key={a.id} className="flex items-baseline gap-3 px-4 py-2 text-[13px]">
          <span className="w-[88px] shrink-0 tabular-nums text-zinc-500">{fmtTime(a.at)}</span>
          <span className="w-14 shrink-0 text-[11px] font-medium uppercase tracking-wide text-zinc-400">{a.actor_role ?? "system"}</span>
          <span className="min-w-0 break-words text-zinc-800">{describeAudit(a, d)}</span>
        </li>
      ))}
    </ul>
  );
}
