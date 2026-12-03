"use client";

import { Fragment, useState, type ReactNode } from "react";
import { r2 } from "@/app/_r2/api";
import { notify } from "@/app/_r2/m2";
import { useAction, usePolling } from "@/app/_r2/hooks";
import { Badge, type Tone } from "@/app/_r2/ui/Badge";
import { Button } from "@/app/_r2/ui/Button";
import { ConfirmDialog } from "@/app/_r2/ui/Dialog";
import { Empty, ErrorState, Loading, Panel } from "@/app/_r2/ui/States";
import { cx } from "@/app/_r2/ui/cx";
import { table, td, tdNum, th, thNum, thead } from "@/app/_r2/ui/table";
import {
  categoryAverages,
  COHESION_MAX,
  cutoffTies,
  DEMO_MAX,
  DROP_COUNT,
  fmtScore,
  INTEGRATION_MAX,
  MAX_TOTAL,
  orderedBoard,
  POLISH_MAX,
  PRESENCE_MAX,
  qualifierIds,
  resultsSummary,
  type ResultsStatus,
} from "@/app/_r2/score";
import type { AdminData } from "./useAdminData";

const STATUS: Record<ResultsStatus, { tone: Tone; label: string; final: boolean }> = {
  "no-scores": { tone: "neutral", label: "Provisional", final: false },
  judging: { tone: "warning", label: "Provisional", final: false },
  "scoring-open": { tone: "warning", label: "Provisional", final: false },
  ready: { tone: "info", label: "Ready to finalize", final: false },
  final: { tone: "success", label: "Final", final: true },
  outdated: { tone: "danger", label: "Needs attention", final: false },
};

