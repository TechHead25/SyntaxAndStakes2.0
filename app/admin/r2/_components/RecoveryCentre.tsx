"use client";

import { useState, type ReactNode } from "react";
import { r2, RESET_PHRASE } from "@/app/_r2/api";
import { notify } from "@/app/_r2/m2";
import { Badge } from "@/app/_r2/ui/Badge";
import { Button } from "@/app/_r2/ui/Button";
import { ConfirmDialog } from "@/app/_r2/ui/Dialog";
import { inputClass, controlHeight } from "@/app/_r2/ui/Field";
import { Panel } from "@/app/_r2/ui/States";
import { cx, focusRing } from "@/app/_r2/ui/cx";
import { MAX_TOTAL, scoreTotal } from "@/app/_r2/score";
import { fmtTime, istToIso, isoToIstInputs } from "@/app/_r2/time";
import type { AdminData } from "./useAdminData";
import type { SectionId } from "./AdminR2";
import { ActionButton, TimeChange } from "./ActionButton";
import { ActivityList } from "./OverviewSection";
import { MinutesInput } from "./RoundControl";
import { allowed, type Phase } from "./phase";
import { dropStatus } from "./util";

const at = (ms: number) => fmtTime(new Date(ms).toISOString());
type Availability = { ok: true } | { ok: false; why: string; needsMigration?: boolean };

/**
 * Recovery centre: separate, explicit operations for mistakes during the
 * event. Each one is offered only in states where it is valid, says exactly
 * what changes and what is kept, and is recorded in audit_log by the database.
 */
export function RecoveryCentre({
  data: d,
  eventNow,
  phase,
  refresh,
  go,
}: {
  data: AdminData;
  eventNow: number;
  phase: Phase;
  refresh: () => Promise<void>;
  go: (id: SectionId) => void;
}) {
  const p = phase.id;
  const gate = (x: Parameters<typeof allowed>[0]): Availability => {
    const g = allowed(x, p);
    return g.ok ? { ok: true } : { ok: false, why: g.why ?? "Not available now." };
  };
  const needs001 = (base: Availability): Availability => (d.control ? base : { ok: false, why: "Needs database migration 001 (awaiting M1 approval).", needsMigration: true });
  const after = async <T,>(fn: () => Promise<T>) => {
    const out = await fn();
    await refresh();
    return out;
  };
  const deadline = d.event.r2_deadline ? new Date(d.event.r2_deadline).getTime() : null;

  return (
    <div className="space-y-5">
      <section className="rounded-md border border-zinc-200 bg-white px-5 py-4">
        <h3 className="text-[17px] font-semibold">Recovery centre</h3>
        <p className="mt-1 max-w-3xl text-sm text-zinc-600">
          Use these to undo mistakes during the event. Each action is separate, asks for confirmation, and is recorded in the audit log with who did it and when. No
          action here deletes audit history, and none touches Round 1 or Round 3 data.
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-zinc-500">Current state:</span>
          <Badge tone={phase.tone} dot>
            {phase.label}
          </Badge>
          <span className="text-zinc-500">Database functions:</span>
          <Badge tone={d.control ? "success" : "warning"}>{d.control ? "Migration 001 installed" : "Migration 001 not installed: some actions unavailable"}</Badge>
        </p>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <RestartThemes data={d} avail={needs001(gate("themes-open").ok || p === "closed" ? { ok: true } : gate("themes-open"))} after={after} />
        <ResetCountdown data={d} eventNow={eventNow} deadline={deadline} avail={gate("restart")} after={after} />
        <RestartOrResume data={d} eventNow={eventNow} phase={phase} after={after} />
        <ResetDrop data={d} eventNow={eventNow} after={after} />
        <ReopenSubmissions data={d} eventNow={eventNow} avail={gate("reopen")} after={after} go={go} />
        <ReopenJudging data={d} avail={gate("unfreeze")} after={after} />
        <InvalidateScore data={d} avail={needs001(d.event.r2_frozen ? { ok: false, why: "Scoring is frozen. Reopen judging first." } : { ok: true })} after={after} />
      </div>

      <FullReset data={d} avail={needs001({ ok: true })} after={after} />

      <Panel title="Recovery log" description="Admin changes to Round 2, newest first (from the audit log).">
        <ActivityList data={d} limit={15} filter={(a) => a.actor_role === "admin"} />
      </Panel>
    </div>
  );
}

