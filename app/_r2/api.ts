"use client";

// Every Round 2 database call goes through this file. Names, arguments and
// columns match supabase/schema.sql and supabase/HANDOFF.md (M1). The
// database enforces roles, deadlines and the freeze; checks here only give
// earlier, clearer messages.

import { createClient } from "@/lib/supabase/client";
import type {
  AuditRow,
  FinalizeResult,
  Assignment,
  BoardRow,
  Drop,
  DropContent,
  EntryRow,
  EventState,
  Iso,
  Role,
  ScoreInput,
  ScoreRow,
  StaffProfile,
  TeamRow,
  TeamState,
  Theme,
} from "./types";

export interface R2Api {
  // Team
  teamState(): Promise<TeamState>;
  chooseTheme(themeId: number): Promise<number>;
  submitLink(url: string): Promise<Iso>;

  // Shared reads (staff)
  serverNow(): Promise<Iso>;
  eventState(): Promise<EventState>;
  listThemes(): Promise<Theme[]>;
  listDrops(): Promise<Drop[]>;
  listR2Teams(): Promise<TeamRow[]>;
  /** Every registered team, any round (staff read). */
  listAllTeams(): Promise<TeamRow[]>;
  listEntries(): Promise<EntryRow[]>;
  listStaff(): Promise<StaffProfile[]>;
  listAssignments(): Promise<Assignment[]>;

  // Admin
  createTheme(t: Omit<Theme, "id">): Promise<void>;
  updateTheme(id: number, t: Omit<Theme, "id">): Promise<void>;
  deleteTheme(id: number): Promise<void>;
  createDrop(id: number, c: DropContent): Promise<void>;
  updateDrop(id: number, c: DropContent): Promise<void>;
  /** Returns a released or scheduled drop to draft (release_at = null). Submissions are not touched. */
  resetDrop(id: number): Promise<void>;
  scheduleDrops(start: Iso, intervalMin: number): Promise<number>;
  releaseNow(id: number): Promise<Iso>;
  recordSubmission(teamId: number, linkOrNote: string, collectedAt: Iso): Promise<Iso>;
  setAssignment(teamId: number, judgeId: string | null): Promise<void>;
  autoAssign(): Promise<number>;
  listAllScores(): Promise<ScoreRow[]>;
  leaderboard(): Promise<BoardRow[]>;
  qualifyForRound3(teamIds: number[]): Promise<number>;
  /** set_frozen(2, …): stops (or restarts) judges changing Round 2 scores. */
  setScoringFrozen(frozen: boolean): Promise<void>;
  /** Whether M4 migration 001 is installed. Safe probe: never changes data. */
  controlAvailable(): Promise<boolean>;
  /** r2_reset('RESET ROUND 2'): clears all Round 2 progress (migration 001). */
  resetRound2(confirm: string): Promise<RoundResetResult>;

  // Round control (all times on the server clock)
  /** Opens Round 2 for `minutes`. restart=false refuses while it is already running. */
  startRound(minutes: number, restart: boolean): Promise<void>;
  /** Moves the deadline by `minutes` (negative shortens). */
  extendRound(minutes: number): Promise<void>;
  /** round_close(2): teams can no longer choose themes or submit; judging continues. */
  closeRound(): Promise<void>;
  pauseEvent(): Promise<void>;
  resumeEvent(): Promise<number>;
  /** Freeze, check completeness and qualify the top N (server-side with migration 001). */
  finalizeResults(topIds: number[]): Promise<FinalizeResult>;

  // Themes and drops
  setThemeSelection(open: boolean): Promise<void>;
  /** Unlocks chosen themes (null = every team). Links and times are kept. Returns teams unlocked. */
  restartThemeSelection(teamIds: number[] | null): Promise<number>;
  /** Sets one drop's release time (null = back to draft). */
  scheduleDrop(id: number, at: Iso | null): Promise<void>;

  // Judging recovery
  invalidateScore(judgeId: string, teamId: number, reason: string): Promise<void>;

  /** Recent Round 2 audit rows, newest first (admin only). */
  listAudit(limit?: number): Promise<AuditRow[]>;

  // Judge
  currentUserId(): Promise<string>;
  /** The signed-in user's role from profiles (own row is always readable). */
  currentRole(): Promise<Role>;
  listMyScores(): Promise<ScoreRow[]>;
  saveScore(s: ScoreInput): Promise<void>;
}

/** The Round 2 API: every call goes to Supabase, under the signed-in user's session and RLS. */
export function r2(): R2Api {
  return realApi;
}

export interface RoundResetResult {
  scores: number;
  assignments: number;
  entries: number;
  drops: number;
  teams_demoted: number;
}

