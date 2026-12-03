// Round 2 state machine. The phase is derived only from database state
// (event_state, entries, scores, teams), never stored in the page, so Admin,
// Team and Judge all follow the same authoritative state. Each control asks
// `allowed()` before it is offered; the database enforces the same rules.

import type { Tone } from "@/app/_r2/ui/Badge";
import type { AdminData } from "./useAdminData";

export type PhaseId = "setup" | "ready" | "live" | "paused" | "overtime" | "closed" | "frozen" | "final";

export interface Phase {
  id: PhaseId;
  label: string;
  tone: Tone;
  summary: string;
}

export const PHASE_ORDER: { id: PhaseId; label: string }[] = [
  { id: "ready", label: "Prepare" },
  { id: "live", label: "Live" },
  { id: "closed", label: "Closed · judging" },
  { id: "frozen", label: "Scoring frozen" },
  { id: "final", label: "Final" },
];

export interface CheckItem {
  id: string;
  label: string;
  ok: boolean;
  /** Blocking items stop the round from starting; others are warnings. */
  blocking: boolean;
  detail: string;
}

/** What must be in place before Round 2 starts. */
export function readiness(d: AdminData): CheckItem[] {
  const assigned = new Set(d.assignments.map((a) => a.team_id));
  const unassigned = d.teams.filter((t) => !assigned.has(t.id)).length;
  const scheduled = d.drops.filter((x) => x.release_at).length;
  return [
    { id: "teams", label: "Round 2 teams qualified", ok: d.teams.length > 0, blocking: true, detail: `${d.teams.length} teams` },
    { id: "themes", label: "Five themes created", ok: d.themes.length === 5, blocking: d.themes.length === 0, detail: `${d.themes.length} of 5` },
    { id: "drops", label: "Eight drops created", ok: d.drops.length === 8, blocking: d.drops.length === 0, detail: `${d.drops.length} of 8` },
    { id: "schedule", label: "Drop releases scheduled", ok: scheduled === d.drops.length && d.drops.length > 0, blocking: false, detail: `${scheduled} of ${d.drops.length}` },
    { id: "judges", label: "Judge accounts exist", ok: d.judges.length > 0, blocking: false, detail: `${d.judges.length} judges` },
    { id: "assign", label: "Every team has a judge", ok: d.teams.length > 0 && unassigned === 0, blocking: false, detail: unassigned ? `${unassigned} unassigned` : "All assigned" },
  ];
}

export function computePhase(d: AdminData, eventNow: number): Phase {
  const ev = d.event;
  const deadline = ev.r2_deadline ? new Date(ev.r2_deadline).getTime() : null;
  const qualified = d.allTeams.some((t) => t.round_reached >= 3);
  if (ev.r2_frozen && qualified)
    return { id: "final", label: "Final", tone: "success", summary: "Scoring is frozen and Round 3 qualifiers are set." };
  if (ev.r2_frozen)
    return { id: "frozen", label: "Scoring frozen", tone: "danger", summary: "Judges can't change scores. Finalize to qualify the top teams." };
  if (ev.r2_open && ev.paused_at)
    return { id: "paused", label: "Paused", tone: "warning", summary: "The event clock is stopped. The deadline and drop releases shift when it resumes." };
  if (ev.r2_open && deadline !== null && eventNow > deadline)
    return { id: "overtime", label: "Deadline passed", tone: "danger", summary: "Teams can no longer submit. Close the round to move to judging, or extend the time." };
  if (ev.r2_open)
    return { id: "live", label: "Live", tone: "success", summary: "Teams are choosing themes, receiving drops and submitting." };
  if (deadline !== null || d.entries.length > 0)
    return { id: "closed", label: "Closed · judging", tone: "info", summary: "Submissions are closed. Judges are scoring." };
  const blocked = readiness(d).some((c) => c.blocking && !c.ok);
  return blocked
    ? { id: "setup", label: "Setup", tone: "neutral", summary: "Create themes and drops and check the teams before starting." }
    : { id: "ready", label: "Ready to start", tone: "info", summary: "Everything needed is in place. Start Round 2 when the room is ready." };
}

export type Action =
  | "start"
  | "restart"
  | "pause"
  | "resume"
  | "extend"
  | "close"
  | "reopen"
  | "freeze"
  | "unfreeze"
  | "finalize"
  | "themes-open"
  | "themes-close";