function Card({
  n,
  title,
  what,
  keeps,
  avail,
  children,
}: {
  n: number;
  title: string;
  what: ReactNode;
  keeps: string;
  avail: Availability;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-md border border-zinc-200 bg-white" aria-labelledby={`rec-${n}`}>
      <header className="flex items-start justify-between gap-3 border-b border-zinc-200 px-4 py-3">
        <h3 id={`rec-${n}`} className="text-[15px] font-semibold">
          <span className="mr-1.5 text-zinc-400 tabular-nums">{n}.</span>
          {title}
        </h3>
        {avail.ok ? (
          <Badge tone="success" dot>
            Available
          </Badge>
        ) : (
          <Badge tone={avail.needsMigration ? "warning" : "neutral"} dot>
            {avail.needsMigration ? "Needs migration" : "Not now"}
          </Badge>
        )}
      </header>
      <div className="flex flex-1 flex-col gap-3 px-4 py-3 text-sm">
        <div className="text-zinc-700">{what}</div>
        <p className="text-[13px] text-zinc-500">
          <span className="font-medium text-zinc-600">Kept: </span>
          {keeps}
        </p>
        {!avail.ok && <p className="rounded bg-zinc-50 px-2.5 py-1.5 text-[13px] text-zinc-600">{avail.why}</p>}
        <div className="mt-auto flex flex-wrap items-end gap-3 pt-1">{children}</div>
      </div>
    </section>
  );
}

