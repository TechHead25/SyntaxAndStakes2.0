import type { TeamState } from "@/app/_r2/types";

export type Phase = "waiting" | "not-qualified" | "choose" | "workspace";
export type SubmitState = "open" | "deadline" | "frozen" | "closed";

/**
 * Which screen a team sees, from team_state() alone. The database still
 * decides every action; this only picks the view.
 */
export function phaseOf(s: TeamState, deadlinePassed: boolean): Phase {
  const { event: ev, r2 } = s;
  if (!r2.qualified) return ev.round >= 2 ? "not-qualified" : "waiting";
  const hasTheme = r2.entry?.theme_id != null;
  // Theme selection can be closed separately (migration 001): then a team
  // without a theme sees the drops and a note instead of the theme cards.
  if (ev.r2_open) return hasTheme || deadlinePassed || ev.r2_frozen || ev.r2_themes_open === false ? "workspace" : "choose";
  // Round 2 not open: before it starts, or after it has closed.
  const hasStarted = r2.entry !== null || ev.r2_deadline !== null || ev.round >= 3;
  return hasStarted ? "workspace" : "waiting";
}

export function submitStateOf(s: TeamState, deadlinePassed: boolean): SubmitState {
  if (s.event.r2_frozen) return "frozen";
  if (!s.event.r2_open) return "closed";
  if (deadlinePassed) return "deadline";
  return "open";
}
