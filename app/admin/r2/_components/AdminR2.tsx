"use client";

import { useEffect, useState } from "react";
import { ErrorState, Loading, StaleNotice } from "@/app/_r2/ui/States";
import { Badge } from "@/app/_r2/ui/Badge";
import { cx, focusRing } from "@/app/_r2/ui/cx";
import { useNow } from "@/app/_r2/hooks";
import { eventNowMs, fmtCountdown, fmtTimeShort } from "@/app/_r2/time";
import { useAdminData, type AdminData } from "./useAdminData";
import { StatusStrip } from "./StatusStrip";
import { computePhase, warnings } from "./phase";
import { OverviewSection } from "./OverviewSection";
import { RoundControl } from "./RoundControl";
import { ThemeSelection } from "./ThemeSelection";
import { ThemesTab } from "./ThemesTab";
import { DropsTab } from "./DropsTab";
import { SubmissionsTab } from "./SubmissionsTab";
import { JudgeRoster } from "./JudgeRoster";
import { JudgesTab } from "./JudgesTab";
import { ResultsTab } from "./ResultsTab";
import { RecoveryCentre } from "./RecoveryCentre";
import { releasedCount } from "./util";

export type SectionId = "overview" | "control" | "themes" | "drops" | "teams" | "judges" | "results" | "recovery";

const SECTIONS: { id: SectionId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "control", label: "Round control" },
  { id: "themes", label: "Themes" },
  { id: "drops", label: "Drops" },
  { id: "teams", label: "Teams" },
  { id: "judges", label: "Judges" },
  { id: "results", label: "Results" },
  { id: "recovery", label: "Recovery centre" },
];

function readHash(): SectionId {
  if (typeof window === "undefined") return "overview";
  const h = window.location.hash.replace("#", "") as SectionId;
  return SECTIONS.some((s) => s.id === h) ? h : "overview";
}

export function AdminR2() {
  const q = useAdminData();
  const [section, setSection] = useState<SectionId>("overview");
  const now = useNow(1000);
  const d = q.data;

  useEffect(() => {
    const sync = () => setSection(readHash());
    const t = setTimeout(sync, 0);
    window.addEventListener("hashchange", sync);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  const go = (id: SectionId) => {
    setSection(id);
    if (window.location.hash !== `#${id}`) history.replaceState(null, "", `#${id}`);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="flex-1 bg-zinc-100/70 pb-24 text-zinc-900">
      <StaleNotice error={d ? q.error : null} />
      {!d ? (
        <div className="mx-auto max-w-xl px-6 py-16">
          {q.error ? <ErrorState message={q.error} onRetry={() => void q.refresh()} /> : <Loading label="Loading Round 2…" />}
        </div>
      ) : (
        <Console data={d} now={now} section={section} go={go} refresh={q.refresh} />
      )}
    </div>
  );
}

function Console({
  data: d,
  now,
  section,
  go,
  refresh,
}: {
  data: AdminData;
  now: number;
  section: SectionId;
  go: (id: SectionId) => void;
  refresh: () => Promise<void>;
}) {
  const eventNow = now ? eventNowMs(now, d.offset, d.event.paused_at) : 0;
  const phase = computePhase(d, eventNow);
  const warn = warnings(d, eventNow, phase.id);
  const submitted = d.entries.filter((e) => e.submitted_at && d.teams.some((t) => t.id === e.team_id)).length;
  const scoredTeams = new Set(d.scores.map((s) => s.team_id)).size;
  const deadline = d.event.r2_deadline ? new Date(d.event.r2_deadline).getTime() : null;
  const counts: Partial<Record<SectionId, string>> = {
    themes: String(d.themes.length),
    drops: `${eventNow ? releasedCount(d.drops, eventNow) : 0}/${d.drops.length}`,
    teams: `${submitted}/${d.teams.length}`,
    judges: String(d.judges.length),
    overview: warn.some((w) => w.tone === "danger") ? "!" : undefined,
  };

  return (
    <div className="mx-auto max-w-[1500px] px-4 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-4 pt-6">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Round 2 · Build Under Chaos</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-[22px] font-semibold leading-tight">Control centre</h1>
            <Badge tone={phase.tone} dot className="text-[13px]">
              {phase.label}
            </Badge>
          </div>
        </div>
        <div className="flex items-center gap-5">
          {deadline !== null && eventNow > 0 && (
            <div className="text-right" aria-live="off">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                {eventNow > deadline ? "Deadline passed" : d.event.paused_at ? "Paused · time left" : "Time left"}
              </p>
              <p className={cx("font-mono text-[26px] font-semibold leading-none tabular-nums", eventNow > deadline ? "text-red-700" : "text-zinc-900")}>
                {eventNow > deadline ? fmtTimeShort(d.event.r2_deadline) : fmtCountdown(deadline - eventNow)}
              </p>
            </div>
          )}
          <Badge tone={d.control ? "success" : "neutral"} className="hidden md:inline-flex">
            {d.control ? "Recovery functions installed" : "Migration 001 not installed"}
          </Badge>
        </div>
      </header>

      <StatusStrip data={d} eventNow={eventNow} submitted={submitted} scoredTeams={scoredTeams} />

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[208px_minmax(0,1fr)]">
        <nav aria-label="Round 2 sections" className="-mx-4 overflow-x-auto px-4 lg:sticky lg:top-4 lg:mx-0 lg:overflow-visible lg:px-0">
          <ul className="flex gap-1 lg:flex-col">
            {SECTIONS.map((s) => {
              const active = s.id === section;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => go(s.id)}
                    className={cx(
                      "flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm font-medium transition-colors",
                      focusRing,
                      active ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-white hover:text-zinc-900",
                      s.id === "recovery" && !active && "text-red-800",
                    )}
                  >
                    {s.label}
                    {counts[s.id] && (
                      <span
                        className={cx(
                          "rounded px-1.5 text-[11px] tabular-nums",
                          counts[s.id] === "!" ? "bg-red-600 text-white" : active ? "bg-white/15 text-white" : "bg-zinc-200 text-zinc-700",
                        )}
                      >
                        {counts[s.id]}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <main className="min-w-0" aria-labelledby={`section-${section}`}>
          <h2 id={`section-${section}`} className="sr-only">
            {SECTIONS.find((s) => s.id === section)?.label}
          </h2>
          {section === "overview" && <OverviewSection data={d} eventNow={eventNow} phase={phase} warnings={warn} go={go} />}
          {section === "control" && <RoundControl data={d} eventNow={eventNow} serverNow={now + d.offset} phase={phase} refresh={refresh} go={go} />}
          {section === "themes" && (
            <div className="space-y-5">
              <ThemeSelection data={d} phase={phase} refresh={refresh} go={go} />
              <ThemesTab data={d} refresh={refresh} />
            </div>
          )}
          {section === "drops" && <DropsTab data={d} eventNow={eventNow} refresh={refresh} />}
          {section === "teams" && <SubmissionsTab data={d} refresh={refresh} />}
          {section === "judges" && (
            <div className="space-y-5">
              <JudgeRoster data={d} />
              <JudgesTab data={d} refresh={refresh} />
            </div>
          )}
          {section === "results" && <ResultsTab data={d} refresh={refresh} />}
          {section === "recovery" && <RecoveryCentre data={d} eventNow={eventNow} phase={phase} refresh={refresh} go={go} />}
        </main>
      </div>
    </div>
  );
}
