// Round 2 data shapes. These mirror supabase/schema.sql (M1) exactly:
// tables r2_themes, r2_drops, r2_entries, r2_assignments, r2_scores,
// the team_state() feed and the r2_leaderboard() rows.

export type Iso = string;

export type Role = "admin" | "validator" | "judge" | "auctioneer" | "display" | "team";

export interface Theme {
  id: number;
  title: string;
  description: string;
}

export interface Drop {
  id: number; // 1–8
  title: string;
  body: string;
  asset_url: string | null;
  release_at: Iso | null; // null = not scheduled
}

export type DropContent = Pick<Drop, "title" | "body" | "asset_url">;

/** team_state().r2.entry */
export interface TeamEntry {
  theme_id: number | null;
  theme_title: string | null;
  url: string | null;
  note: string | null;
  submitted_at: Iso | null;
}

/** Shape returned by rpc('team_state'). */
export interface TeamState {
  server_now: Iso;
  team: { id: number; code: string; name: string; round_reached: number };
  event: {
    round: number;
    paused_at: Iso | null;
    r2_open: boolean;
    r2_deadline: Iso | null;
    r2_frozen: boolean;
    /** From migration 001; absent before it is installed (selection then follows r2_open). */
    r2_themes_open?: boolean;
  };
  timer: { label: string | null; ends_at: Iso | null; paused_at: Iso | null };
  r2: {
    qualified: boolean;
    themes: Theme[];
    drops: (Drop & { release_at: Iso })[];
    drops_total: number;
    entry: TeamEntry | null;
  };
}

/** The event_state columns Round 2 screens read (staff only). */
export interface EventState {
  round: number;
  paused_at: Iso | null;
  r2_open: boolean;
  r2_deadline: Iso | null;
  r2_frozen: boolean;
  r2_qualify_n: number;
  timer_label: string | null;
  timer_ends_at: Iso | null;
  board: "r1" | "r2" | "r3" | null;
  /** From migration 001; undefined before it is installed. */
  r2_themes_open?: boolean;
}

/** audit_log rows (admin read only; written by M1's triggers). */
export interface AuditRow {
  id: number;
  at: Iso;
  actor: string | null;
  actor_role: string | null;
  table_name: string;
  op: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export interface FinalizeResult {
  qualified: number;
  team_ids: number[];
}

export interface TeamRow {
  id: number;
  code: string;
  name: string;
  round_reached: number;
}

export interface EntryRow {
  team_id: number;
  theme_id: number | null;
  url: string | null;
  note: string | null;
  submitted_at: Iso | null;
  submitted_by: string | null;
  updated_at: Iso;
}

export interface StaffProfile {
  id: string;
  role: Exclude<Role, "team">;
  display_name: string;
}

export interface Assignment {
  team_id: number;
  judge_id: string;
}

export interface ScoreFields {
  presence: number[]; // 8 × 0–3
  integration: number[]; // 8 × 0–3
  cohesion: number; // 0–5
  polish: number; // 0–4
  demo: number; // 0–3
  notes: string;
}

export interface ScoreInput extends ScoreFields {
  team_id: number;
}

export interface ScoreRow extends ScoreInput {
  judge_id: string;
  updated_at: Iso;
}

/** Row returned by rpc('r2_leaderboard'). */
export interface BoardRow {
  team_id: number;
  code: string;
  name: string;
  theme: string | null;
  url: string | null;
  avg_total: number | null;
  avg_integration: number | null;
  judges: number;
  rank: number;
}