/** The exact text an admin must type, also checked by the r2_reset function itself. */
export const RESET_PHRASE = "RESET ROUND 2";

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

interface PgError {
  message?: string;
  code?: string;
}

export const SESSION_EXPIRED = "Your session has expired. Log in again.";
export const NETWORK_ERROR = "Network error. Check the connection and try again.";

// Set when Supabase reports that the session ended (sign-out elsewhere, or a
// refresh token that no longer works). Requests then run without a user, and
// the database refuses them; this turns that refusal into the real reason.
let sessionEnded = false;
export function sessionLost(): boolean {
  return sessionEnded;
}

const isNetworkAuthError = (e: { name?: string; status?: number; message?: string } | null) =>
  !!e && (e.name === "AuthRetryableFetchError" || e.status === 0 || /fetch|network/i.test(e.message ?? ""));

/**
 * After a failed request: true when the reason is that the session has ended
 * (revoked, or expired and not refreshable), false for anything else,
 * including a dropped connection.
 */
export async function confirmSessionLost(): Promise<boolean> {
  if (sessionEnded) return true;
  try {
    const { data, error } = await sb().auth.getSession();
    if (isNetworkAuthError(error)) return false;
    const s = data.session;
    if (!s || (s.expires_at !== undefined && s.expires_at * 1000 <= Date.now())) sessionEnded = true;
  } catch {
    return false;
  }
  return sessionEnded;
}

/** Starts listening for the end of the session (called once by the page frame). */
export function watchSession(): void {
  sb();
}

/** Turns a Supabase/PostgREST error into a sentence that can go in a toast. */
export function toError(e: unknown, context?: "score" | "theme-delete"): Error {
  if (e instanceof Error && !("code" in e)) {
    if (/fetch|network/i.test(e.message)) return new Error(NETWORK_ERROR);
    return e;
  }
  const { message = "Request failed", code } = (e ?? {}) as PgError;
  if (code === "PGRST301" || code === "PGRST303" || /jwt expired/i.test(message)) return new Error(SESSION_EXPIRED);
  if (sessionEnded && (code === "42501" || code === "PGRST302")) return new Error(SESSION_EXPIRED);
  switch (code) {
    case "P0001": // ensure(): already a readable sentence
      return new Error(message);
    case "42501":
      return new Error(
        context === "score"
          ? "Score not saved: scoring is frozen, or this team is not in Round 2."
          : "Not allowed. This action is closed or needs a different role.",
      );
    case "23503":
      return new Error(
        context === "theme-delete"
          ? "A team has already chosen this theme, so it can't be deleted."
          : "This item is used elsewhere and can't be changed.",
      );
    case "23505":
      return new Error("That record already exists.");
    case "23514":
      return new Error("A value is outside the allowed range.");
    case "PGRST116":
      return new Error("Not found.");
    default:
      if (/fetch|network/i.test(message)) return new Error(NETWORK_ERROR);
      return new Error(message);
  }
}

// ---------------------------------------------------------------------------
// Supabase implementation
// ---------------------------------------------------------------------------

type Client = ReturnType<typeof createClient>;
let client: Client | null = null;
const sb = (): Client => {
  if (!client) {
    client = createClient();
    client.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (event === "INITIAL_SESSION" && !session)) sessionEnded = true;
      else if (session) sessionEnded = false;
    });
  }
  return client;
};

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().rpc(name, args);
  if (error) throw toError(error);
  return data as T;
}

function rows<T>(res: { data: unknown; error: unknown }, context?: "score" | "theme-delete"): T {
  if (res.error) throw toError(res.error, context);
  return res.data as T;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export const MIGRATION_MISSING = "This needs database migration 001, which isn't installed yet.";

/** Calls a migration-001 function; "function not found" becomes a clear sentence. */
async function rpc001<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().rpc(name, args);
  if (error) {
    if (error.code === "PGRST202") throw new Error(MIGRATION_MISSING);
    throw toError(error);
  }
  return data as T;
}

let controlKnown: boolean | null = null;
async function hasControl(): Promise<boolean> {
  if (controlKnown !== null) return controlKnown;
  // r2_extend checks the role and then rejects 0 minutes before it changes
  // anything, so this probe never writes. "Not found" = not installed.
  const { error } = await sb().rpc("r2_extend", { p_minutes: 0 });
  if (error && !error.code) throw toError(error); // network: decide on the next call
  controlKnown = !error || error.code !== "PGRST202";
  return controlKnown;
}

const R2_AUDIT_TABLES = ["r2_entries", "r2_scores", "r2_drops", "r2_assignments", "event_state", "teams"];