// 1 -------------------------------------------------------------------------
function RestartThemes({ data: d, avail, after }: { data: AdminData; avail: Availability; after: <T>(fn: () => Promise<T>) => Promise<T> }) {
  const [scope, setScope] = useState<"all" | "some">("some");
  const [picked, setPicked] = useState<number[]>([]);
  const withTheme = d.entries.filter((e) => e.theme_id !== null && d.teams.some((t) => t.id === e.team_id));
  const themeOf = (id: number | null) => d.themes.find((t) => t.id === id)?.title ?? "—";
  const code = (id: number) => d.teams.find((t) => t.id === id)?.code ?? `#${id}`;
  const affected = scope === "all" ? withTheme : withTheme.filter((e) => picked.includes(e.team_id));
  return (
    <Card
      n={1}
      title="Restart theme selection"
      what={<p>Unlocks the chosen theme for the teams you pick (or every team) and reopens selection, so they can choose again.</p>}
      keeps="each team's submitted link, note and submission time; drops; scores. Each previous choice stays in the audit log."
      avail={avail}
    >
      <fieldset className="w-full space-y-2">
        <legend className="sr-only">Which teams</legend>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="radio" name="rt-scope" checked={scope === "some"} onChange={() => setScope("some")} /> Selected teams
        </label>
        {scope === "some" && (
          <div className="max-h-36 overflow-y-auto rounded border border-zinc-200 p-2">
            {withTheme.length === 0 ? (
              <p className="text-[13px] text-zinc-500">No team has chosen a theme yet.</p>
            ) : (
              <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                {withTheme.map((e) => (
                  <li key={e.team_id}>
                    <label className="flex items-center gap-1.5 text-[13px]">
                      <input
                        type="checkbox"
                        checked={picked.includes(e.team_id)}
                        onChange={(ev) => setPicked((x) => (ev.target.checked ? [...x, e.team_id] : x.filter((y) => y !== e.team_id)))}
                      />
                      <span className="font-medium tabular-nums">{code(e.team_id)}</span>
                      <span className="truncate text-zinc-500">{themeOf(e.theme_id)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <label className="flex items-center gap-2 text-[13px]">
          <input type="radio" name="rt-scope" checked={scope === "all"} onChange={() => setScope("all")} /> Every team ({withTheme.length} with a theme)
        </label>
      </fieldset>
      <ActionButton
        label="Restart theme selection…"
        variant="danger"
        disabled={!avail.ok || affected.length === 0}
        disabledReason={avail.ok && affected.length === 0 ? "Pick at least one team." : undefined}
        title={`Unlock themes for ${affected.length} ${affected.length === 1 ? "team" : "teams"}?`}
        confirmLabel="Unlock and reopen selection"
        confirmVariant="danger"
        body={
          <>
            <p>These teams lose their current theme and must choose again. Theme selection reopens for everyone.</p>
            <ul className="max-h-40 overflow-y-auto rounded border border-zinc-200 text-[13px]">
              {affected.map((e) => (
                <li key={e.team_id} className="flex justify-between border-b border-zinc-100 px-3 py-1 last:border-0">
                  <span className="font-medium">{code(e.team_id)}</span>
                  <span className="text-zinc-600">{themeOf(e.theme_id)} → no theme</span>
                </li>
              ))}
            </ul>
            <p>Their links and submission times are kept. Teams that still have no theme can’t update their link until they choose again.</p>
          </>
        }
        onRun={async () => {
          const n = await after(() => r2().restartThemeSelection(scope === "all" ? null : affected.map((e) => e.team_id)));
          setPicked([]);
          return `Theme selection restarted for ${n} ${n === 1 ? "team" : "teams"}.`;
        }}
      />
    </Card>
  );
}

// 2 -------------------------------------------------------------------------
function ResetCountdown({ data: d, eventNow, deadline, avail, after }: { data: AdminData; eventNow: number; deadline: number | null; avail: Availability; after: <T>(fn: () => Promise<T>) => Promise<T> }) {
  const [m, setM] = useState(60);
  const ok = Number.isInteger(m) && m >= 1 && m <= 600;
  return (
    <Card
      n={2}
      title="Reset the round countdown"
      what={<p>Sets the deadline to exactly this many minutes from now (server clock), for example after the timer was started too early or with the wrong length.</p>}
      keeps="theme choices, submissions, drop releases and scores. Round 2 stays (or becomes) open."
      avail={avail}
    >
      <MinutesInput id="rc-minutes" label="New length" value={m} onChange={setM} />
      <ActionButton
        label="Reset countdown…"
        disabled={!avail.ok || !ok}
        title="Reset the Round 2 countdown?"
        confirmLabel={`Set to ${m} minutes`}
        body={
          <>
            <p>The deadline and the shared timer change:</p>
            <TimeChange from={deadline !== null ? at(deadline) : "Not set"} to={eventNow ? at(eventNow + m * 60_000) : "—"} />
            {d.event.r2_open ? null : <p>Round 2 is closed, so this also reopens submissions.</p>}
          </>
        }
        onRun={() => after(() => r2().startRound(m, true))}
        success={`Countdown reset to ${m} minutes.`}
      />
    </Card>
  );
}

// 3 -------------------------------------------------------------------------
function RestartOrResume({ data: d, eventNow, phase, after }: { data: AdminData; eventNow: number; phase: Phase; after: <T>(fn: () => Promise<T>) => Promise<T> }) {
  const [m, setM] = useState(90);
  const [gap, setGap] = useState(10);
  const p = phase.id;
  const unreleased = d.drops.filter((x) => dropStatus(x, eventNow) !== "released");
  const ok = Number.isInteger(m) && m >= 1 && m <= 600 && Number.isInteger(gap) && gap >= 1 && gap <= 60;
  if (p === "paused")
    return (
      <Card n={3} title="Resume the round" what={<p>The event is paused. Resuming shifts the deadline and scheduled drops by the pause length.</p>} keeps="everything; only times move." avail={{ ok: true }}>
        <ActionButton
          label="Resume…"
          variant="primary"
          title="Resume the event?"
          confirmLabel="Resume"
          body={<p>The event clock restarts. The deadline, the shared timer and every scheduled drop move later by the time spent paused.</p>}
          onRun={async () => {
            await after(() => r2().resumeEvent());
          }}
          success="Event resumed."
        />
      </Card>
    );
  const avail: Availability = ["live", "overtime", "closed"].includes(p)
    ? { ok: true }
    : { ok: false, why: p === "frozen" || p === "final" ? "Scoring is frozen. Reopen judging first." : "Round 2 hasn't started. Use Round control to start it." };
  return (
    <Card
      n={3}
      title="Restart the round"
      what={
        <p>
          Gives Round 2 a fresh countdown and reschedules the {unreleased.length} drops not yet released, every {gap} minutes from the first one. Every team gets the
          same drops at the same time.
        </p>
      }
      keeps="released drops, theme choices, submissions and scores. To clear those too, use the full reset below."
      avail={avail}
    >
      <MinutesInput id="rr-minutes" label="Length" value={m} onChange={setM} />
      <MinutesInput id="rr-gap" label="Drop every" value={gap} onChange={setGap} max={60} />
      <ActionButton
        label="Restart round…"
        variant="danger"
        disabled={!avail.ok || !ok}
        title="Restart Round 2?"
        confirmLabel="Restart round"
        confirmVariant="danger"
        body={
          <>
            <p>The deadline becomes:</p>
            <TimeChange from={d.event.r2_deadline ? fmtTime(d.event.r2_deadline) : "Not set"} to={eventNow ? at(eventNow + m * 60_000) : "—"} />
            {unreleased.length > 0 ? (
              <p>
                Unreleased drops ({unreleased.map((x) => x.id).join(", ")}) are rescheduled: the next one at {eventNow ? at(eventNow + gap * 60_000) : "—"}, then every {gap}{" "}
                minutes. Released drops stay visible.
              </p>
            ) : (
              <p>All drops are already released; their times don&apos;t change.</p>
            )}
          </>
        }
        onRun={async () => {
          await r2().startRound(m, true);
          if (unreleased.length) {
            // r2_schedule_drops places drop n at start + (n − 1) × interval and never moves released drops.
            const first = Math.min(...unreleased.map((x) => x.id));
            const start = eventNow + gap * 60_000 - (first - 1) * gap * 60_000;
            const s = isoToIstInputs(start);
            await r2().scheduleDrops(istToIso(s.date, s.time), gap);
          }
          await after(async () => undefined);
        }}
        success="Round 2 restarted."
      />
      {p === "closed" && <p className="text-[13px] text-zinc-500">Only need to reopen submissions? Use action 5.</p>}
    </Card>
  );
}

// 4 -------------------------------------------------------------------------
function ResetDrop({ data: d, eventNow, after }: { data: AdminData; eventNow: number; after: <T>(fn: () => Promise<T>) => Promise<T> }) {
  const live = d.drops.filter((x) => dropStatus(x, eventNow) !== "unscheduled");
  const [id, setId] = useState<number | "">("");
  const drop = d.drops.find((x) => x.id === id);
  const released = drop ? dropStatus(drop, eventNow) === "released" : false;
  return (
    <Card
      n={4}
      title="Reset a drop"
      what={<p>Returns one released or scheduled drop to draft: it disappears from every team portal and its release time is cleared. Release or schedule it again from Drops.</p>}
      keeps="the drop's text and asset link, every submission and every score."
      avail={live.length ? { ok: true } : { ok: false, why: "No drop is released or scheduled." }}
    >
      <label className="flex items-center gap-2 text-[13px]">
        Drop
        <select aria-label="Drop to reset" className={cx(inputClass, controlHeight, "w-56")} value={id} onChange={(e) => setId(e.target.value ? Number(e.target.value) : "")}>
          <option value="">Choose…</option>
          {live.map((x) => (
            <option key={x.id} value={x.id}>
              {x.id}. {x.title} ({dropStatus(x, eventNow) === "released" ? "released" : "scheduled"})
            </option>
          ))}
        </select>
      </label>
      <ActionButton
        label="Reset drop…"
        variant="danger"
        disabled={!drop}
        title={drop ? `Reset Drop ${drop.id} to draft?` : "Reset drop"}
        confirmLabel="Reset drop"
        confirmVariant="danger"
        body={
          drop && (
            <>
              <p>
                “{drop.title}” was {released ? "released" : "scheduled"} at {fmtTime(drop.release_at)}. After reset it is a draft with no release time
                {released ? ", and teams stop seeing it within a few seconds" : ""}.
              </p>
              <p>Teams that already built against it keep their work; judges still see the drop in the rubric.</p>
            </>
          )
        }
        onRun={async () => {
          await after(() => r2().resetDrop(drop!.id));
          setId("");
        }}
        success={drop ? `Drop ${drop.id} reset to draft.` : undefined}
      />
    </Card>
  );
}

// 5 -------------------------------------------------------------------------
function ReopenSubmissions({ data: d, eventNow, avail, after, go }: { data: AdminData; eventNow: number; avail: Availability; after: <T>(fn: () => Promise<T>) => Promise<T>; go: (id: SectionId) => void }) {
  const [m, setM] = useState(10);
  const ok = Number.isInteger(m) && m >= 1 && m <= 600;
  const missing = d.teams.filter((t) => !d.entries.some((e) => e.team_id === t.id && e.submitted_at)).length;
  return (
    <Card
      n={5}
      title="Reopen submissions"
      what={<p>Reopens a closed round for a short window so every team can submit or update its link again, with a new deadline from the server clock.</p>}
      keeps="all existing submissions, themes, drops and scores. Judging continues."
      avail={avail}
    >
      <MinutesInput id="ro-minutes" label="Window" value={m} onChange={setM} />
      <ActionButton
        label="Reopen submissions…"
        disabled={!avail.ok || !ok}
        title="Reopen Round 2 submissions?"
        confirmLabel={`Reopen for ${m} minutes`}
        body={
          <>
            <p>Every Round 2 team can submit until:</p>
            <TimeChange from={d.event.r2_deadline ? fmtTime(d.event.r2_deadline) : "Closed"} to={eventNow ? at(eventNow + m * 60_000) : "—"} />
            <p>{missing} teams have not submitted yet. Judges may see links change while the window is open.</p>
          </>
        }
        onRun={() => after(() => r2().startRound(m, true))}
        success={`Submissions reopened for ${m} minutes.`}
      />
      <button type="button" onClick={() => go("teams")} className={cx("text-[13px] font-medium text-blue-700 hover:underline", focusRing)}>
        One team only? Record their submission in Teams →
      </button>
    </Card>
  );
}

// 6 -------------------------------------------------------------------------
function ReopenJudging({ data: d, avail, after }: { data: AdminData; avail: Availability; after: <T>(fn: () => Promise<T>) => Promise<T> }) {
  const qualified = d.allTeams.filter((t) => t.round_reached >= 3).length;
  return (
    <Card
      n={6}
      title="Reopen judging"
      what={<p>Unfreezes Round 2 scoring so judges can correct their sheets.</p>}
      keeps={`every score sheet and the ${qualified} current Round 3 qualifiers, until results are finalized again.`}
      avail={avail}
    >
      <ActionButton
        label="Reopen judging…"
        disabled={!avail.ok}
        title="Reopen Round 2 judging?"
        confirmLabel="Reopen judging"
        body={
          <>
            <p>Judges can change their scores again. Results return to Provisional.</p>
            {qualified > 0 && <p className="font-medium text-amber-800">{qualified} teams are already qualified for Round 3. Finalize again once judging is corrected.</p>}
          </>
        }
        onRun={() => after(() => r2().setScoringFrozen(false))}
        success="Judging reopened."
      />
    </Card>
  );
}

// 7 -------------------------------------------------------------------------
function InvalidateScore({ data: d, avail, after }: { data: AdminData; avail: Availability; after: <T>(fn: () => Promise<T>) => Promise<T> }) {
  const [key, setKey] = useState("");
  const [reason, setReason] = useState("");
  const code = (id: number) => d.allTeams.find((t) => t.id === id)?.code ?? `#${id}`;
  const name = (id: string) => d.staff.find((p) => p.id === id)?.display_name ?? "Judge";
  const assignedTo = new Map(d.assignments.map((a) => [a.team_id, a.judge_id]));
  const sheets = [...d.scores].sort((a, b) => code(a.team_id).localeCompare(code(b.team_id)));
  const sheet = sheets.find((s) => `${s.judge_id}|${s.team_id}` === key);
  const reasonOk = reason.trim().length >= 3 && reason.trim().length <= 500;
  return (
    <Card
      n={7}
      title="Correct or invalidate an evaluation"
      what={
        <p>
          To <strong className="font-medium">correct</strong> a score, the assigned judge opens the team and saves again: every version is kept in the audit log. To{" "}
          <strong className="font-medium">invalidate</strong> a sheet (wrong team, wrong judge), remove it here with a reason.
        </p>
      }
      keeps="the full removed sheet and your reason, permanently, in the audit log. Other judges' sheets are untouched."
      avail={avail}
    >
      <label className="flex w-full flex-col gap-1 text-[13px]">
        Score sheet
        <select aria-label="Score sheet to invalidate" className={cx(inputClass, controlHeight)} value={key} onChange={(e) => setKey(e.target.value)}>
          <option value="">Choose…</option>
          {sheets.map((s) => (
            <option key={`${s.judge_id}|${s.team_id}`} value={`${s.judge_id}|${s.team_id}`}>
              {code(s.team_id)} · {name(s.judge_id)} · {scoreTotal(s).total}/{MAX_TOTAL}
              {assignedTo.get(s.team_id) !== s.judge_id ? " · not assigned" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="flex w-full flex-col gap-1 text-[13px]">
        Reason (required)
        <input aria-label="Reason for invalidating" className={cx(inputClass, controlHeight)} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Scored the wrong team" />
      </label>
      <ActionButton
        label="Invalidate sheet…"
        variant="danger"
        disabled={!avail.ok || !sheet || !reasonOk}
        disabledReason={avail.ok && (!sheet || !reasonOk) ? "Choose a sheet and give a reason (3+ characters)." : undefined}
        title="Invalidate this score sheet?"
        confirmLabel="Invalidate sheet"
        confirmVariant="danger"
        body={
          sheet && (
            <>
              <p>
                Removes {name(sheet.judge_id)}&apos;s sheet for {code(sheet.team_id)} ({scoreTotal(sheet).total}/{MAX_TOTAL}) from the leaderboard.
              </p>
              <p className="rounded bg-zinc-50 px-3 py-2">Reason: {reason.trim()}</p>
              <p>The sheet and the reason stay in the audit log. The judge can score the team again if still assigned.</p>
            </>
          )
        }
        onRun={async () => {
          await after(() => r2().invalidateScore(sheet!.judge_id, sheet!.team_id, reason.trim()));
          setKey("");
          setReason("");
        }}
        success="Score sheet invalidated."
      />
    </Card>
  );
}

// 8 -------------------------------------------------------------------------
function FullReset({ data: d, avail, after }: { data: AdminData; avail: Availability; after: <T>(fn: () => Promise<T>) => Promise<T> }) {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const released = d.drops.filter((x) => x.release_at).length;
  const r3 = d.allTeams.filter((t) => t.round_reached >= 3).length;
  const withTheme = d.entries.filter((e) => e.theme_id).length;
  const affected: [string, number | string][] = [
    ["Teams affected (Round 2 teams)", d.teams.length],
    ["Theme choices cleared", withTheme],
    ["Entries deleted (theme + link + note)", d.entries.length],
    ["Judge assignments deleted", d.assignments.length],
    ["Score sheets deleted", d.scores.length],
    ["Drops returned to draft", released],
    ["Round 3 qualifiers returned to Round 2", r3],
    ["Themes (content kept)", d.themes.length],
  ];
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await after(() => r2().resetRound2(RESET_PHRASE));
      setStep(0);
      setAck(false);
      notify.success(`Round 2 reset: ${res.entries} entries, ${res.scores} scores and ${res.assignments} assignments removed; ${res.drops} drops back to draft.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rounded-md border border-red-300 bg-white" aria-labelledby="rec-8">
      <header className="flex items-center justify-between gap-3 border-b border-red-200 bg-red-50/60 px-5 py-3">
        <h3 id="rec-8" className="text-[15px] font-semibold text-red-900">
          <span className="mr-1.5 tabular-nums text-red-400">8.</span>Full Round 2 reset
        </h3>
        {avail.ok ? <Badge tone="danger">Destructive</Badge> : <Badge tone="warning">Needs migration</Badge>}
      </header>
      <div className="grid gap-6 px-5 py-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="text-sm">
          <p className="text-zinc-700">
            Returns Round 2 to its starting state in <strong className="font-medium">one database operation</strong> (r2_reset): either everything below is reset, or
            nothing is. Admin only; the database itself checks the confirmation text and refuses once Round 3 has started.
          </p>
          <table className="mt-3 w-full text-[13px]">
            <caption className="sr-only">Records affected</caption>
            <tbody>
              {affected.map(([k, v]) => (
                <tr key={k} className="border-b border-zinc-100 last:border-0">
                  <td className="py-1.5 text-zinc-700">{k}</td>
                  <td className="py-1.5 text-right font-semibold tabular-nums">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[13px] text-zinc-600">
            State fields reset: <code className="font-mono text-[12px]">r2_open → false, r2_deadline → null, r2_frozen → false</code>, projector board cleared if it shows R2.
          </p>
        </div>
        <div className="text-sm">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-zinc-500">Kept</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-700">
            <li>All themes and drops (text and links)</li>
            <li>Teams, accounts, judges and qualification for Round 2</li>
            <li>Round 1 and Round 3 data, the shared timer and other event settings</li>
            <li>The audit log, permanently; every deleted row is recorded in it</li>
          </ul>
          <div className="mt-4">
            <Button variant="danger" disabled={!avail.ok} onClick={() => (setError(null), setStep(1))}>
              Reset Round 2…
            </Button>
            {!avail.ok && <p className="mt-2 text-[13px] text-zinc-600">{avail.why}</p>}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={step === 1}
        title="Reset Round 2? (step 1 of 2)"
        confirmLabel="Continue"
        confirmVariant="danger"
        requireText={RESET_PHRASE}
        onConfirm={() => setStep(2)}
        onClose={() => step === 1 && setStep(0)}
      >
        <p>
          This permanently removes {d.entries.length} entries, {d.scores.length} score sheets and {d.assignments.length} assignments, returns {released} drops to draft
          {r3 ? ` and moves ${r3} Round 3 qualifiers back to Round 2` : ""}, and closes Round 2.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={step === 2}
        title="Final confirmation (step 2 of 2)"
        confirmLabel="Reset Round 2 now"
        confirmVariant="danger"
        busy={busy}
        error={error}
        confirmDisabled={!ack}
        onConfirm={() => void run()}
        onClose={() => {
          if (!busy) {
            setStep(0);
            setAck(false);
          }
        }}
      >
        <p>There is no undo from this page. Teams will see the waiting screen; judges will see no teams to score.</p>
        <label className="flex items-start gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-900">
          <input type="checkbox" className="mt-0.5" checked={ack} onChange={(e) => setAck(e.target.checked)} />I am authorized to reset Round 2 and understand what will be removed.
        </label>
      </ConfirmDialog>
    </section>
  );
}
