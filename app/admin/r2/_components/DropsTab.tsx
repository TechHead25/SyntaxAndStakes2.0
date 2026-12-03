"use client";

import { Fragment, useState } from "react";
import { r2 } from "@/app/_r2/api";
import { notify } from "@/app/_r2/m2";
import { useAction } from "@/app/_r2/hooks";
import { Badge } from "@/app/_r2/ui/Badge";
import { Button } from "@/app/_r2/ui/Button";
import { ConfirmButton } from "@/app/_r2/ui/ConfirmButton";
import { ConfirmDialog } from "@/app/_r2/ui/Dialog";
import { Field, inputClass, controlHeight } from "@/app/_r2/ui/Field";
import { Panel } from "@/app/_r2/ui/States";
import { cx } from "@/app/_r2/ui/cx";
import { table, td, th, thead } from "@/app/_r2/ui/table";
import {
  DEFAULT_DROP_DATE,
  DEFAULT_DROP_INTERVAL,
  DEFAULT_DROP_TIME,
  fmtCountdown,
  fmtDayTime,
  fmtTime,
  fmtTimeShort,
  istToIso,
  isoToIstInputs,
} from "@/app/_r2/time";
import { ActionButton, TimeChange } from "./ActionButton";
import type { Drop, DropContent } from "@/app/_r2/types";
import type { AdminData } from "./useAdminData";
import { dropStatus, isHttpUrl, nextDrop } from "./util";

const DROP_IDS = [1, 2, 3, 4, 5, 6, 7, 8];

