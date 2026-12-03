"use client";

import { Fragment, useState } from "react";
import { r2 } from "@/app/_r2/api";
import { notify } from "@/app/_r2/m2";
import { useAction } from "@/app/_r2/hooks";
import { Badge } from "@/app/_r2/ui/Badge";
import { Button } from "@/app/_r2/ui/Button";
import { Field, inputClass, controlHeight } from "@/app/_r2/ui/Field";
import { Toggle } from "@/app/_r2/ui/Segmented";
import { Empty, Panel } from "@/app/_r2/ui/States";
import { cx } from "@/app/_r2/ui/cx";
import { table, td, th, thead } from "@/app/_r2/ui/table";
import { fmtTime, isoToIstInputs, istToIso } from "@/app/_r2/time";
import type { AdminData } from "./useAdminData";
import { isHttpUrl } from "./util";
import { describeAudit } from "./OverviewSection";

type Filter = "all" | "no-theme" | "missing" | "submitted";

function lastActivity(d: AdminData, teamId: number): string | null {
  const own = d.audit.find(
    (a) =>
      (a.table_name === "r2_entries" || a.table_name === "r2_scores") &&
      Number((a.new_data ?? a.old_data)?.team_id) === teamId,
  );
  const entry = d.entries.find((e) => e.team_id === teamId);
  const times = [own?.at, entry?.updated_at].filter(Boolean) as string[];
  return times.sort().at(-1) ?? null;
}

