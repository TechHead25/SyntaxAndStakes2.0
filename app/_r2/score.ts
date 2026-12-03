import type { BoardRow, ScoreFields, ScoreInput } from "./types";

// Round 2 score sheet (M1 CHECK constraints): 8 drops × presence 0–3 and
// integration 0–3, plus cohesion 0–5, polish 0–4, demo 0–3 = 60.
export const DROP_COUNT = 8;
export const PRESENCE_MAX = 3;
export const INTEGRATION_MAX = 3;
export const COHESION_MAX = 5;
export const POLISH_MAX = 4;
export const DEMO_MAX = 3;
export const MAX_TOTAL =
  DROP_COUNT * (PRESENCE_MAX + INTEGRATION_MAX) + COHESION_MAX + POLISH_MAX + DEMO_MAX; // 60

export function blankScore(): ScoreFields {
  return {
    presence: Array(DROP_COUNT).fill(0),
    integration: Array(DROP_COUNT).fill(0),
    cohesion: 0,
    polish: 0,
    demo: 0,
    notes: "",
  };
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export interface ScoreBreakdown {
  presence: number;
  integration: number;
  other: number;
  total: number;
}

export function scoreTotal(s: ScoreFields): ScoreBreakdown {
  const presence = sum(s.presence);
  const integration = sum(s.integration);
  const other = s.cohesion + s.polish + s.demo;
  return { presence, integration, other, total: presence + integration + other };
}

/** Same fields, same values (used for "unsaved changes"). */
export function sameScore(a: ScoreFields, b: ScoreFields): boolean {
  return (
    a.cohesion === b.cohesion &&
    a.polish === b.polish &&
    a.demo === b.demo &&
    a.notes === b.notes &&
    a.presence.every((v, i) => v === b.presence[i]) &&
    a.integration.every((v, i) => v === b.integration[i])
  );
}

/** Returns an error message if a score is outside the database's CHECK ranges. */
export function validateScore(s: ScoreFields): string | null {
  const inRange = (v: number, max: number) => Number.isInteger(v) && v >= 0 && v <= max;
  if (s.presence.length !== DROP_COUNT || !s.presence.every((v) => inRange(v, PRESENCE_MAX)))
    return "Presence must be 0–3 for each of the 8 drops";
  if (s.integration.length !== DROP_COUNT || !s.integration.every((v) => inRange(v, INTEGRATION_MAX)))
    return "Integration must be 0–3 for each of the 8 drops";
  if (!inRange(s.cohesion, COHESION_MAX)) return "Cohesion must be 0–5";
  if (!inRange(s.polish, POLISH_MAX)) return "Polish must be 0–4";
  if (!inRange(s.demo, DEMO_MAX)) return "Demo must be 0–3";
  return null;
}

/** Leaderboard rows in display order: rank, then team code (as the RPC orders them). */
export function sortBoard(rows: BoardRow[]): BoardRow[] {
  return [...rows].sort((a, b) => a.rank - b.rank || a.code.localeCompare(b.code));
}

/**
 * Teams whose rank straddles the qualifier line. If the team in position n and
 * the team in position n + 1 share a rank, every team with that rank is tied
 * across the cutoff and needs a manual decision.
 */
export function cutoffTies(sorted: BoardRow[], n: number): Set<number> {
  const tied = new Set<number>();
  if (n <= 0 || sorted.length <= n) return tied;
  const inside = sorted[n - 1];
  const outside = sorted[n];
  if (inside.rank !== outside.rank) return tied;
  for (const r of sorted) if (r.rank === inside.rank) tied.add(r.team_id);
  return tied;
}

/** The first n teams in display order. */
export function topN(sorted: BoardRow[], n: number): number[] {
  return sorted.slice(0, n).map((r) => r.team_id);
}

// ---------------------------------------------------------------------------
// Final leaderboard
//
// Ranking rule (the database's r2_leaderboard / _r2_board, also used by the
// projector board, so every results view agrees):
//   1. higher average total (out of 60, averaged over the judges who scored)
//   2. equal totals: higher average integration (the 8 drop-integration marks)
//   3. still equal: the teams share a rank and are listed by team code, A→Z
// Positions 1, 2, 3 … follow that order; teams with no score get no position.
// ---------------------------------------------------------------------------

export interface PlacedRow extends BoardRow {
  /** 1-based place in the ranking order; null when the team has no score. */
  position: number | null;
  /** True when another scored team has exactly the same rank. */
  tied: boolean;
}

/** Leaderboard rows in ranking order with positions assigned. */
export function orderedBoard(rows: BoardRow[]): PlacedRow[] {
  const sorted = sortBoard(rows);
  const scored = sorted.filter((r) => r.judges > 0);
  const rankCount = new Map<number, number>();
  for (const r of scored) rankCount.set(r.rank, (rankCount.get(r.rank) ?? 0) + 1);
  let pos = 0;
  return sorted.map((r) =>
    r.judges > 0
      ? { ...r, position: ++pos, tied: (rankCount.get(r.rank) ?? 0) > 1 }
      : { ...r, position: null, tied: false },
  );
}

/** Team ids in positions 1…n (scored teams only). */
export function qualifierIds(placed: PlacedRow[], n: number): number[] {
  return placed.filter((r) => r.position !== null && r.position <= n).map((r) => r.team_id);
}

export interface CategoryAverages {
  presence: number; // of 24
  integration: number; // of 24
  cohesion: number; // of 5
  polish: number; // of 4
  demo: number; // of 3
  total: number; // of 60
  judges: number;
}

/** Per-team averages of each scoring category over the judges who scored it. */
export function categoryAverages(
  scores: Pick<ScoreInput, "team_id" | "presence" | "integration" | "cohesion" | "polish" | "demo">[],
): Map<number, CategoryAverages> {
  const acc = new Map<number, CategoryAverages>();
  for (const s of scores) {
    const presence = sum(s.presence.map(Number));
    const integration = sum(s.integration.map(Number));
    const a = acc.get(s.team_id) ?? { presence: 0, integration: 0, cohesion: 0, polish: 0, demo: 0, total: 0, judges: 0 };
    a.presence += presence;
    a.integration += integration;
    a.cohesion += Number(s.cohesion);
    a.polish += Number(s.polish);
    a.demo += Number(s.demo);
    a.total += presence + integration + Number(s.cohesion) + Number(s.polish) + Number(s.demo);
    a.judges += 1;
    acc.set(s.team_id, a);
  }
  for (const a of acc.values()) {
    for (const k of ["presence", "integration", "cohesion", "polish", "demo", "total"] as const) a[k] = a[k] / a.judges;
  }
  return acc;
}

export type ResultsStatus =
  | "no-scores" // nobody scored yet
  | "judging" // some submitted teams have no score
  | "scoring-open" // every submitted team is scored, but judges can still change scores
  | "ready" // scoring frozen and complete; qualification not applied yet
  | "final" // scoring frozen and Round 3 qualifiers match the ranking
  | "outdated"; // Round 3 qualifiers differ from the current ranking

export interface ResultsSummary {
  status: ResultsStatus;
  /** Submitted teams that no judge has scored yet. */
  pendingTeamIds: number[];
  /** Finalizing is allowed: judging complete and results not already final. */
  canFinalize: boolean;
}

const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

export function resultsSummary(input: {
  submittedTeamIds: number[];
  scoredTeamIds: number[];
  frozen: boolean;
  qualifiedIds: number[];
  topIds: number[];
}): ResultsSummary {
  const scored = new Set(input.scoredTeamIds);
  const pendingTeamIds = input.submittedTeamIds.filter((id) => !scored.has(id));
  const complete = pendingTeamIds.length === 0 && scored.size > 0;
  const matches = input.topIds.length > 0 && sameSet(input.qualifiedIds, input.topIds);
  let status: ResultsStatus;
  if (scored.size === 0) status = "no-scores";
  else if (input.frozen && complete && matches) status = "final";
  else if (input.qualifiedIds.length > 0 && !matches) status = "outdated";
  else if (pendingTeamIds.length > 0) status = "judging";
  else if (!input.frozen) status = "scoring-open";
  else status = "ready";
  return { status, pendingTeamIds, canFinalize: complete && status !== "final" };
}

/** 47.5 → "47.5", 47 → "47", null → "—" */
export function fmtScore(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, "");
}
