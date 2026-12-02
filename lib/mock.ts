import type {
  DisplayState,
  EventStateRow,
  ProfileRow,
  R1GridCell,
  R1LeaderboardRow,
  R2LeaderboardRow,
  R3LeaderboardRow,
  Role,
  TeamRow,
  TeamState,
} from '@/lib/types';

/**
 * Explicit development-only mock gate.
 * Never returns true in production and never activates as a silent fallback.
 */
export function isDevMockEnabled(): boolean {
  return (
    process.env.NODE_ENV === 'development' &&
    process.env.NEXT_PUBLIC_USE_MOCKS === 'true'
  );
}

const nowIso = () => new Date().toISOString();
const plusMinutesIso = (minutes: number) =>
  new Date(Date.now() + minutes * 60_000).toISOString();
const minusMinutesIso = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

export const MOCK_PROFILES: Record<Role, ProfileRow> = {
  admin: {
    id: '00000000-0000-0000-0000-000000000001',
    role: 'admin',
    team_id: null,
    display_name: 'Event Admin (Mock)',
  },
  validator: {
    id: '00000000-0000-0000-0000-000000000002',
    role: 'validator',
    team_id: null,
    display_name: 'Validator Desk (Mock)',
  },
  judge: {
    id: '00000000-0000-0000-0000-000000000003',
    role: 'judge',
    team_id: null,
    display_name: 'Judge Panel (Mock)',
  },
  auctioneer: {
    id: '00000000-0000-0000-0000-000000000004',
    role: 'auctioneer',
    team_id: null,
    display_name: 'Auctioneer Desk (Mock)',
  },
  display: {
    id: '00000000-0000-0000-0000-000000000005',
    role: 'display',
    team_id: null,
    display_name: 'Main Projector (Mock)',
  },
  team: {
    id: '00000000-0000-0000-0000-000000000006',
    role: 'team',
    team_id: 7,
    display_name: 'T07 — Null Pointers (Mock)',
  },
};

export const MOCK_TEAMS: TeamRow[] = [
  {
    id: 3,
    code: 'T03',
    name: 'Stack Overflow',
    members: 'Aarav, Diya',
    checked_in: true,
    round_reached: 3,
    created_at: minusMinutesIso(180),
  },
  {
    id: 7,
    code: 'T07',
    name: 'Null Pointers',
    members: 'Rohan, Meera',
    checked_in: true,
    round_reached: 2,
    created_at: minusMinutesIso(180),
  },
  {
    id: 12,
    code: 'T12',
    name: 'Binary Searchers',
    members: 'Kabir, Ananya',
    checked_in: false,
    round_reached: 1,
    created_at: minusMinutesIso(180),
  },
];

export const MOCK_EVENT_STATE: EventStateRow = {
  id: 1,
  round: 2,
  timer_label: 'Round 2 Build Window',
  timer_ends_at: plusMinutesIso(42),
  paused_at: null,
  r1_open: false,
  r1_deadline: null,
  r2_open: true,
  r2_deadline: plusMinutesIso(42),
  r1_frozen: true,
  r2_frozen: false,
  r3_frozen: false,
  board: 'r2',
  r3_credits: 1000,
  r3_increment: 10,
  r1_qualify_n: 30,
  r2_qualify_n: 15,
  updated_at: nowIso(),
};

export function getMockDisplayState(): DisplayState {
  return {
    server_now: nowIso(),
    event: {
      round: 2,
      paused_at: null,
      r1_open: false,
      r1_deadline: null,
      r2_open: true,
      r2_deadline: plusMinutesIso(42),
      board: 'r2',
    },
    timer: {
      label: 'Round 2 Build Window',
      ends_at: plusMinutesIso(42),
      paused_at: null,
    },
    drops: {
      latest: {
        id: 3,
        title: 'Drop #3 — Live Telemetry',
        body: 'Expose a read-only status feed that survives refresh.',
        release_at: minusMinutesIso(8),
      },
      total: 8,
      next_at: plusMinutesIso(12),
    },
    lot: null,
    leaderboard: {
      board: 'r2',
      qualify_n: 15,
      rows: [
        {
          rank: 1,
          code: 'T03',
          name: 'Stack Overflow',
          theme: 'Civic Logistics',
          avg_total: 46.5,
          avg_integration: 19.0,
          judges: 2,
          qualified: true,
        },
        {
          rank: 2,
          code: 'T07',
          name: 'Null Pointers',
          theme: 'Campus Transit',
          avg_total: 42.0,
          avg_integration: 17.5,
          judges: 2,
          qualified: true,
        },
      ],
    },
  };
}

