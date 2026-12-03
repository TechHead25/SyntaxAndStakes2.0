"use client";

import { useEffect, useRef } from "react";
import { useTeamState } from "@/app/_r2/m2";
import { useNow, useServerOffset } from "@/app/_r2/hooks";
import { playChime } from "@/app/_r2/chime";
import { eventNowMs, fmtTime } from "@/app/_r2/time";
import { Button } from "@/app/_r2/ui/Button";
import { ErrorState, Loading, StaleNotice } from "@/app/_r2/ui/States";
import { SESSION_EXPIRED } from "@/app/_r2/api";
import type { TeamState } from "@/app/_r2/types";
import { phaseOf, submitStateOf } from "./phase";
import { TeamBar } from "./TeamBar";
import { StepStrip } from "./StepStrip";
import { ThankYouScreen, WaitingScreen } from "./StatusScreens";
import { ThemePicker } from "./ThemePicker";
import { DropsFeed } from "./DropsFeed";
import { SubmitPanel } from "./SubmitPanel";

export function TeamPortal() {
  const { data, error, refresh } = useTeamState();
  const offset = useServerOffset(data?.server_now);
  const now = useNow(1000);
  useNewDropAlert(data);

  if (!data) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        {error === SESSION_EXPIRED ? (
          <ErrorState message={error} />
        ) : error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-5 py-4 text-[15px] text-red-800" role="alert">
            <p className="font-semibold">Can’t reach the event server</p>
            <p className="mt-1">{error}</p>
            <p className="mt-1 text-sm">Retrying every few seconds. Check the Wi-Fi if this doesn’t clear.</p>
            <Button className="mt-3" size="sm" onClick={() => void refresh()}>
              Try now
            </Button>
          </div>
        ) : (
          <Loading label="Loading your team…" />
        )}
      </main>
    );
  }

  const eventNow = now ? eventNowMs(now, offset, data.event.paused_at) : 0;
  const deadline = data.event.r2_deadline;
  const deadlinePassed = !!deadline && eventNow > 0 && eventNow > new Date(deadline).getTime();
  const phase = phaseOf(data, deadlinePassed);
  const submitState = submitStateOf(data, deadlinePassed);
  const themeDescription = data.r2.themes.find((t) => t.id === data.r2.entry?.theme_id)?.description;

  return (
    <div className="flex-1 bg-zinc-50 pb-24 text-zinc-900">
      <TeamBar state={data} deadlinePassed={deadlinePassed} />
      <StaleNotice error={error} />
      {data.event.paused_at && (
        <div className="border-b border-amber-300 bg-amber-50" role="status">
          <p className="mx-auto max-w-[1200px] px-4 py-2.5 text-[15px] text-amber-900 sm:px-6">
            <strong className="font-semibold">The event is paused</strong> (since {fmtTime(data.event.paused_at)}). Timers are stopped. Keep
            working; the deadline moves when the event resumes.
          </p>
        </div>
      )}

      <main className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6">
        {phase === "waiting" && <WaitingScreen state={data} />}
        {phase === "not-qualified" && <ThankYouScreen state={data} />}

        {(phase === "choose" || phase === "workspace") && (
          <div className="space-y-6">
            <StepStrip state={data} closed={submitState !== "open"} />

            {phase === "choose" ? (
              <ThemePicker themes={data.r2.themes} onChosen={refresh} />
            ) : (
              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
                <aside className="space-y-4 lg:sticky lg:top-4 lg:order-2">
                  <section className="rounded-md border border-zinc-200 bg-white px-5 py-4" aria-label="Your theme">
                    <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Your theme</p>
                    <p className="mt-1 text-lg font-semibold leading-snug text-zinc-900">
                      {data.r2.entry?.theme_title ?? <span className="text-zinc-500">No theme chosen</span>}
                    </p>
                    {themeDescription && <p className="mt-1 text-sm leading-relaxed text-zinc-600">{themeDescription}</p>}
                  </section>
                  {data.r2.entry?.theme_id == null && submitState === "open" && data.event.r2_themes_open === false && (
                    <p className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
                      Theme selection is closed and your team has no theme, so you can’t update your link. Ask an organiser: they can reopen selection for your team.
                    </p>
                  )}
                  {data.r2.entry?.theme_id != null || data.r2.entry?.submitted_at ? (
                    <SubmitPanel entry={data.r2.entry} submitState={submitState} deadline={deadline} onSubmitted={refresh} />
                  ) : submitState === "open" ? null : (
                    <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                      Your team didn’t choose a theme before Round 2 closed.
                    </p>
                  )}
                </aside>
                <div className="lg:order-1">
                  <DropsFeed state={data} eventNow={eventNow} />
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

/** Plays a chime and marks the tab title when a drop arrives (not on first load). */
function useNewDropAlert(data: TeamState | null) {
  const seen = useRef<Set<number> | null>(null);
  const baseTitle = useRef<string | null>(null);

  useEffect(() => {
    if (!data) return;
    const ids = data.r2.drops.map((d) => d.id);
    if (seen.current === null) {
      seen.current = new Set(ids);
      return;
    }
    const fresh = ids.filter((id) => !seen.current!.has(id));
    // Track only what is on screen now, so a drop the admin resets and
    // releases again alerts the team a second time.
    seen.current = new Set(ids);
    if (fresh.length === 0) return;
    playChime();
    if (document.hidden) {
      baseTitle.current ??= document.title;
      document.title = `New drop · ${baseTitle.current}`;
    }
  }, [data]);

  useEffect(() => {
    const restore = () => {
      if (!document.hidden && baseTitle.current !== null) {
        document.title = baseTitle.current;
        baseTitle.current = null;
      }
    };
    document.addEventListener("visibilitychange", restore);
    return () => document.removeEventListener("visibilitychange", restore);
  }, []);
}
