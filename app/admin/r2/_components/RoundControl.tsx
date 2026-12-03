"use client";

import { useState, type ReactNode } from "react";
import { r2 } from "@/app/_r2/api";
import { Badge } from "@/app/_r2/ui/Badge";
import { Panel } from "@/app/_r2/ui/States";
import { inputClass, controlHeight } from "@/app/_r2/ui/Field";
import { cx, focusRing } from "@/app/_r2/ui/cx";
import { fmtCountdown, fmtDuration, fmtTime } from "@/app/_r2/time";
import type { AdminData } from "./useAdminData";
import type { SectionId } from "./AdminR2";
import { ActionButton, TimeChange } from "./ActionButton";
import { allowed, readiness, type Phase } from "./phase";

const at = (ms: number) => fmtTime(new Date(ms).toISOString());

export function MinutesInput({ id, label, value, onChange, min = 1, max = 600 }: { id: string; label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-[13px] text-zinc-700">
      {label}
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        className={cx(inputClass, controlHeight, "w-20 tabular-nums")}
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => onChange(Math.trunc(Number(e.target.value)))}
      />
      min
    </label>
  );
}

export function RoundControl({
  data: d,
  eventNow,
  serverNow,
  phase,
  refresh,
  go,
}: {
  data: AdminData;
  eventNow: number;
  /** Server clock now (not stopped by a pause). */
  serverNow: number;
  phase: Phase;
  refresh: () => Promise<void>;
  go: (id: SectionId) => void;
}) {
  const [minutes, setMinutes] = useState(90);
  const [extra, setExtra] = useState(10);
  const ev = d.event;
  const deadline = ev.r2_deadline ? new Date(ev.r2_deadline).getTime() : null;
  const checks = readiness(d);
  const p = phase.id;
  const a = (x: Parameters<typeof allowed>[0]) => allowed(x, p);
  const after = async <T,>(fn: () => Promise<T>) => {
    const out = await fn();
    await refresh();
    return out;
  };
  const minutesOk = Number.isInteger(minutes) && minutes >= 1 && minutes <= 600;
  const extraOk = Number.isInteger(extra) && extra !== 0 && extra >= -120 && extra <= 240;
  const newDeadline = deadline !== null ? (extra > 0 ? Math.max(deadline, eventNow) : deadline) + extra * 60_000 : null;
  const pending = d.drops.filter((x) => x.release_at && new Date(x.release_at).getTime() > eventNow).length;

  return (
    <div className="space-y-5">
      <Panel title="1 · Prepare Round 2" description="Blocking items must be done before Start is offered. The others are warnings.">
        <ul className="grid gap-px bg-zinc-100 sm:grid-cols-2 xl:grid-cols-3">
          {checks.map((c) => (
            <li key={c.id} className="flex items-start gap-3 bg-white px-4 py-3">
              <span
                className={cx("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold", c.ok ? "bg-emerald-600 text-white" : c.blocking ? "bg-red-600 text-white" : "bg-amber-400 text-amber-950")}
                aria-hidden
              >
                {c.ok ? "✓" : "!"}
              </span>
              <div className="min-w-0 text-sm">
                <p className="font-medium text-zinc-900">{c.label}</p>
                <p className="text-[13px] text-zinc-500">
                  {c.detail}
                  {!c.ok && c.blocking && " · required"}
                </p>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-4 border-t border-zinc-200 px-4 py-2.5 text-[13px]">
          <Link onClick={() => go("themes")}>Themes</Link>
          <Link onClick={() => go("drops")}>Drops and schedule</Link>
          <Link onClick={() => go("judges")}>Judge assignments</Link>
        </div>
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Step n={2} title="Start Round 2" state={p === "setup" || p === "ready" ? "now" : "done"}>
          <p className="text-sm text-zinc-600">
            Opens Round 2 for every qualified team: they see the themes, the drops released so far, and can submit until the deadline.
            The deadline and the shared timer are set from the <strong className="font-medium text-zinc-800">server clock</strong>.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <MinutesInput id="start-minutes" label="Length" value={minutes} onChange={setMinutes} />
            <ActionButton
              label="Start Round 2"
              variant="primary"
              disabled={!a("start").ok || !minutesOk}
              disabledReason={!a("start").ok ? a("start").why : "Enter 1–600 minutes."}
              title="Start Round 2?"
              confirmLabel={`Start for ${minutes} minutes`}
              body={
                <>
                  <p>Round 2 opens for {d.teams.length} teams now. The deadline will be:</p>
                  <TimeChange from="Not set" to={eventNow ? at(eventNow + minutes * 60_000) : "—"} />
                  <p>The shared timer on team screens shows the same deadline. {d.control ? "A second start is refused by the database." : "Starting again later resets the countdown, so use Extend instead."}</p>
                </>
              }
              onRun={() => after(() => r2().startRound(minutes, false))}
              success="Round 2 started."
            />
          </div>
        </Step>

        <Step n={3} title="Run the round" state={p === "live" || p === "paused" || p === "overtime" ? "now" : p === "setup" || p === "ready" ? "todo" : "done"}>
          <div className="flex flex-wrap items-start gap-3">
            {p === "paused" ? (
              <ActionButton
                label="Resume"
                variant="primary"
                disabled={!a("resume").ok}
                disabledReason={a("resume").why}
                title="Resume the event?"
                confirmLabel="Resume"
                body={
                  <>
                    <p>
                      The event has been paused for {ev.paused_at ? fmtDuration(serverNow - new Date(ev.paused_at).getTime()) : "—"}. Resuming moves the deadline,
                      the shared timer and {pending} scheduled drops later by the pause length, so teams lose no time.
                    </p>
                    {deadline !== null && ev.paused_at && (
                      <TimeChange from={at(deadline)} to={at(deadline + (serverNow - new Date(ev.paused_at).getTime()))} />
                    )}
                  </>
                }
                onRun={async () => {
                  const s = await after(() => r2().resumeEvent());
                  return `Resumed. Deadlines moved by ${fmtDuration(s * 1000)}.`;
                }}
              />
            ) : (
              <ActionButton
                label="Pause"
                disabled={!a("pause").ok}
                disabledReason={a("pause").why}
                title="Pause the event?"
                confirmLabel="Pause now"
                body={
                  <>
                    <p>
                      Stops the event clock for every round at {eventNow ? at(eventNow) : "now"}. Team timers show PAUSED, no new drops release, and on Resume the deadline and
                      scheduled drops move later by the pause length.
                    </p>
                  </>
                }
                onRun={() => after(() => r2().pauseEvent())}
                success="Event paused."
              />
            )}
          </div>
          <div className="mt-4 rounded-md border border-zinc-200 bg-zinc-50 p-3">
            <p className="text-sm font-medium text-zinc-900">Extend or shorten the time</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {[5, 10, 15].map((m) => (
                <button key={m} type="button" onClick={() => setExtra(m)} className={cx("h-8 rounded-md border px-2.5 text-[13px] font-medium", focusRing, extra === m ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white hover:bg-zinc-50")}>
                  +{m}
                </button>
              ))}
              <MinutesInput id="extend-minutes" label="or" value={extra} onChange={setExtra} min={-120} max={240} />
              <ActionButton
                label="Change deadline"
                disabled={!a("extend").ok || !extraOk}
                disabledReason={!a("extend").ok ? a("extend").why : "Between −120 and 240 minutes, not 0."}
                title={extra > 0 ? `Extend Round 2 by ${extra} minutes?` : `Shorten Round 2 by ${-extra} minutes?`}
                confirmLabel={extra > 0 ? `Extend by ${extra} min` : `Shorten by ${-extra} min`}
                body={
                  <>
                    <p>The submission deadline and the shared timer move:</p>
                    {deadline !== null && newDeadline !== null && <TimeChange from={at(deadline)} to={at(newDeadline)} />}
                    {deadline !== null && eventNow > deadline && extra > 0 && <p>The deadline has already passed, so the extension counts from now and reopens submissions.</p>}
                    {!d.control && <p className="text-amber-800">Migration 001 isn&apos;t installed, so this uses round_open and is accurate to the nearest minute.</p>}
                  </>
                }
                onRun={() => after(() => r2().extendRound(extra))}
                success={extra > 0 ? `Deadline extended by ${extra} minutes.` : `Deadline brought forward by ${-extra} minutes.`}
              />
            </div>
            {deadline !== null && eventNow > 0 && (
              <p className="mt-2 text-[13px] text-zinc-600 tabular-nums">
                Current deadline {at(deadline)} · {eventNow > deadline ? "passed" : `${fmtCountdown(deadline - eventNow)} left`}
              </p>
            )}
          </div>
        </Step>

        <Step n={4} title="Close submissions" state={p === "closed" || p === "frozen" || p === "final" ? "done" : p === "overtime" ? "now" : "todo"}>
          <p className="text-sm text-zinc-600">Teams can no longer choose a theme or submit. Drops stay visible. Judges keep scoring. Staff can still record an offline submission.</p>
          <div className="mt-3">
            <ActionButton
              label="Close Round 2"
              variant={p === "overtime" ? "primary" : "secondary"}
              disabled={!a("close").ok}
              disabledReason={a("close").why}
              title="Close Round 2 submissions?"
              confirmLabel="Close submissions"
              body={
                <>
                  <p>
                    Submissions close at {eventNow ? at(eventNow) : "now"}
                    {deadline !== null && eventNow < deadline ? `, ${fmtCountdown(deadline - eventNow)} before the deadline` : ""}. {d.teams.length - d.entries.filter((e) => e.submitted_at).length} teams have not submitted.
                  </p>
                  <p>Reopen later from the Recovery centre if needed.</p>
                </>
              }
              onRun={() => after(() => r2().closeRound())}
              success="Round 2 closed. Judging continues."
            />
          </div>
        </Step>

        <Step n={5} title="Freeze scoring and finalize" state={p === "final" ? "done" : p === "closed" || p === "frozen" ? "now" : "todo"}>
          <p className="text-sm text-zinc-600">Freezing makes every score read-only. Finalizing checks every submitted team has a score, freezes and qualifies the top {ev.r2_qualify_n}.</p>
          <div className="mt-3 flex flex-wrap items-start gap-3">
            {ev.r2_frozen ? (
              <ActionButton
                label="Reopen judging"
                disabled={!a("unfreeze").ok}
                disabledReason={a("unfreeze").why}
                title="Reopen judging?"
                confirmLabel="Reopen judging"
                body={<p>Judges can change scores again. Round 3 qualifiers stay as they are until results are finalized again.</p>}
                onRun={() => after(() => r2().setScoringFrozen(false))}
                success="Judging reopened."
              />
            ) : (
              <ActionButton
                label="Freeze scoring"
                disabled={!a("freeze").ok}
                disabledReason={a("freeze").why}
                title="Freeze Round 2 scoring?"
                confirmLabel="Freeze scoring"
                body={<p>Every score becomes read-only for judges. Teams can’t submit while frozen either. You can reopen judging from here or the Recovery centre.</p>}
                onRun={() => after(() => r2().setScoringFrozen(true))}
                success="Scoring frozen."
              />
            )}
            <button type="button" onClick={() => go("results")} className={cx("h-9 rounded-md px-3 text-sm font-medium text-blue-700 hover:bg-blue-50", focusRing)}>
              Review results and finalize →
            </button>
          </div>
        </Step>
      </div>
    </div>
  );
}

function Step({ n, title, state, children }: { n: number; title: string; state: "todo" | "now" | "done"; children: ReactNode }) {
  return (
    <section className={cx("rounded-md border bg-white", state === "now" ? "border-zinc-900 ring-1 ring-zinc-900" : "border-zinc-200")}>
      <header className="flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3">
        <h3 className="text-[15px] font-semibold">
          {n} · {title}
        </h3>
        {state === "now" ? <Badge tone="info">Current step</Badge> : state === "done" ? <Badge tone="success">Done</Badge> : <Badge tone="neutral">Later</Badge>}
      </header>
      <div className="px-4 py-4">{children}</div>
    </section>
  );
}

function Link({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cx("rounded font-medium text-blue-700 hover:underline", focusRing)}>
      {children} →
    </button>
  );
}