export function ResultsTab({ data, refresh }: { data: AdminData; refresh: () => Promise<void> }) {
  const board = usePolling(() => r2().leaderboard(), 4000);
  const [confirming, setConfirming] = useState(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);
  const { busy, run } = useAction();

  if (!board.data) {
    return board.error ? <ErrorState message={board.error} onRetry={() => void board.refresh()} /> : <Loading label="Loading results…" />;
  }

  const n = data.event.r2_qualify_n;
  const frozen = data.event.r2_frozen;
  const placed = orderedBoard(board.data);
  const cats = categoryAverages(data.scores);
  const topIds = qualifierIds(placed, n);
  const roundOf = new Map(data.teams.map((t) => [t.id, t.round_reached]));
  const qualifiedIds = placed.filter((r) => (roundOf.get(r.team_id) ?? 0) >= 3).map((r) => r.team_id);
  const submittedIds = data.entries.filter((e) => e.submitted_at && roundOf.has(e.team_id)).map((e) => e.team_id);
  const scoredIds = placed.filter((r) => r.judges > 0).map((r) => r.team_id);
  const summary = resultsSummary({ submittedTeamIds: submittedIds, scoredTeamIds: scoredIds, frozen, qualifiedIds, topIds });
  const st = STATUS[summary.status];
  const scoredRows = placed.filter((r) => r.position !== null);
  const cutoffTie = cutoffTies(scoredRows, n);
  const cutoffRow = scoredRows[Math.min(n, scoredRows.length) - 1];
  const codeOf = new Map(placed.map((r) => [r.team_id, r.code]));
  const pendingCodes = summary.pendingTeamIds.map((id) => codeOf.get(id) ?? `#${id}`).sort();
  const submitted = new Set(submittedIds);
  const sheets = data.scores.length;

  const finalize = () => {
    setFinalizeError(null);
    return run("finalize", async () => {
      // With migration 001 the database checks completeness and picks the top N
      // itself (r2_finalize); without it, freeze then set_qualified(3, topIds).
      const res = await r2().finalizeResults(topIds);
      await Promise.all([refresh(), board.refresh()]);
      setConfirming(false);
      notify.success(`Results finalized. ${res.qualified} teams qualified for Round 3.`);
    }, (msg) => setFinalizeError(msg));
  };

  const explain: Record<ResultsStatus, ReactNode> = {
    "no-scores": "No judge has saved a score yet. Rankings appear here as soon as scores come in.",
    judging: (
      <>
        Judging is in progress: <strong className="font-semibold">{submittedIds.length - summary.pendingTeamIds.length}</strong> of{" "}
        {submittedIds.length} submitted teams have a score. Waiting on {pendingCodes.slice(0, 8).join(", ")}
        {pendingCodes.length > 8 ? ` and ${pendingCodes.length - 8} more` : ""}.
      </>
    ),
    "scoring-open":
      "Every submitted team has a score, but judges can still change scores. Finalizing freezes scoring and qualifies the top teams.",
    ready: "Scoring is frozen and every submitted team has a score. Finalize to qualify the top teams for Round 3.",
    final: `Scoring is frozen and the top ${topIds.length} teams are qualified for Round 3.`,
    outdated: `The teams qualified for Round 3 don’t match the current top ${n}. Scores changed after qualification, or qualification was changed elsewhere. Finalize again to apply the current ranking.`,
  };

  return (
    <div className="space-y-5">
      {/* Status and action */}
      <section
        className={cx(
          "rounded-md border bg-white",
          st.final ? "border-emerald-300" : summary.status === "outdated" ? "border-red-300" : "border-zinc-200",
        )}
        aria-live="polite"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
          <div className="min-w-0 max-w-3xl">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[17px] font-semibold text-zinc-900">Round 2 results</h2>
              <Badge tone={st.tone} dot>
                {st.label}
              </Badge>
              {frozen && <Badge tone="neutral">Scoring frozen</Badge>}
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{explain[summary.status]}</p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <Button
              variant={st.final ? "secondary" : "primary"}
              disabled={!summary.canFinalize || topIds.length === 0}
              onClick={() => {
                setFinalizeError(null);
                setConfirming(true);
              }}
            >
              {st.final ? "Results are final" : summary.status === "outdated" ? "Finalize again" : "Finalize results"}
            </Button>
            {!summary.canFinalize && !st.final && (
              <p className="text-[12px] text-zinc-500">{summary.status === "no-scores" ? "Needs scores first" : "Available when judging is complete"}</p>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-2 border-t border-zinc-200 sm:grid-cols-4 sm:divide-x sm:divide-zinc-200">
          <Stat label="Teams ranked" value={`${scoredRows.length}`} sub={`of ${placed.length} in Round 2`} />
          <Stat label="Score sheets" value={`${sheets}`} sub={`from ${new Set(data.scores.map((s) => s.judge_id)).size} judges`} />
          <Stat label="Top score" value={scoredRows[0] ? fmtScore(scoredRows[0].avg_total) : "—"} sub={`of ${MAX_TOTAL}`} />
          <Stat label={`Cut-off (position ${n})`} value={cutoffRow ? fmtScore(cutoffRow.avg_total) : "—"} sub={cutoffRow ? cutoffRow.code : "not enough teams"} />
        </dl>
      </section>

      {/* Leaderboard */}
      <Panel
        title="Leaderboard"
        description={`Category scores are averages across the judges who scored each team. Top ${n} qualify for Round 3.`}
        actions={
          <details className="group relative">
            <summary className="cursor-pointer list-none rounded-md px-2 py-1 text-[13px] font-medium text-blue-700 hover:bg-blue-50 [&::-webkit-details-marker]:hidden">
              How ranking works
            </summary>
            <div className="absolute right-0 z-10 mt-1 w-80 rounded-md border border-zinc-200 bg-white p-4 text-[13px] leading-relaxed text-zinc-700 shadow-lg">
              <ol className="list-decimal space-y-1 pl-4">
                <li>Higher average total (out of {MAX_TOTAL}) ranks higher.</li>
                <li>Equal totals: higher average integration ranks higher.</li>
                <li>Still equal: the teams share a rank and are placed in team-code order (A→Z).</li>
              </ol>
              <p className="mt-2 text-zinc-500">The database applies this rule, so this table and the projector board always agree. Teams with no score are listed last without a position.</p>
            </div>
          </details>
        }
      >
        {cutoffTie.size > 0 && (
          <p className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
            {[...cutoffTie].map((id) => codeOf.get(id)).join(", ")} have identical scores across the qualifier line. Their order is decided by team code (rule 3).
          </p>
        )}
        {placed.length === 0 ? (
          <Empty title="No Round 2 teams">Teams appear here once Round 1 qualifiers are confirmed.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={table}>
              <thead className={thead}>
                <tr>
                  <th className={cx(thNum, "w-14")}>Pos</th>
                  <th className={th}>Team</th>
                  <th className={cx(th, "hidden xl:table-cell")}>Theme</th>
                  <th className={thNum} title={`Presence, ${DROP_COUNT} drops × 0–${PRESENCE_MAX}`}>
                    Presence <span className="font-normal text-zinc-400">/{DROP_COUNT * PRESENCE_MAX}</span>
                  </th>
                  <th className={thNum} title={`Integration, ${DROP_COUNT} drops × 0–${INTEGRATION_MAX}`}>
                    Integration <span className="font-normal text-zinc-400">/{DROP_COUNT * INTEGRATION_MAX}</span>
                  </th>
                  <th className={thNum}>
                    Cohesion <span className="font-normal text-zinc-400">/{COHESION_MAX}</span>
                  </th>
                  <th className={thNum}>
                    Polish <span className="font-normal text-zinc-400">/{POLISH_MAX}</span>
                  </th>
                  <th className={thNum}>
                    Demo <span className="font-normal text-zinc-400">/{DEMO_MAX}</span>
                  </th>
                  <th className={cx(thNum, "w-24")}>
                    Total <span className="font-normal text-zinc-400">/{MAX_TOTAL}</span>
                  </th>
                  <th className={cx(thNum, "w-16")}>Judges</th>
                  <th className={cx(th, "w-32")}>Round 3</th>
                </tr>
              </thead>
              <tbody>
                {placed.map((r, i) => {
                  const c = cats.get(r.team_id);
                  const top = r.position !== null && r.position <= n;
                  const qualified = (roundOf.get(r.team_id) ?? 0) >= 3;
                  const firstUnscored = r.position === null && (i === 0 || placed[i - 1].position !== null);
                  return (
                    <Fragment key={r.team_id}>
                      {r.position === n + 1 && <LineRow label={`Qualifier line · top ${n}`} />}
                      {firstUnscored && <LineRow label="Not scored" muted />}
                      <tr className={cx(top ? "bg-emerald-50/40" : "", r.position === null && "text-zinc-500", cutoffTie.has(r.team_id) && "bg-amber-50")}>
                        <td className={cx(tdNum, "relative font-semibold text-zinc-900")}>
                          {top && <span className="absolute inset-y-0 left-0 w-[3px] bg-emerald-600" aria-hidden />}
                          {r.position ?? "—"}
                        </td>
                        <td className={cx(td, "whitespace-nowrap")}>
                          <span className="font-semibold tabular-nums text-zinc-900">{r.code}</span>
                          <span className="ml-2">{r.name}</span>
                          {r.tied && (
                            <Badge tone="warning" className="ml-2">
                              Tie
                            </Badge>
                          )}
                        </td>
                        <td className={cx(td, "hidden max-w-[180px] truncate xl:table-cell")}>{r.theme ?? <span className="text-zinc-400">—</span>}</td>
                        <td className={tdNum}>{c ? fmtScore(round2(c.presence)) : "—"}</td>
                        <td className={tdNum}>{c ? fmtScore(round2(c.integration)) : "—"}</td>
                        <td className={tdNum}>{c ? fmtScore(round2(c.cohesion)) : "—"}</td>
                        <td className={tdNum}>{c ? fmtScore(round2(c.polish)) : "—"}</td>
                        <td className={tdNum}>{c ? fmtScore(round2(c.demo)) : "—"}</td>
                        <td className={cx(tdNum, "text-[15px] font-semibold text-zinc-900")}>{fmtScore(r.avg_total)}</td>
                        <td className={tdNum}>{r.judges || "—"}</td>
                        <td className={td}>
                          {qualified ? (
                            <Badge tone="success" dot>
                              Qualified
                            </Badge>
                          ) : top ? (
                            <Badge tone="info">Top {n}</Badge>
                          ) : r.position === null ? (
                            <span className="text-[13px] text-zinc-400">{submitted.has(r.team_id) ? "Awaiting score" : "No submission"}</span>
                          ) : (
                            <span className="text-zinc-400">—</span>
                          )}
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-zinc-200 px-4 py-2.5 text-[13px] text-zinc-500">
          To show this board on the projector, publish “R2” from Event controls. It uses the same ranking.
        </p>
      </Panel>

      <ConfirmDialog
        open={confirming}
        title={`Finalize Round 2 results?`}
        confirmLabel={`Finalize and qualify ${topIds.length}`}
        busy={busy === "finalize"}
        error={finalizeError}
        onConfirm={() => void finalize()}
        onClose={() => setConfirming(false)}
      >
        <p>This will:</p>
        <ol className="list-decimal space-y-1 pl-5">
          {!frozen && <li>freeze Round 2 scoring, so judges can no longer change scores,</li>}
          <li>
            qualify positions 1–{topIds.length} for Round 3:{" "}
            <span className="font-medium text-zinc-900">{topIds.map((id) => codeOf.get(id)).join(", ")}</span>
            {qualifiedIds.some((id) => !topIds.includes(id)) && <>, and remove Round 3 qualification from any other team</>}.
          </li>
        </ol>
        {cutoffTie.size > 0 && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
            Teams tied across the qualifier line are separated by team code, as the ranking rule says.
          </p>
        )}
        <p className="text-zinc-500">Teams aren’t told on their portal; the host announces Round 3 qualifiers.</p>
      </ConfirmDialog>
    </div>
  );
}

const round2 = (v: number) => Math.round(v * 100) / 100;

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="px-5 py-3">
      <dt className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{label}</dt>
      <dd className="mt-1 text-[20px] font-semibold tabular-nums leading-none text-zinc-900">{value}</dd>
      <dd className="mt-1 text-[12px] text-zinc-500">{sub}</dd>
    </div>
  );
}

function LineRow({ label, muted }: { label: string; muted?: boolean }) {
  return (
    <tr aria-hidden>
      <td colSpan={11} className={cx("h-0 p-0", muted ? "border-t border-dashed border-zinc-300" : "border-t-2 border-zinc-900")}>
        <span
          className={cx(
            "relative -top-2.5 ml-14 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider",
            muted ? "bg-zinc-200 text-zinc-600" : "bg-zinc-900 text-white",
          )}
        >
          {label}
        </span>
      </td>
    </tr>
  );
}
