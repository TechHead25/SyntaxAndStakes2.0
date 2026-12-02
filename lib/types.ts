export type Role =
  | 'admin'
  | 'validator'
  | 'judge'
  | 'auctioneer'
  | 'display'
  | 'team';

export const ALL_ROLES: readonly Role[] = [
  'admin',
  'validator',
  'judge',
  'auctioneer',
  'display',
  'team',
] as const;

export const ROLE_HOME: Record<Role, string> = {
  admin: '/admin',
  validator: '/validator',
  judge: '/judge',
  auctioneer: '/auctioneer',
  display: '/display',
  team: '/team',
};

export interface ProfileRow {
  id: string;
  role: Role;
  team_id: number | null;
  display_name: string;
  created_at?: string;
}

export interface TeamRow {
  id: number;
  code: string;
  name: string;
  members: string;
  checked_in: boolean;
  round_reached: 1 | 2 | 3;
  created_at: string;
}

export type BoardKind = 'r1' | 'r2' | 'r3';

export interface EventStateRow {
  id: 1;
  round: 0 | 1 | 2 | 3;
  timer_label: string | null;
  timer_ends_at: string | null;
  paused_at: string | null;
  r1_open: boolean;
  r1_deadline: string | null;
  r2_open: boolean;
  r2_deadline: string | null;
  r1_frozen: boolean;
  r2_frozen: boolean;
  r3_frozen: boolean;
  board: BoardKind | null;
  r3_credits: number;
  r3_increment: number;
  r1_qualify_n: number;
  r2_qualify_n: number;
  updated_at: string;
}

export interface TimerState {
  label: string | null;
  ends_at: string | null;
  paused_at: string | null;
}

export type LotType = 'priority' | 'hint';
export type LotStatus = 'draft' | 'bidding' | 'awarded' | 'solving' | 'closed';

export interface DisplayLot {
  id: number;
  seq: number;
  lot_type: LotType;
  status: LotStatus;
  teaser: string;
  bid_round: number;
  bid_ends_at: string | null;
  winner?: { code: string; name: string } | null;
  winning_bid?: number | null;
  title?: string;
  prompt?: string;
  solve_ends_at?: string | null;
  priority_ends_at?: string | null;
}

export interface DisplayR1Row {
  rank: number | null;
  code: string;
  name: string;
  score: number | null;
  submitted_at: string | null;
  entered: boolean;
  qualified: boolean;
}

export interface DisplayR2Row {
  rank: number;
  code: string;
  name: string;
  theme: string | null;
  avg_total: number | null;
  avg_integration: number | null;
  judges: number;
  qualified: boolean;
}

export interface DisplayR3Row {
  rank: number;
  code: string;
  name: string;
  points: number;
  solves: number;
  credits_left: number;
}

export type DisplayLeaderboard =
  | {
      board: 'r1';
      qualify_n: number;
      rows: DisplayR1Row[];
    }
  | {
      board: 'r2';
      qualify_n: number;
      rows: DisplayR2Row[];
    }
  | {
      board: 'r3';
      qualify_n: null;
      rows: DisplayR3Row[];
    };

export interface DisplayState {
  server_now: string;
  event: {
    round: number;
    paused_at: string | null;
    r1_open: boolean;
    r1_deadline: string | null;
    r2_open: boolean;
    r2_deadline: string | null;
    board: BoardKind | null;
  };
  timer: TimerState;
  drops: {
    latest: {
      id: number;
      title: string;
      body: string;
      release_at: string;
    } | null;
    total: number;
    next_at: string | null;
  };
  lot: DisplayLot | null;
  leaderboard: DisplayLeaderboard | null;
}

export interface TeamState {
  server_now: string;
  team: {
    id: number;
    code: string;
    name: string;
    round_reached: number;
  };
  event: {
    round: number;
    paused_at: string | null;
    r2_open: boolean;
    r2_deadline: string | null;
    r2_frozen: boolean;
  };
  timer: TimerState;
  r1: {
    result: {
      entered: boolean;
      score: number | null;
      submitted_at: string | null;
      rank: number | null;
    };
    leaderboard: Array<{
      rank: number;
      code: string;
      name: string;
      score: number;
      submitted_at: string;
    }> | null;
  };
  r2: {
    qualified: boolean;
    themes: Array<{ id: number; title: string; description: string }>;
    drops: Array<{
      id: number;
      title: string;
      body: string;
      asset_url: string | null;
      release_at: string;
    }>;
    drops_total: number;
    entry: {
      theme_id: number | null;
      theme_title: string | null;
      url: string | null;
      note: string | null;
      submitted_at: string | null;
    } | null;
  };
}

export interface R1GridCell {
  idx: number;
  value: string;
  claimed_question: number | null;
}

export interface R1LeaderboardRow {
  team_id: number;
  code: string;
  name: string;
  score: number | null;
  submitted_at: string | null;
  rank: number | null;
  entered?: boolean;
}

export interface R2LeaderboardRow {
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

export interface R3LeaderboardRow {
  team_id: number;
  code: string;
  name: string;
  points: number;
  solves: number;
  credits_left: number;
  rank: number;
}
