"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { r2 } from "@/app/_r2/api";
import { notify } from "@/app/_r2/m2";
import { useLeaveWarning } from "@/app/_r2/hooks";
import { blankScore, MAX_TOTAL, sameScore, scoreTotal, validateScore } from "@/app/_r2/score";
import { fmtTime } from "@/app/_r2/time";
import { Button } from "@/app/_r2/ui/Button";
import { ErrorState, Loading, StaleNotice } from "@/app/_r2/ui/States";
import { cx } from "@/app/_r2/ui/cx";
import type { ScoreFields } from "@/app/_r2/types";
import { useJudgeData } from "./useJudgeData";
import { TeamList, type ListItem, type ListView } from "./TeamList";
import { ScoreForm, TeamHeader } from "./ScoreForm";

export function JudgeWorkspace() {
  const q = useJudgeData();
  const [view, setView] = useState<ListView>("assigned");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, ScoreFields>>({});
  const [saving, setSaving] = useState<"save" | "next" | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const d = q.data;

  // Unsaved drafts survive a reload or a dropped connection (this tab only).
  const draftKey = d ? `r2-judge-drafts-${d.userId}` : null;
  const restored = useRef(false);
  useEffect(() => {
    if (!draftKey || restored.current) return;
    restored.current = true;
    try {
      const raw = sessionStorage.getItem(draftKey);
      if (raw) {
        const saved = JSON.parse(raw) as Record<number, ScoreFields>;
        if (Object.keys(saved).length) setTimeout(() => setDrafts((x) => ({ ...saved, ...x })), 0);
      }
    } catch {
      /* ignore unreadable drafts */
    }
  }, [draftKey]);
  useEffect(() => {
    if (!draftKey || !restored.current) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(drafts));
    } catch {
      /* storage full or blocked: drafts stay in memory */
    }
  }, [draftKey, drafts]);

  const savedFor = (teamId: number) => d?.myScores.find((s) => s.team_id === teamId);
  const isDirty = (teamId: number) => {
    const draft = drafts[teamId];
    if (!draft) return false;
    const saved = savedFor(teamId);
    return !sameScore(draft, saved ?? blankScore());
  };
  const anyDirty = Object.keys(drafts).some((k) => isDirty(Number(k)));
  useLeaveWarning(anyDirty);

  if (!d) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16">
        {q.error ? <ErrorState message={q.error} onRetry={() => void q.refresh()} /> : <Loading label="Loading teams…" />}
      </div>
    );
  }

  const themeBy = new Map(d.themes.map((t) => [t.id, t.title]));
  const entryBy = new Map(d.entries.map((e) => [e.team_id, e]));
  const assigned = new Set(d.assignedTeamIds);
  const pool = view === "assigned" ? d.teams.filter((t) => assigned.has(t.id)) : d.teams;
  const needle = query.trim().toLowerCase();
  const items: ListItem[] = pool
    .map((t) => {
      const e = entryBy.get(t.id);
      const saved = savedFor(t.id);
      return {
        team: t,
        theme: e?.theme_id ? (themeBy.get(e.theme_id) ?? null) : null,
        hasSubmission: !!e?.submitted_at,
        savedTotal: saved ? scoreTotal(saved).total : null,
        dirty: isDirty(t.id),
      };
    })
    .filter((it) => !needle || `${it.team.code} ${it.team.name} ${it.theme ?? ""}`.toLowerCase().includes(needle));

  const current =
    d.teams.find((t) => t.id === selectedId) ??
    items.find((i) => i.savedTotal === null)?.team ??
    items[0]?.team ??
    null;
  const frozen = d.event.r2_frozen;
  const isAssigned = current ? assigned.has(current.id) : false;
  // Judges score only their assigned teams here. (The database does not yet
  // enforce this; see db/deferred/r2_assigned_scoring.proposal.sql.)
  const locked = frozen || !d.canScore || !isAssigned;
  const idx = current ? items.findIndex((i) => i.team.id === current.id) : -1;
  const prevItem = idx > 0 ? items[idx - 1] : null;
  // If the open team isn't in this list (e.g. a view-only team), Next starts at the top.
  const nextItem = idx === -1 ? (items[0] ?? null) : idx < items.length - 1 ? items[idx + 1] : null;
  const mine = d.teams.filter((t) => assigned.has(t.id));
  const myScored = new Set(d.myScores.map((x) => x.team_id));
  const completed = mine.filter((t) => myScored.has(t.id)).length;
  const awaiting = mine.filter((t) => !myScored.has(t.id) && !entryBy.get(t.id)?.submitted_at).length;
  const pending = mine.length - completed - awaiting;
  const lastSaved = d.myScores.map((x) => x.updated_at).sort().at(-1) ?? null;
  const saved = current ? savedFor(current.id) : undefined;
  const value: ScoreFields = current ? (drafts[current.id] ?? saved ?? blankScore()) : blankScore();
  const dirty = current ? isDirty(current.id) : false;
  const totals = scoreTotal(value);
  const currentEntry = current ? entryBy.get(current.id) : undefined;
  const currentTheme = currentEntry?.theme_id ? (themeBy.get(currentEntry.theme_id) ?? null) : null;

  const save = async (andNext: boolean) => {
    if (!current || saving) return; // one save at a time: no duplicate submissions
    const bad = validateScore(value);
    if (bad) return notify.error(bad);
    setSaveError(null);
    setSaving(andNext ? "next" : "save");
    try {
      await r2().saveScore({ team_id: current.id, ...value, presence: [...value.presence], integration: [...value.integration] });
      await q.refresh();
      setDrafts((x) => {
        const next = { ...x };
        delete next[current.id];
        return next;
      });
      notify.success(`Saved ${current.code}: ${totals.total} / ${MAX_TOTAL}`);
      if (andNext) {
        const idx = items.findIndex((i) => i.team.id === current.id);
        const order = [...items.slice(idx + 1), ...items.slice(0, Math.max(idx, 0))];
        const next = order.find((i) => i.savedTotal === null && i.team.id !== current.id && assigned.has(i.team.id));
        if (next) setSelectedId(next.team.id);
        else notify.success("Every team assigned to you has a score from you.");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Couldn’t save the score";
      setSaveError(msg);
      notify.error(msg);
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="flex flex-1 flex-col bg-zinc-50 text-zinc-900">
      <header className="border-b border-zinc-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Round 2 · Build Under Chaos</p>
            <h1 className="text-lg font-semibold leading-tight">Judging</h1>
          </div>
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm" aria-label="Your progress">
            <Stat label="Assigned">{mine.length}</Stat>
            <Stat label="Completed">{completed}</Stat>
            <Stat label="Pending">{pending > 0 ? <span className="text-amber-800">{pending}</span> : 0}</Stat>
            <Stat label="No submission">{awaiting}</Stat>
            <Stat label="Progress">{mine.length ? Math.round((completed / mine.length) * 100) : 0}%</Stat>
            <Stat label="Last saved">{lastSaved ? fmtTime(lastSaved) : "—"}</Stat>
          </dl>
        </div>
        <p className="border-t border-zinc-100 px-6 py-1.5 text-[12px] text-zinc-500">
          Rubric, the same for every team and theme: 8 drops × (presence 0–3 + integration 0–3) = 48, cohesion 0–5, polish 0–4, demo 0–3. Maximum {MAX_TOTAL}.
        </p>
      </header>
      <StaleNotice error={q.error} />
      {!d.canScore && (
        <div className="border-b border-zinc-200 bg-zinc-100 px-6 py-2.5 text-sm text-zinc-700" role="status">
          View only. Scores can be saved from judge accounts only.
        </div>
      )}
      {frozen && (
        <div className="border-b border-red-200 bg-red-50 px-6 py-2.5 text-sm font-medium text-red-800" role="status">
          Scoring is frozen. Scores can no longer be changed.
        </div>
      )}

      <div className="grid flex-1 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="border-b border-zinc-200 bg-white lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r">
          <TeamList
            view={view}
            onView={setView}
            query={query}
            onQuery={setQuery}
            items={items}
            assignedCount={d.assignedTeamIds.length}
            allCount={d.teams.length}
            selectedId={current?.id ?? null}
            onSelect={setSelectedId}
          />
        </aside>

        <main className="flex min-w-0 flex-col pb-16">
          {!current ? (
            <p className="px-6 py-16 text-center text-sm text-zinc-500">Select a team to start scoring.</p>
          ) : (
            <>
              <TeamHeader team={current} theme={currentTheme} entry={currentEntry} />
              {!isAssigned && d.canScore && (
                <p className="border-b border-zinc-200 bg-zinc-100 px-6 py-2 text-sm text-zinc-700" role="status">
                  View only: this team is assigned to another judge.
                </p>
              )}
              <ScoreForm
                value={value}
                drops={d.drops}
                disabled={locked || saving !== null}
                onChange={(v) => setDrafts((x) => ({ ...x, [current.id]: v }))}
              />
              <footer className="sticky bottom-0 mt-auto border-t border-zinc-200 bg-white/95 px-6 py-3 backdrop-blur">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-5">
                    <p className="tabular-nums" aria-live="polite">
                      <span className="text-[13px] text-zinc-500">Total </span>
                      <span className="text-[28px] font-semibold leading-none text-zinc-900">{totals.total}</span>
                      <span className="text-[15px] text-zinc-500"> / {MAX_TOTAL}</span>
                    </p>
                    <p className="hidden text-[13px] tabular-nums text-zinc-600 md:block">
                      Presence {totals.presence} · Integration {totals.integration} · Cohesion, polish, demo {totals.other}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cx("mr-1 text-[13px]", saveError ? "font-medium text-red-700" : dirty ? "font-medium text-amber-800" : "text-zinc-500")} role="status">
                      {saving ? "Saving…" : saveError ? "Not saved. Your changes are kept; try again." : dirty ? "Unsaved changes" : saved ? `Saved ${fmtTime(saved.updated_at)}` : "Not scored yet"}
                    </span>
                    <Button variant="ghost" disabled={!prevItem || saving !== null} onClick={() => prevItem && setSelectedId(prevItem.team.id)} aria-label="Previous team">
                      ← Previous
                    </Button>
                    <Button variant="ghost" disabled={!nextItem || saving !== null} onClick={() => nextItem && setSelectedId(nextItem.team.id)} aria-label="Next team">
                      Next →
                    </Button>
                    <Button onClick={() => void save(false)} loading={saving === "save"} disabled={locked || saving !== null || (!dirty && !!saved)}>
                      Save
                    </Button>
                    <Button variant="primary" onClick={() => void save(true)} loading={saving === "next"} disabled={locked || saving !== null}>
                      Save &amp; next unscored
                    </Button>
                  </div>
                </div>
              </footer>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{label}</dt>
      <dd className="font-semibold tabular-nums text-zinc-900">{children}</dd>
    </div>
  );
}