export function getMockTeamState(): TeamState {
  return {
    server_now: nowIso(),
    team: {
      id: 7,
      code: 'T07',
      name: 'Null Pointers',
      round_reached: 2,
    },
    event: {
      round: 2,
      paused_at: null,
      r2_open: true,
      r2_deadline: plusMinutesIso(42),
      r2_frozen: false,
    },
    timer: {
      label: 'Round 2 Build Window',
      ends_at: plusMinutesIso(42),
      paused_at: null,
    },
    r2: {
      qualified: true,
      themes: [
        {
          id: 1,
          title: 'Campus Transit',
          description: 'Real-time shuttle coordination and accessibility routing.',
        },
        {
          id: 2,
          title: 'Civic Logistics',
          description: 'Dispatch and inventory reconciliation under intermittent links.',
        },
      ],
      drops: [
        {
          id: 3,
          title: 'Drop #3 — Live Telemetry',
          body: 'Expose a read-only status feed that survives refresh.',
          asset_url: null,
          release_at: minusMinutesIso(8),
        },
        {
          id: 2,
          title: 'Drop #2 — Audit Trail',
          body: 'Log state transitions with actor and timestamp.',
          asset_url: null,
          release_at: minusMinutesIso(23),
        },
      ],
      drops_total: 8,
      entry: {
        theme_id: 1,
        theme_title: 'Campus Transit',
        url: null,
        note: null,
        submitted_at: null,
      },
    },
  };
}

export const MOCK_R1_GRID: R1GridCell[] = Array.from({ length: 15 }, (_, idx) => ({
  idx,
  value: `VAL-${String(idx + 1).padStart(2, '0')}`,
  claimed_question: idx < 3 ? idx + 1 : null,
}));

export const MOCK_R1_LEADERBOARD: R1LeaderboardRow[] = [
  {
    team_id: 3,
    code: 'T03',
    name: 'Stack Overflow',
    score: 7,
    submitted_at: minusMinutesIso(95),
    rank: 1,
  },
  {
    team_id: 7,
    code: 'T07',
    name: 'Null Pointers',
    score: 6,
    submitted_at: minusMinutesIso(91),
    rank: 2,
  },
];

export const MOCK_R2_LEADERBOARD: R2LeaderboardRow[] = [
  {
    team_id: 3,
    code: 'T03',
    name: 'Stack Overflow',
    theme: 'Civic Logistics',
    url: 'https://example.invalid/t03',
    avg_total: 46.5,
    avg_integration: 19.0,
    judges: 2,
    rank: 1,
  },
  {
    team_id: 7,
    code: 'T07',
    name: 'Null Pointers',
    theme: 'Campus Transit',
    url: 'https://example.invalid/t07',
    avg_total: 42.0,
    avg_integration: 17.5,
    judges: 2,
    rank: 2,
  },
];

export const MOCK_R3_LEADERBOARD: R3LeaderboardRow[] = [
  {
    team_id: 3,
    code: 'T03',
    name: 'Stack Overflow',
    points: 240,
    solves: 2,
    credits_left: 650,
    rank: 1,
  },
];

export function mockRpc<T = unknown>(
  rpcName: string,
  args?: Record<string, unknown>,
): T {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('Mocks are only permitted in development mode');
  }

  switch (rpcName) {
    case 'server_now':
      return nowIso() as T;
    case 'display_state':
      return getMockDisplayState() as T;
    case 'team_state':
      return getMockTeamState() as T;
    case 'r1_grid':
      return MOCK_R1_GRID as T;
    case 'r1_leaderboard':
      return MOCK_R1_LEADERBOARD as T;
    case 'r2_leaderboard':
      return MOCK_R2_LEADERBOARD as T;
    case 'r3_leaderboard':
      return MOCK_R3_LEADERBOARD as T;
    case 'timer_start': {
      const secs = typeof args?.p_seconds === 'number' ? args.p_seconds : 0;
      return (secs > 0 ? new Date(Date.now() + secs * 1000).toISOString() : null) as T;
    }
    case 'event_pause':
      return nowIso() as T;
    case 'event_resume':
      return 30 as T;
    case 'set_checked_in':
      return Boolean(args?.p_value) as T;
    case 'set_qualified':
      return (Array.isArray(args?.p_team_ids) ? args.p_team_ids.length : 0) as T;
    case 'round_open':
    case 'round_close':
    case 'set_board':
    case 'set_frozen':
      return null as T;
    default:
      throw new Error(`No development mock defined for RPC "${rpcName}"`);
  }
}
