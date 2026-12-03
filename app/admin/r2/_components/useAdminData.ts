"use client";

import { r2 } from "@/app/_r2/api";
import { usePolling } from "@/app/_r2/hooks";
import type { Assignment, AuditRow, Drop, EntryRow, EventState, ScoreRow, StaffProfile, TeamRow, Theme } from "@/app/_r2/types";

export interface AdminData {
  event: EventState;
  /** Server time minus device time, in ms. */
  offset: number;
  drops: Drop[];
  themes: Theme[];
  teams: TeamRow[]; // Round 2 teams (round_reached ≥ 2)
  allTeams: TeamRow[]; // every registered team
  entries: EntryRow[];
  staff: StaffProfile[];
  judges: StaffProfile[];
  assignments: Assignment[];
  scores: ScoreRow[];
  /** Recent Round 2 audit rows, newest first. */
  audit: AuditRow[];
  /** Whether migration 001 (control and recovery functions) is installed. */
  control: boolean;
}

async function loadAdmin(): Promise<AdminData> {
  const api = r2();
  const [event, drops, themes, allTeams, entries, staff, assignments, scores, audit, control] = await Promise.all([
    api.eventState(),
    api.listDrops(),
    api.listThemes(),
    api.listAllTeams(),
    api.listEntries(),
    api.listStaff(),
    api.listAssignments(),
    api.listAllScores(),
    api.listAudit(300),
    api.controlAvailable(),
  ]);
  const sent = Date.now();
  const serverNow = await api.serverNow();
  const offset = new Date(serverNow).getTime() - (sent + Date.now()) / 2;
  return {
    event,
    offset,
    drops,
    themes,
    teams: allTeams.filter((t) => t.round_reached >= 2),
    allTeams,
    entries,
    staff,
    judges: staff.filter((p) => p.role === "judge"),
    assignments,
    scores,
    audit,
    control,
  };
}

/** Everything the Round 2 control centre shows, refreshed every 3 s. */
export function useAdminData() {
  return usePolling(loadAdmin, 3000);
}
