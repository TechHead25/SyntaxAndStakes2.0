"use client";

import { r2 } from "@/app/_r2/api";
import { usePolling } from "@/app/_r2/hooks";
import type { Drop, EntryRow, EventState, ScoreRow, TeamRow, Theme } from "@/app/_r2/types";

export interface JudgeData {
  userId: string;
  /** Only judge accounts can save scores (RLS). Admins may open /judge to look. */
  canScore: boolean;
  event: EventState;
  teams: TeamRow[];
  entries: EntryRow[];
  themes: Theme[];
  drops: Drop[];
  assignedTeamIds: number[];
  myScores: ScoreRow[];
}

async function loadJudge(): Promise<JudgeData> {
  const api = r2();
  const [userId, role, event, teams, entries, themes, drops, assignments, myScores] = await Promise.all([
    api.currentUserId(),
    api.currentRole(),
    api.eventState(),
    api.listR2Teams(),
    api.listEntries(),
    api.listThemes(),
    api.listDrops(),
    api.listAssignments(),
    api.listMyScores(),
  ]);
  return {
    userId,
    canScore: role === "judge",
    event,
    teams,
    entries,
    themes,
    drops,
    // RLS already returns only this judge's rows; the filter is a second check.
    assignedTeamIds: assignments.filter((a) => a.judge_id === userId).map((a) => a.team_id),
    myScores: myScores.filter((s) => s.judge_id === userId),
  };
}

export function useJudgeData() {
  return usePolling(loadJudge, 5000);
}
