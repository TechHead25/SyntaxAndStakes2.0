"use client";

import { useSyncExternalStore } from "react";
import { SharedTimer } from "@/app/_r2/m2";
import { soundEnabled, subscribeSound, toggleSound } from "@/app/_r2/chime";
import { Badge } from "@/app/_r2/ui/Badge";
import { cx, focusRing } from "@/app/_r2/ui/cx";
import { fmtTimeShort } from "@/app/_r2/time";
import type { TeamState } from "@/app/_r2/types";

export function TeamBar({ state, deadlinePassed }: { state: TeamState; deadlinePassed: boolean }) {
  const { team, event: ev, timer } = state;
  const sound = useSyncExternalStore(subscribeSound, soundEnabled, () => true);

  const status = ev.paused_at ? (
    <Badge tone="warning" dot>
      Paused
    </Badge>
  ) : ev.r2_open && !deadlinePassed && !ev.r2_frozen ? (
    <Badge tone="success" dot>
      Live
    </Badge>
  ) : ev.r2_open || ev.r2_frozen ? (
    <Badge tone="danger" dot>
      Submissions closed
    </Badge>
  ) : (
    <Badge tone="neutral" dot>
      Not live
    </Badge>
  );

  return (
    <header className="border-b border-zinc-200 bg-white">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Round 2 · Build Under Chaos
          </p>
          <h1 className="mt-1 flex min-w-0 items-baseline gap-2.5 text-xl font-semibold leading-tight text-zinc-900 sm:text-2xl">
            <span className="rounded bg-zinc-900 px-2 py-0.5 text-base font-semibold tabular-nums text-white sm:text-lg">{team.code}</span>
            <span className="truncate">{team.name}</span>
          </h1>
        </div>
        <div className="flex items-center gap-6">
          <div className="flex flex-col items-end gap-1.5 text-right">
            {status}
            {ev.r2_deadline && (ev.r2_open || ev.r2_frozen) && (
              <p className="text-[13px] tabular-nums text-zinc-600">
                {deadlinePassed ? "Closed at" : "Submissions close"}{" "}
                <span className="font-semibold text-zinc-900">{fmtTimeShort(ev.r2_deadline)}</span>
              </p>
            )}
          </div>
          <div className="min-w-[120px] text-right">
            <SharedTimer endsAt={timer.ends_at} pausedAt={timer.paused_at} label={timer.label} serverNow={state.server_now} />
          </div>
          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={sound}
            title="Play a short sound when a new drop arrives"
            className={cx(
              "hidden h-8 items-center gap-1.5 rounded-md border border-zinc-300 px-2.5 text-[13px] text-zinc-700 hover:bg-zinc-50 cursor-pointer sm:inline-flex",
              focusRing,
            )}
          >
            <SpeakerIcon on={sound} />
            Sound {sound ? "on" : "off"}
          </button>
        </div>
      </div>
    </header>
  );
}

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M2 6h2.5L8 3v10L4.5 10H2z" fill="currentColor" />
      {on ? (
        <path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.5 6.5 0 0 1 0 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      ) : (
        <path d="M10.5 6l4 4m0-4l-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      )}
    </svg>
  );
}