/** Whether an action fits the current phase; `why` explains a refusal. */
export function allowed(action: Action, p: PhaseId): { ok: boolean; why?: string } {
  const yes = { ok: true };
  const no = (why: string) => ({ ok: false, why });
  switch (action) {
    case "start":
      if (p === "ready") return yes;
      if (p === "setup") return no("Finish the blocking setup items first.");
      return no("Round 2 has already started. Use Recovery to restart the countdown.");
    case "restart":
      return ["live", "paused", "overtime", "closed"].includes(p) ? yes : no(p === "frozen" || p === "final" ? "Reopen judging first." : "Start Round 2 first.");
    case "pause":
      return p === "live" || p === "overtime" ? yes : no(p === "paused" ? "Already paused." : "Only a running round can be paused.");
    case "resume":
      return p === "paused" ? yes : no("The event isn't paused.");
    case "extend":
      return ["live", "paused", "overtime"].includes(p) ? yes : no("Only an open round's deadline can move.");
    case "close":
      return ["live", "paused", "overtime"].includes(p) ? yes : no("Round 2 isn't open.");
    case "reopen":
      return p === "closed" ? yes : no(p === "frozen" || p === "final" ? "Reopen judging first." : "Submissions are already open or the round hasn't started.");
    case "freeze":
      return p === "closed" ? yes : no(["live", "paused", "overtime"].includes(p) ? "Close submissions first." : "Scoring is already frozen or the round hasn't started.");
    case "unfreeze":
      return p === "frozen" || p === "final" ? yes : no("Scoring isn't frozen.");
    case "finalize":
      return p === "closed" || p === "frozen" ? yes : no(p === "final" ? "Results are already final." : "Close submissions first.");
    case "themes-open":
    case "themes-close":
      return ["setup", "ready", "live", "paused", "overtime"].includes(p) ? yes : no("Theme selection can't change after the round closes.");
  }
}

export function warnings(d: AdminData, eventNow: number, phase: PhaseId): { tone: Tone; text: string; section: string }[] {
  const out: { tone: Tone; text: string; section: string }[] = [];
  for (const c of readiness(d)) if (!c.ok && (phase === "setup" || phase === "ready" || c.id === "assign" || c.id === "judges")) out.push({ tone: c.blocking ? "danger" : "warning", text: `${c.label}: ${c.detail}`, section: c.id === "themes" ? "themes" : c.id === "drops" || c.id === "schedule" ? "drops" : c.id === "teams" ? "teams" : "judges" });
  const entryBy = new Map(d.entries.map((e) => [e.team_id, e]));
  const live = phase === "live" || phase === "paused" || phase === "overtime";
  if (live) {
    const noTheme = d.teams.filter((t) => !entryBy.get(t.id)?.theme_id).length;
    if (noTheme) out.push({ tone: "warning", text: `${noTheme} teams haven't chosen a theme`, section: "teams" });
    if (d.event.r2_themes_open === false && noTheme) out.push({ tone: "danger", text: "Theme selection is closed while some teams have no theme", section: "themes" });
    const pending = d.drops.filter((x) => !x.release_at || new Date(x.release_at).getTime() > eventNow).length;
    const unscheduled = d.drops.filter((x) => !x.release_at).length;
    if (pending && unscheduled) out.push({ tone: "warning", text: `${unscheduled} drops have no release time`, section: "drops" });
  }
  if (phase === "overtime") out.push({ tone: "danger", text: "The deadline has passed but Round 2 is still open", section: "control" });
  if (phase === "closed" || phase === "frozen") {
    const scored = new Set(d.scores.map((s) => s.team_id));
    const waiting = d.entries.filter((e) => e.submitted_at && d.teams.some((t) => t.id === e.team_id) && !scored.has(e.team_id)).length;
    if (waiting) out.push({ tone: "warning", text: `${waiting} submitted teams still need a score`, section: "judges" });
  }
  const assignedTo = new Map(d.assignments.map((a) => [a.team_id, a.judge_id]));
  const stray = d.scores.filter((s) => assignedTo.get(s.team_id) !== s.judge_id).length;
  if (stray) out.push({ tone: "warning", text: `${stray} score sheets are from judges not assigned to that team`, section: "judges" });
  if (d.event.board === "r2" && phase !== "final") out.push({ tone: "info", text: "The Round 2 board is on the projector", section: "results" });
  return out;
}