const realApi: R2Api = {
  teamState: () => rpc<TeamState>("team_state"),
  chooseTheme: (themeId) => rpc<number>("r2_choose_theme", { p_theme: themeId }),
  submitLink: (url) => rpc<Iso>("r2_submit", { p_url: url }),

  serverNow: () => rpc<Iso>("server_now"),

  // select * so r2_themes_open appears once migration 001 adds it.
  async eventState() {
    return rows<EventState>(await sb().from("event_state").select("*").eq("id", 1).single());
  },

  async listThemes() {
    return rows<Theme[]>(await sb().from("r2_themes").select("id, title, description").order("id"));
  },

  async listDrops() {
    return rows<Drop[]>(await sb().from("r2_drops").select("id, title, body, asset_url, release_at").order("id"));
  },

  async listR2Teams() {
    return rows<TeamRow[]>(
      await sb().from("teams").select("id, code, name, round_reached").gte("round_reached", 2).order("code"),
    );
  },

  async listAllTeams() {
    return rows<TeamRow[]>(await sb().from("teams").select("id, code, name, round_reached").order("code"));
  },

  async listEntries() {
    return rows<EntryRow[]>(
      await sb().from("r2_entries").select("team_id, theme_id, url, note, submitted_at, submitted_by, updated_at"),
    );
  },

  async listStaff() {
    return rows<StaffProfile[]>(
      await sb().from("profiles").select("id, role, display_name").neq("role", "team").order("display_name"),
    );
  },

  async listAssignments() {
    return rows<Assignment[]>(await sb().from("r2_assignments").select("team_id, judge_id"));
  },

  async createTheme(t) {
    rows(await sb().from("r2_themes").insert({ title: t.title, description: t.description }));
  },

  async updateTheme(id, t) {
    rows(await sb().from("r2_themes").update({ title: t.title, description: t.description }).eq("id", id));
  },

  async deleteTheme(id) {
    rows(await sb().from("r2_themes").delete().eq("id", id), "theme-delete");
  },

  async createDrop(id, c) {
    rows(await sb().from("r2_drops").insert({ id, title: c.title, body: c.body, asset_url: c.asset_url }));
  },

  // Content columns only: never touches release_at.
  async updateDrop(id, c) {
    rows(await sb().from("r2_drops").update({ title: c.title, body: c.body, asset_url: c.asset_url }).eq("id", id));
  },

  // Admin-only by RLS (r2_drops_admin). Touches release_at only: drop content,
  // entries and scores stay as they are; M1's audit trigger logs the change.
  async resetDrop(id) {
    const changed = rows<{ id: number }[]>(await sb().from("r2_drops").update({ release_at: null }).eq("id", id).select("id"));
    if (!changed.length) throw new Error(`Drop ${id} was not changed. Refresh and try again.`);
  },

  scheduleDrops: (start, intervalMin) =>
    rpc<number>("r2_schedule_drops", { p_start: start, p_interval_min: intervalMin }),

  releaseNow: (id) => rpc<Iso>("r2_release_now", { p_id: id }),

  recordSubmission: (teamId, linkOrNote, collectedAt) =>
    rpc<Iso>("r2_submit", { p_url: linkOrNote, p_team: teamId, p_at: collectedAt }),

  async setAssignment(teamId, judgeId) {
    if (judgeId === null) {
      rows(await sb().from("r2_assignments").delete().eq("team_id", teamId));
    } else {
      rows(await sb().from("r2_assignments").upsert({ team_id: teamId, judge_id: judgeId }, { onConflict: "team_id" }));
    }
  },

  autoAssign: () => rpc<number>("r2_auto_assign"),

  async listAllScores() {
    return rows<ScoreRow[]>(await sb().from("r2_scores").select("*"));
  },

  async leaderboard() {
    const data = await rpc<BoardRow[]>("r2_leaderboard");
    return (data ?? []).map((r) => ({
      ...r,
      avg_total: num(r.avg_total),
      avg_integration: num(r.avg_integration),
      judges: Number(r.judges ?? 0),
      rank: Number(r.rank),
    }));
  },

  qualifyForRound3: (teamIds) => rpc<number>("set_qualified", { p_round: 3, p_team_ids: teamIds }),

  setScoringFrozen: (frozen) => rpc<void>("set_frozen", { p_round: 2, p_frozen: frozen }),

  controlAvailable: () => hasControl(),

  resetRound2: (confirm) => rpc001<RoundResetResult>("r2_reset", { p_confirm: confirm }),

  // With migration 001: one atomic call that also refuses a duplicate start.
  // Without it: M1's round_open + timer_start (two calls; the page only offers
  // Start when Round 2 isn't running, and Restart separately).
  async startRound(minutes, restart) {
    if (await hasControl()) {
      await rpc001("r2_start", { p_minutes: minutes, p_restart: restart });
      return;
    }
    await rpc("round_open", { p_round: 2, p_minutes: minutes });
    await rpc("timer_start", { p_label: "Round 2", p_seconds: minutes * 60 });
  },

  // With migration 001: exact. Without: round_open recomputes the deadline from
  // the server clock, rounded to whole minutes (the page says so).
  async extendRound(minutes) {
    if (await hasControl()) {
      await rpc001("r2_extend", { p_minutes: minutes });
      return;
    }
    const ev = await realApi.eventState();
    if (!ev.r2_open || !ev.r2_deadline) throw new Error("Round 2 has no running deadline to move.");
    const now = new Date(await realApi.serverNow()).getTime();
    const base = minutes > 0 ? Math.max(new Date(ev.r2_deadline).getTime(), now) : new Date(ev.r2_deadline).getTime();
    const left = Math.round((base + minutes * 60_000 - now) / 60_000);
    if (left < 1) throw new Error("That would put the deadline in the past.");
    await rpc("round_open", { p_round: 2, p_minutes: left });
    await rpc("timer_start", { p_label: "Round 2", p_seconds: left * 60 });
  },

  closeRound: () => rpc<void>("round_close", { p_round: 2 }),
  pauseEvent: async () => {
    await rpc("event_pause");
  },
  resumeEvent: () => rpc<number>("event_resume"),

  // With migration 001 the server checks completeness and picks the top N
  // itself. Without it: freeze first, then qualify the ids shown on the page.
  async finalizeResults(topIds) {
    if (await hasControl()) return rpc001<FinalizeResult>("r2_finalize");
    await rpc("set_frozen", { p_round: 2, p_frozen: true });
    await rpc("set_qualified", { p_round: 3, p_team_ids: topIds });
    return { qualified: topIds.length, team_ids: topIds };
  },

  setThemeSelection: async (open) => {
    await rpc001("r2_set_theme_selection", { p_open: open });
  },
  restartThemeSelection: (teamIds) => rpc001<number>("r2_restart_theme_selection", { p_team_ids: teamIds }),

  async scheduleDrop(id, at) {
    const changed = rows<{ id: number }[]>(await sb().from("r2_drops").update({ release_at: at }).eq("id", id).select("id"));
    if (!changed.length) throw new Error(`Drop ${id} was not changed. Refresh and try again.`);
  },

  invalidateScore: async (judgeId, teamId, reason) => {
    await rpc001("r2_invalidate_score", { p_judge: judgeId, p_team: teamId, p_reason: reason });
  },

  async listAudit(limit = 300) {
    return rows<AuditRow[]>(
      await sb()
        .from("audit_log")
        .select("id, at, actor, actor_role, table_name, op, old_data, new_data")
        .in("table_name", R2_AUDIT_TABLES)
        .order("id", { ascending: false })
        .limit(limit),
    );
  },

  async currentUserId() {
    // The local session (refreshed if needed). The database checks the token on
    // every request and RLS ties writes to auth.uid(), so this id is only used
    // to fill in the caller's own row. A dropped connection is not a lost session.
    const { data, error } = await sb().auth.getSession();
    if (isNetworkAuthError(error)) throw new Error(NETWORK_ERROR);
    if (error || !data.session) {
      sessionEnded = true;
      throw new Error(SESSION_EXPIRED);
    }
    return data.session.user.id;
  },

  async currentRole() {
    const uid = await realApi.currentUserId();
    const row = rows<{ role: Role } | null>(await sb().from("profiles").select("role").eq("id", uid).maybeSingle());
    if (!row) throw new Error("Your account has no profile. Ask the admin to check it.");
    return row.role;
  },

  async listMyScores() {
    const uid = await realApi.currentUserId();
    return rows<ScoreRow[]>(await sb().from("r2_scores").select("*").eq("judge_id", uid));
  },

  // Always written with the signed-in judge's own id (RLS also enforces it).
  async saveScore(s) {
    const uid = await realApi.currentUserId();
    rows(
      await sb()
        .from("r2_scores")
        .upsert(
          {
            judge_id: uid,
            team_id: s.team_id,
            presence: s.presence,
            integration: s.integration,
            cohesion: s.cohesion,
            polish: s.polish,
            demo: s.demo,
            notes: s.notes,
          },
          { onConflict: "judge_id,team_id" },
        ),
      "score",
    );
  },
};