export function SubmissionsTab({ data, refresh }: { data: AdminData; refresh: () => Promise<void> }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<number | null>(null);
  const entryBy = new Map(data.entries.map((e) => [e.team_id, e]));
  const themeBy = new Map(data.themes.map((t) => [t.id, t.title]));
  const staffBy = new Map(data.staff.map((p) => [p.id, p]));
  const scored = new Set(data.scores.map((x) => x.team_id));
  const judgeOf = new Map(data.assignments.map((a) => [a.team_id, a.judge_id]));

  const rows = data.teams
    .map((t) => ({ team: t, entry: entryBy.get(t.id) }))
    .filter(({ entry }) =>
      filter === "all" ? true : filter === "no-theme" ? !entry?.theme_id : filter === "missing" ? !entry?.submitted_at : !!entry?.submitted_at,
    );
  const submitted = data.teams.filter((t) => entryBy.get(t.id)?.submitted_at).length;
  const notInR2 = data.allTeams.length - data.teams.length;

  return (
    <div className="space-y-5">
      <Panel
        title="Teams"
        description={`${data.teams.length} teams in Round 2 (${notInR2} registered teams did not qualify). ${submitted} have submitted.`}
        actions={
          <div className="w-[360px] max-w-full">
            <Toggle<Filter>
              label="Filter teams"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All" },
                { value: "no-theme", label: "No theme" },
                { value: "missing", label: "Not submitted" },
                { value: "submitted", label: "Submitted" },
              ]}
            />
          </div>
        }
      >
        {rows.length === 0 ? (
          <Empty title="No teams match this filter" />
        ) : (
          <div className="overflow-x-auto">
            <table className={table}>
              <thead className={thead}>
                <tr>
                  <th className={th}>Team</th>
                  <th className={th}>Qualification</th>
                  <th className={th}>Theme</th>
                  <th className={th}>Progress</th>
                  <th className={th}>Submission</th>
                  <th className={th}>Last activity</th>
                  <th className={cx(th, "text-right")}>History</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ team, entry }) => {
                  const by = entry?.submitted_by ? staffBy.get(entry.submitted_by) : undefined;
                  const steps = [!!entry?.theme_id, !!entry?.submitted_at, scored.has(team.id)];
                  const status = steps[2] ? "Scored" : steps[1] ? "Submitted" : steps[0] ? "Building" : "Not started";
                  const last = lastActivity(data, team.id);
                  const history = data.audit.filter((a) => a.table_name === "r2_entries" && Number((a.new_data ?? a.old_data)?.team_id) === team.id);
                  return (
                    <Fragment key={team.id}>
                      <tr>
                        <td className={cx(td, "whitespace-nowrap")}>
                          <span className="font-semibold tabular-nums">{team.code}</span>
                          <span className="ml-2 text-zinc-600">{team.name}</span>
                        </td>
                        <td className={td}>
                          {team.round_reached >= 3 ? <Badge tone="success">Round 3</Badge> : <Badge tone="info">Round 2</Badge>}
                        </td>
                        <td className={cx(td, "whitespace-nowrap")}>
                          {entry?.theme_id ? themeBy.get(entry.theme_id) : <span className="text-zinc-400">Not chosen</span>}
                        </td>
                        <td className={cx(td, "whitespace-nowrap")}>
                          <span className="flex items-center gap-1" aria-label={`Theme ${steps[0] ? "done" : "not done"}, submission ${steps[1] ? "done" : "not done"}, score ${steps[2] ? "done" : "not done"}`}>
                            {steps.map((ok, k) => (
                              <span key={k} className={cx("h-2 w-5 rounded-sm", ok ? "bg-emerald-600" : "bg-zinc-200")} aria-hidden />
                            ))}
                            <span className="ml-1.5 text-[13px] text-zinc-700">{status}</span>
                          </span>
                          {!judgeOf.has(team.id) && <span className="text-[12px] text-amber-800">No judge assigned</span>}
                        </td>
                        <td className={cx(td, "max-w-[300px]")}>
                          {entry?.url && (
                            <a href={entry.url} target="_blank" rel="noopener noreferrer" className="block truncate text-blue-700 hover:underline">
                              {entry.url}
                            </a>
                          )}
                          {entry?.note && <span className="block truncate text-zinc-700">Note: {entry.note}</span>}
                          {entry?.submitted_at ? (
                            <span className="block text-[12px] text-zinc-500 tabular-nums">
                              {fmtTime(entry.submitted_at)} · {by ? `Staff · ${by.display_name || by.role}` : "Team"}
                            </span>
                          ) : (
                            <Badge tone="neutral">Missing</Badge>
                          )}
                        </td>
                        <td className={cx(td, "whitespace-nowrap tabular-nums text-zinc-600")}>{last ? fmtTime(last) : "—"}</td>
                        <td className={cx(td, "text-right")}>
                          <Button size="sm" variant="ghost" aria-expanded={open === team.id} onClick={() => setOpen(open === team.id ? null : team.id)}>
                            {open === team.id ? "Hide" : `${history.length}`}
                          </Button>
                        </td>
                      </tr>
                      {open === team.id && (
                        <tr>
                          <td colSpan={7} className="border-b border-zinc-200 bg-zinc-50 px-4 py-2">
                            <p className="text-[12px] font-semibold uppercase tracking-wider text-zinc-500">Theme and submission history (audit log)</p>
                            {history.length === 0 ? (
                              <p className="py-1 text-[13px] text-zinc-500">No changes recorded.</p>
                            ) : (
                              <ul className="mt-1 space-y-0.5 text-[13px]">
                                {history.map((a) => (
                                  <li key={a.id} className="flex gap-3">
                                    <span className="w-[88px] shrink-0 tabular-nums text-zinc-500">{fmtTime(a.at)}</span>
                                    <span className="w-14 shrink-0 text-[11px] font-medium uppercase text-zinc-400">{a.actor_role}</span>
                                    <span className="min-w-0 break-all text-zinc-800">{describeAudit(a, data)}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <RecordForm data={data} refresh={refresh} />
    </div>
  );
}

function RecordForm({ data, refresh }: { data: AdminData; refresh: () => Promise<void> }) {
  const [teamId, setTeamId] = useState("");
  const [value, setValue] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [touched, setTouched] = useState(false);
  const { busy, run } = useAction();

  const team = data.teams.find((t) => String(t.id) === teamId);
  const existing = team ? data.entries.find((e) => e.team_id === team.id && e.submitted_at) : undefined;
  const isLink = isHttpUrl(value);
  const errTeam = team ? null : "Choose a team";
  const errValue = value.trim() ? null : "Enter a link or a note";
  const errTime = (date && !time) || (!date && time) ? "Enter both date and time, or leave both empty for now" : null;

  const setNow = () => {
    const v = isoToIstInputs(Date.now() + data.offset);
    setDate(v.date);
    setTime(v.time);
  };

  const submit = () => {
    setTouched(true);
    if (errTeam || errValue || errTime) return;
    const at = date && time ? istToIso(date, time) : new Date(Date.now() + data.offset).toISOString();
    void run("record", async () => {
      const recorded = await r2().recordSubmission(team!.id, value.trim(), at);
      await refresh();
      setValue("");
      setDate("");
      setTime("");
      setTouched(false);
      notify.success(`Recorded for ${team!.code} at ${fmtTime(recorded)}`);
    }, notify.error);
  };

  return (
    <Panel title="Record submission" description="Offline fallback: for a pen drive, or a team that couldn’t submit online.">
      <form
        noValidate
        className="space-y-4 px-4 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Team" htmlFor="rec-team" error={touched ? errTeam : null}>
          <select
            id="rec-team"
            className={cx(inputClass, controlHeight)}
            value={teamId}
            aria-invalid={touched && !!errTeam}
            onChange={(e) => setTeamId(e.target.value)}
          >
            <option value="">Select a team…</option>
            {data.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} · {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Link or note"
          htmlFor="rec-value"
          error={touched ? errValue : null}
          hint={
            value.trim()
              ? isLink
                ? "Saved as the team’s submission link."
                : "Not a link: saved as a note. The team’s existing link is kept."
              : "A link starting with http(s):// or a note such as “ZIP on pen drive #3”."
          }
        >
          <input
            id="rec-value"
            className={cx(inputClass, controlHeight)}
            value={value}
            maxLength={2000}
            placeholder="https://… or ZIP on pen drive #3"
            aria-invalid={touched && !!errValue}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>
        <div>
          <div className="flex items-end gap-2">
            <Field label="Collected date" htmlFor="rec-date" className="flex-1">
              <input id="rec-date" type="date" className={cx(inputClass, controlHeight)} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Time (IST)" htmlFor="rec-time" className="flex-1">
              <input id="rec-time" type="time" step={1} className={cx(inputClass, controlHeight)} value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
            <Button size="md" variant="secondary" onClick={setNow}>
              Now
            </Button>
          </div>
          <p className={cx("mt-1.5 text-[13px]", touched && errTime ? "text-red-700" : "text-zinc-500")}>
            {touched && errTime ? errTime : "When the work was handed in. Leave empty to use the current time."}
          </p>
        </div>
        {existing && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
            {team!.code} already submitted at {fmtTime(existing.submitted_at)}. Recording again replaces the submission time
            {isLink ? " and link" : " and note"}.
          </p>
        )}
        <Button type="submit" variant="primary" loading={busy === "record"} className="w-full">
          Record submission
        </Button>
      </form>
    </Panel>
  );
}