export function DropsTab({ data, eventNow, refresh }: { data: AdminData; eventNow: number; refresh: () => Promise<void> }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [resetting, setResetting] = useState<{ drop: Drop; released: boolean } | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const { busy, run } = useAction();
  const byId = new Map(data.drops.map((d) => [d.id, d]));
  const next = eventNow ? nextDrop(data.drops, eventNow) : null;

  const release = (id: number) =>
    run(`release-${id}`, async () => {
      const at = await r2().releaseNow(id);
      await refresh();
      notify.success(`Drop ${id} released at ${fmtTime(at)}`);
    }, notify.error);

  const reset = () => {
    if (!resetting) return;
    const { drop, released } = resetting;
    setResetError(null);
    return run("reset", async () => {
      await r2().resetDrop(drop.id);
      await refresh();
      setResetting(null);
      notify.success(released ? `Drop ${drop.id} reset to draft. Teams no longer see it.` : `Drop ${drop.id} removed from the schedule`);
    }, (msg) => setResetError(msg));
  };

  return (
    <div className="space-y-5">
      <ScheduleBar data={data} eventNow={eventNow} refresh={refresh} />

      <Panel
        title="Global drop sequence"
        description="One shared sequence of eight drops for the whole round. Every Round 2 team receives each drop at the same moment, whatever theme it chose."
        actions={
          next ? (
            <p className="text-sm tabular-nums text-zinc-700">
              Next: <span className="font-semibold text-zinc-900">Drop {next.id}</span> at {fmtTime(next.release_at)}
              <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 font-semibold text-blue-800">
                in {fmtCountdown(new Date(next.release_at!).getTime() - eventNow)}
              </span>
            </p>
          ) : null
        }
      >
        <div className="overflow-x-auto">
          <table className={table}>
            <thead className={thead}>
              <tr>
                <th className={cx(th, "w-12")}>#</th>
                <th className={th}>Drop</th>
                <th className={cx(th, "w-40")}>Status</th>
                <th className={cx(th, "w-44")}>Release</th>
                <th className={cx(th, "w-[280px] text-right")}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {DROP_IDS.map((id) => {
                const d = byId.get(id);
                const status = d && eventNow ? dropStatus(d, eventNow) : d ? "unscheduled" : null;
                const isEditing = editing === id;
                return (
                  <Fragment key={id}>
                    <tr className={cx(isEditing && "bg-zinc-50", !d && "text-zinc-400")}>
                      <td className={cx(td, "font-semibold tabular-nums text-zinc-500")}>{id}</td>
                      <td className={cx(td, "max-w-0")}>
                        {d ? (
                          <div className="min-w-0 py-1.5">
                            <p className="truncate font-medium text-zinc-900">{d.title}</p>
                            <p className="truncate text-[13px] text-zinc-500">
                              {d.body || <span className="italic">No description</span>}
                              {d.asset_url && (
                                <>
                                  {" · "}
                                  <a href={d.asset_url} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">
                                    Asset ↗
                                  </a>
                                </>
                              )}
                            </p>
                          </div>
                        ) : (
                          <span className="italic">Not created</span>
                        )}
                      </td>
                      <td className={td}>
                        {status === "released" && (
                          <Badge tone="success" dot>
                            Released
                          </Badge>
                        )}
                        {status === "scheduled" && (
                          <Badge tone="info" dot>
                            Scheduled
                          </Badge>
                        )}
                        {status === "unscheduled" && (
                          <Badge tone="neutral" dot>
                            Not scheduled
                          </Badge>
                        )}
                      </td>
                      <td className={cx(td, "tabular-nums")}>
                        {d?.release_at ? (
                          <div className="leading-tight">
                            <div>{fmtTime(d.release_at)}</div>
                            {status === "scheduled" && eventNow > 0 && (
                              <div className="text-xs text-zinc-500">in {fmtCountdown(new Date(d.release_at).getTime() - eventNow)}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className={cx(td, "text-right")}>
                        <div className="flex justify-end gap-1.5">
                          {d ? (
                            <>
                              {status !== "released" && (
                                <ConfirmButton
                                  size="sm"
                                  variant="secondary"
                                  confirmVariant="primary"
                                  confirmLabel={`Release drop ${id} now`}
                                  loading={busy === `release-${id}`}
                                  onConfirm={() => release(id)}
                                >
                                  Release now
                                </ConfirmButton>
                              )}
                              {status !== "released" && <ScheduleOne drop={d} eventNow={eventNow} refresh={refresh} />}
                              {(status === "released" || status === "scheduled") && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={status === "released" ? `Reset drop ${id}` : `Cancel scheduled release of drop ${id}`}
                                  onClick={() => {
                                    setResetError(null);
                                    setResetting({ drop: d, released: status === "released" });
                                  }}
                                >
                                  {status === "released" ? "Reset" : "Cancel"}
                                </Button>
                              )}
                              <Button size="sm" variant="ghost" onClick={() => setEditing(isEditing ? null : id)}>
                                {isEditing ? "Close" : "Edit"}
                              </Button>
                            </>
                          ) : (
                            <Button size="sm" variant="secondary" onClick={() => setEditing(isEditing ? null : id)}>
                              {isEditing ? "Close" : "Create"}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {isEditing && (
                      <tr>
                        <td colSpan={5} className="border-b border-zinc-200 bg-zinc-50 px-3 pb-4 pt-1">
                          <DropEditor
                            id={id}
                            drop={d ?? null}
                            released={status === "released"}
                            onDone={async () => {
                              setEditing(null);
                              await refresh();
                            }}
                            onCancel={() => setEditing(null)}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <ConfirmDialog
        open={resetting !== null}
        title={resetting?.released ? `Reset Drop ${resetting.drop.id} to draft?` : `Remove Drop ${resetting?.drop.id} from the schedule?`}
        confirmLabel={resetting?.released ? "Reset drop" : "Remove from schedule"}
        confirmVariant={resetting?.released ? "danger" : "primary"}
        busy={busy === "reset"}
        error={resetError}
        onConfirm={() => void reset()}
        onClose={() => setResetting(null)}
      >
        {resetting?.released ? (
          <>
            <p>
              <span className="font-medium text-zinc-900">“{resetting.drop.title}”</span> was released at{" "}
              {fmtTime(resetting.drop.release_at)}. Resetting it:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>removes it from every team portal within a few seconds,</li>
              <li>clears its release time, so it becomes a draft again,</li>
              <li>keeps its title, text and asset link, every team submission and every score.</li>
            </ul>
            <p>You can release or schedule it again at any time. The change is recorded in the audit log.</p>
          </>
        ) : (
          <p>
            <span className="font-medium text-zinc-900">“{resetting?.drop.title}”</span> is scheduled for{" "}
            {fmtTime(resetting?.drop.release_at ?? null)}. It will stay a draft until you release or schedule it again.
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}

function ScheduleBar({ data, eventNow, refresh }: { data: AdminData; eventNow: number; refresh: () => Promise<void> }) {
  const [date, setDate] = useState(DEFAULT_DROP_DATE);
  const [time, setTime] = useState(DEFAULT_DROP_TIME);
  const [interval, setIntervalMin] = useState(String(DEFAULT_DROP_INTERVAL));
  const { busy, run } = useAction();

  const intervalN = Number(interval);
  const intervalOk = Number.isInteger(intervalN) && intervalN >= 1 && intervalN <= 120;
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) && intervalOk;
  const startIso = valid ? istToIso(date, time) : null;
  const startMs = startIso ? new Date(startIso).getTime() : 0;

  const pending = eventNow ? data.drops.filter((d) => dropStatus(d, eventNow) !== "released") : [];
  const alreadyScheduled = pending.some((d) => d.release_at);
  const ids = pending.map((d) => d.id);
  const firstId = ids.length ? Math.min(...ids) : null;
  const lastId = ids.length ? Math.max(...ids) : null;
  const at = (id: number) => new Date(startMs + (id - 1) * intervalN * 60_000).toISOString();
  const inPast = valid && eventNow > 0 && startMs < eventNow;

  const schedule = () =>
    run("schedule", async () => {
      const n = await r2().scheduleDrops(startIso!, intervalN);
      await refresh();
      notify.success(`Scheduled ${n} drop${n === 1 ? "" : "s"} from ${fmtDayTime(startIso)}, every ${intervalN} min`);
    }, notify.error);

  const label = `Schedule ${pending.length} drop${pending.length === 1 ? "" : "s"}`;

  return (
    <Panel
      title="Drop schedule"
      description="Drop n releases at start + (n − 1) × interval. Released drops are never moved. Times are IST."
    >
      <div className="flex flex-wrap items-end gap-4 px-4 py-4">
        <Field label="Start date" htmlFor="sched-date">
          <input id="sched-date" type="date" className={cx(inputClass, controlHeight, "w-40")} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Start time (IST)" htmlFor="sched-time">
          <input id="sched-time" type="time" className={cx(inputClass, controlHeight, "w-32")} value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
        <Field label="Interval (minutes)" htmlFor="sched-interval">
          <input
            id="sched-interval"
            type="number"
            min={1}
            max={120}
            inputMode="numeric"
            aria-invalid={!intervalOk}
            className={cx(inputClass, controlHeight, "w-28 tabular-nums")}
            value={interval}
            onChange={(e) => setIntervalMin(e.target.value)}
          />
        </Field>
        <div className="pb-px">
          {alreadyScheduled ? (
            <ConfirmButton
              variant="primary"
              confirmVariant="danger"
              confirmLabel={`Confirm: reschedule ${pending.length}`}
              disabled={!valid || pending.length === 0}
              loading={busy === "schedule"}
              onConfirm={schedule}
            >
              {label}
            </ConfirmButton>
          ) : (
            <Button variant="primary" disabled={!valid || pending.length === 0} loading={busy === "schedule"} onClick={schedule}>
              {label}
            </Button>
          )}
        </div>
        <div className="min-w-[240px] flex-1 pb-1 text-[13px] text-zinc-600">
          {valid && firstId !== null && lastId !== null ? (
            <p className="tabular-nums">
              Drop {firstId} at <span className="font-medium text-zinc-900">{fmtTimeShort(at(firstId))}</span>
              {lastId !== firstId && (
                <>
                  {" "}
                  → Drop {lastId} at <span className="font-medium text-zinc-900">{fmtTimeShort(at(lastId))}</span>
                </>
              )}
              {" "}
              on {fmtDayTime(startIso).split(",")[0]}
            </p>
          ) : pending.length === 0 && data.drops.length > 0 ? (
            <p>Every drop has been released.</p>
          ) : null}
          {!intervalOk && <p className="text-red-700">Interval must be a whole number from 1 to 120.</p>}
        </div>
      </div>
      {(data.drops.length < 8 || inPast) && (
        <div className="space-y-1 border-t border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
          {data.drops.length < 8 && (
            <p>
              Only {data.drops.length} of 8 drops exist. Scheduling covers existing drops only, and teams will see “of{" "}
              {data.drops.length}”. Create the missing drops first.
            </p>
          )}
          {inPast && <p>The start time is in the past. Drops due before now will release as soon as you schedule.</p>}
        </div>
      )}
    </Panel>
  );
}

function DropEditor({
  id,
  drop,
  released,
  onDone,
  onCancel,
}: {
  id: number;
  drop: Drop | null;
  released: boolean;
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(drop?.title ?? "");
  const [body, setBody] = useState(drop?.body ?? "");
  const [asset, setAsset] = useState(drop?.asset_url ?? "");
  const [touched, setTouched] = useState(false);
  const { busy, run } = useAction();

  const titleErr = !title.trim() ? "Enter a title" : null;
  const assetErr = asset.trim() && !isHttpUrl(asset) ? "Must start with http:// or https://" : null;

  const save = async () => {
    setTouched(true);
    if (titleErr || assetErr) return;
    const c: DropContent = { title: title.trim(), body: body.trim(), asset_url: asset.trim() || null };
    await run("save", async () => {
      if (drop) await r2().updateDrop(id, c);
      else await r2().createDrop(id, c);
      await onDone();
      notify.success(drop ? `Drop ${id} saved` : `Drop ${id} created`);
    }, notify.error);
  };

  return (
    <form
      noValidate
      className="grid gap-4 pt-3 md:grid-cols-[1fr_1fr]"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="space-y-4">
        <Field label={`Drop ${id} title`} htmlFor={`drop-${id}-title`} error={touched ? titleErr : null}>
          <input
            id={`drop-${id}-title`}
            className={cx(inputClass, controlHeight)}
            value={title}
            maxLength={120}
            aria-invalid={touched && !!titleErr}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
        </Field>
        <Field
          label="Asset link (optional)"
          htmlFor={`drop-${id}-asset`}
          hint="A Google Drive folder or file teams need for this drop."
          error={touched ? assetErr : null}
        >
          <input
            id={`drop-${id}-asset`}
            type="url"
            className={cx(inputClass, controlHeight)}
            placeholder="https://drive.google.com/…"
            value={asset}
            aria-invalid={touched && !!assetErr}
            onChange={(e) => setAsset(e.target.value)}
          />
        </Field>
      </div>
      <Field label="What teams must build" htmlFor={`drop-${id}-body`} hint="Shown on team portals exactly as written (line breaks kept).">
        <textarea
          id={`drop-${id}-body`}
          rows={6}
          className={cx(inputClass, "py-2 leading-relaxed")}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>
      <div className="flex items-center gap-2 md:col-span-2">
        <Button type="submit" variant="primary" loading={busy === "save"}>
          {drop ? "Save drop" : "Create drop"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        {released && <p className="ml-2 text-[13px] text-amber-800">Already released: teams see changes within a few seconds.</p>}
      </div>
    </form>
  );
}

/** Sets (or changes) one drop's release time, on the server clock in IST. */
function ScheduleOne({ drop, eventNow, refresh }: { drop: Drop; eventNow: number; refresh: () => Promise<void> }) {
  const base = drop.release_at ? new Date(drop.release_at).getTime() : eventNow + 10 * 60_000;
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const iso = date && time ? istToIso(date, time) : null;
  const ms = iso ? new Date(iso).getTime() : null;
  const past = ms !== null && eventNow > 0 && ms <= eventNow;
  return (
    <ActionButton
      size="sm"
      variant="ghost"
      ariaLabel={`Set release time for drop ${drop.id}`}
      label={drop.release_at ? "Reschedule" : "Schedule"}
      onOpen={() => {
        const v = isoToIstInputs(base);
        setDate(v.date);
        setTime(v.time);
      }}
      title={`Release time for Drop ${drop.id}`}
      confirmLabel="Save release time"
      canConfirm={ms !== null && !past}
      body={
        <>
          <p>Every Round 2 team receives “{drop.title}” at this moment. Times are IST, on the server clock.</p>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-[13px]">
              Date
              <input type="date" aria-label="Release date" className={cx(inputClass, controlHeight)} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-[13px]">
              Time (IST)
              <input type="time" aria-label="Release time" className={cx(inputClass, controlHeight)} value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
          </div>
          {ms !== null && <TimeChange from={drop.release_at ? fmtTime(drop.release_at) : "Not scheduled"} to={fmtTime(iso)} />}
          {past && <p className="text-red-700">That time has passed. Use Release now instead.</p>}
        </>
      }
      onRun={async () => {
        await r2().scheduleDrop(drop.id, iso);
        await refresh();
      }}
      success={`Drop ${drop.id} scheduled for ${iso ? fmtTimeShort(iso) : ""}.`}
    />
  );
}
