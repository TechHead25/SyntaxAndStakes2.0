// Round 3 (M5) shapes. Mirrors supabase/schema.sql + supabase/m5_round3.sql.

export type LotType = 'priority' | 'hint';
export type LotStatus = 'draft' | 'bidding' | 'awarded' | 'solving' | 'closed';
export type Verdict = 'correct' | 'incorrect';
export type LifelineKind = 'hint' | 'time';
export type AnswerMode = 'winner_only' | 'priority_then_all';
export type CloseBiddingResult = 'won' | 'rebid' | 'none';

export interface R3Settings {
  credits: number;
  increment: number;
  riddle_mode: boolean;
  answer_mode: AnswerMode;
  lifelines_on: boolean;
  hint_cost: number;
  time_cost: number;
  time_seconds: number;
  bid_seconds: number;
  rebid_seconds: number;
  priority_seconds: number;
  solve_seconds: number;
}

/** Columns saved to event_state (settings form). */
export interface R3SettingsColumns {
  r3_credits: number;
  r3_increment: number;
  r3_riddle_mode: boolean;
  r3_answer_mode: AnswerMode;
  r3_lifelines_on: boolean;
  r3_hint_cost: number;
  r3_time_cost: number;
  r3_time_seconds: number;
  r3_bid_seconds: number;
  r3_rebid_seconds: number;
  r3_priority_seconds: number;
  r3_solve_seconds: number;
}

export interface R3Lot {
  id: number;
  seq: number;
  title: string;
  teaser: string;
  prompt: string;
  lot_type: LotType;
  hint: string;
  bid_seconds: number | null;
  solve_seconds: number | null;
  status: LotStatus;
  bid_round: number;
  eligible_team_ids: number[] | null;
  winner_team_id: number | null;
  winner_code: string | null;
  winning_bid: number | null;
  bid_ends_at: string | null;
  solve_ends_at: string | null;
  priority_ends_at: string | null;
  updated_at: string;
}

/** Editable content columns (M1 grants only these). */
export interface R3LotDraft {
  seq: number;
  title: string;
  teaser: string;
  prompt: string;
  lot_type: LotType;
  hint: string;
  bid_seconds: number | null;
  solve_seconds: number | null;
}

export interface R3ConsoleTeam {
  team_id: number;
  code: string;
  name: string;
  points: number;
  solves: number;
  wallet: number;
  rank: number;
  lots_won: number;
  lifeline_spend: number;
}

export interface R3Bid {
  id: number;
  team_id: number;
  bid_round: number;
  amount: number;
  entered_at: string;
  entered_by: string | null;
}

export interface R3Answer {
  team_id: number;
  answer: string;
  answered_at: string;
  verdict: Verdict | null;
  entered_by: string | null;
  judged_by: string | null;
  fastest: boolean;
}

export interface R3Lifeline {
  team_id: number;
  kind: LifelineKind;
  cost: number;
  extra_seconds: number;
  used_at: string;
  entered_by: string | null;
}

export interface R3ConsoleState {
  server_now: string;
  live_id: number | null;
  selected_id: number | null;
  event: {
    round: number;
    paused_at: string | null;
    frozen: boolean;
    board: 'r1' | 'r2' | 'r3' | null;
    timer_label: string | null;
    timer_ends_at: string | null;
  };
  settings: R3Settings;
  lots: R3Lot[];
  teams: R3ConsoleTeam[];
  bids: R3Bid[];
  answers: R3Answer[];
  lifelines: R3Lifeline[];
}

export interface R3TeamLot {
  id: number;
  seq: number;
  lot_type: LotType;
  status: LotStatus;
  bid_round: number;
  bid_ends_at: string | null;
  riddle: string | null;
  title: string | null;
  prompt: string | null;
  hint: string | null;
  has_hint: boolean;
  solve_ends_at: string | null;
  priority_ends_at: string | null;
  my_deadline: string | null;
  can_bid: boolean;
  is_rebid: boolean;
  in_rebid: boolean;
  my_bid: number | null;
  bids_in: number;
  winner: { code: string; name: string } | null;
  winning_bid: number | null;
  i_won: boolean;
  can_answer: boolean;
  answer_block: string | null;
  my_answer: { answer: string; answered_at: string; verdict: Verdict | null } | null;
  lifelines: Array<{ kind: LifelineKind; cost: number; extra_seconds: number; used_at: string }>;
}

export interface R3TeamHistoryRow {
  seq: number;
  title: string;
  winner_code: string | null;
  winning_bid: number | null;
  i_won: boolean;
  my_verdict: Verdict | null;
  lifeline_spend: number;
}

export interface R3BoardRow {
  rank: number;
  code: string;
  name: string;
  points: number;
  solves: number;
  credits_left: number;
}

export interface R3TeamState {
  server_now: string;
  in_round3: boolean;
  team: { id: number; code: string; name: string };
  event: { round: number; paused_at: string | null; frozen?: boolean };
  wallet?: number;
  points?: number;
  solves?: number;
  rank?: number | null;
  settings?: Omit<R3Settings, 'bid_seconds' | 'rebid_seconds' | 'priority_seconds' | 'solve_seconds'>;
  lot?: R3TeamLot | null;
  lots_total?: number;
  lots_closed?: number;
  history?: R3TeamHistoryRow[];
  leaderboard?: R3BoardRow[] | null;
}

export interface R3AuditRow {
  id: number;
  at: string;
  actor_role: string | null;
  table_name: string;
  op: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}
