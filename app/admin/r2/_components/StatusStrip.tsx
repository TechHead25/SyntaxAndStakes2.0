"use client";

import type { ReactNode } from "react";
import { Badge } from "@/app/_r2/ui/Badge";
import { cx } from "@/app/_r2/ui/cx";
import { fmtCountdown, fmtTime, fmtTimeShort } from "@/app/_r2/time";
import type { AdminData } from "./useAdminData";
import { nextDrop, releasedCount } from "./util";

function Cell({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx("min-w-0 px-4 py-3", className)}>
      <dt className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{label}</dt>
      <dd className="mt-1 truncate text-[15px] font-semibold tabular-nums text-zinc-900">{children}</dd>
    </div>
  );
}

export function StatusStrip({
  data,
  eventNow,
  submitted,
  scoredTeams,
}: {
  data: AdminData;
  eventNow: number;
  submitted: number;
  scoredTeams: number;
}) {
  const ev = data.event;
  const deadline = ev.r2_deadline ? new Date(ev.r2_deadline).getTime() : null;
  const next = eventNow ? nextDrop(data.drops, eventNow) : null;
  const released = eventNow ? releasedCount(data.drops, eventNow) : 0;

  return (
    <div className="space-y-3">
      {ev.paused_at && (
        <div className="flex items-center gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900" role="status">
          <Badge tone="warning" dot>
            Paused
          </Badge>
          The event was paused at {fmtTime(ev.paused_at)}. Drop releases and the deadline are on hold and shift when it resumes.
        </div>
      )}
      <dl className="grid grid-cols-2 divide-zinc-200 rounded-md border border-zinc-200 bg-white sm:grid-cols-3 lg:grid-cols-6 lg:divide-x">
        <Cell label="Round 2">
          {ev.r2_open ? (
            <Badge tone="success" dot>
              Open
            </Badge>
          ) : (
            <Badge tone="neutral" dot>
              Closed
            </Badge>
          )}
          {ev.r2_frozen && (
            <Badge tone="danger" className="ml-1.5">
              Frozen
            </Badge>
          )}
        </Cell>
        <Cell label="Deadline">
          {deadline === null ? (
            <span className="text-zinc-500">Not set</span>
          ) : eventNow && eventNow > deadline ? (
            <span className="text-red-700">Passed · {fmtTimeShort(ev.r2_deadline)}</span>
          ) : (
            <>
              {fmtTimeShort(ev.r2_deadline)}
              {eventNow > 0 && <span className="ml-2 font-normal text-zinc-500">{fmtCountdown(deadline - eventNow)} left</span>}
            </>
          )}
        </Cell>
        <Cell label="Drops released">
          {released}
          <span className="font-normal text-zinc-500"> / {data.drops.length}</span>
        </Cell>
        <Cell label="Next drop">
          {next ? (
            <>
              Drop {next.id}
              <span className="ml-2 font-normal text-zinc-500">
                {fmtTimeShort(next.release_at)} · in {fmtCountdown(new Date(next.release_at!).getTime() - eventNow)}
              </span>
            </>
          ) : (
            <span className="font-normal text-zinc-500">{released > 0 && released === data.drops.length ? "All released" : "None scheduled"}</span>
          )}
        </Cell>
        <Cell label="Submitted">
          {submitted}
          <span className="font-normal text-zinc-500"> / {data.teams.length} teams</span>
        </Cell>
        <Cell label="Scored">
          {scoredTeams}
          <span className="font-normal text-zinc-500"> / {data.teams.length} teams</span>
        </Cell>
      </dl>
    </div>
  );
}
