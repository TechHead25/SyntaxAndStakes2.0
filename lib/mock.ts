import type {
  BoardKind,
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

export const MOCK_STAFF_LIST: ProfileRow[] = [
  MOCK_PROFILES.admin,
  MOCK_PROFILES.validator,
  MOCK_PROFILES.judge,
  MOCK_PROFILES.auctioneer,
  MOCK_PROFILES.display,
];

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

// Mutable in-memory dev fixture state (used only when NEXT_PUBLIC_USE_MOCKS=true in development).
const devEventState: EventStateRow = { ...MOCK_EVENT_STATE };
const devTeams: TeamRow[] = MOCK_TEAMS.map((t) => ({ ...t }));
const devR1Results = new Map<number, {
  score: number;
  submitted_at: string;
  entered_by: string;
  entered_by_name: string;
  updated_at: string;
}>();

export function getMockEventState(): EventStateRow {
  return { ...devEventState };
}

export function getMockTeams(): TeamRow[] {
  return devTeams.map((t) => ({ ...t }));
}

export function getMockDisplayState(): DisplayState {
  const board = devEventState.board;
  let leaderboard: DisplayState['leaderboard'] = null;

  if (board === 'r1') {
    leaderboard = {
      board: 'r1',
      qualify_n: devEventState.r1_qualify_n,
      rows: getMockR1Results().map((r) => {
        const team = devTeams.find((t) => t.id === r.team_id);
        return {
          rank: r.rank,
          code: r.code,
          name: r.name,
          score: r.score,
          submitted_at: r.submitted_at,
          entered: r.score !== null,
          qualified: (team?.round_reached ?? 1) >= 2,
        };
      }),
    };
  } else if (board === 'r2') {
    leaderboard = {
      board: 'r2',
      qualify_n: devEventState.r2_qualify_n,
      rows: MOCK_R2_LEADERBOARD.map((r) => {
        const team = devTeams.find((t) => t.id === r.team_id);
        return {
          rank: r.rank,
          code: r.code,
          name: r.name,
          theme: r.theme,
          avg_total: r.avg_total,
          avg_integration: r.avg_integration,
          judges: r.judges,
          qualified: (team?.round_reached ?? 1) >= 3,
        };
      }),
    };
  } else if (board === 'r3') {
    leaderboard = {
      board: 'r3',
      qualify_n: null,
      rows: MOCK_R3_LEADERBOARD.map((r) => ({
        rank: r.rank,
        code: r.code,
        name: r.name,
        points: r.points,
        solves: r.solves,
        credits_left: r.credits_left,
      })),
    };
  }

  return {
    server_now: nowIso(),
    event: {
      round: devEventState.round,
      paused_at: devEventState.paused_at,
      r1_open: devEventState.r1_open,
      r1_deadline: devEventState.r1_deadline,
      r2_open: devEventState.r2_open,
      r2_deadline: devEventState.r2_deadline,
      board: devEventState.board,
    },
    timer: {
      label: devEventState.timer_label,
      ends_at: devEventState.timer_ends_at,
      paused_at: devEventState.paused_at,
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
    leaderboard,
  };
}

export function getMockTeamState(): TeamState {
  const result = devR1Results.get(7);
  const leaderboard = getMockR1Results()
    .filter((r) => r.score !== null)
    .map((r, index) => ({
      rank: index + 1,
      code: r.code,
      name: r.name,
      score: r.score as number,
      submitted_at: r.submitted_at as string,
    }));
  return {
    server_now: nowIso(),
    team: {
      id: 7,
      code: 'T07',
      name: 'Null Pointers',
      round_reached: 2,
    },
    event: {
      round: devEventState.round,
      paused_at: devEventState.paused_at,
      r2_open: devEventState.r2_open,
      r2_deadline: devEventState.r2_deadline,
      r2_frozen: devEventState.r2_frozen,
    },
    timer: {
      label: devEventState.timer_label,
      ends_at: devEventState.timer_ends_at,
      paused_at: devEventState.paused_at,
    },
    r1: {
      result: {
        entered: Boolean(result),
        score: result?.score ?? null,
        submitted_at: result?.submitted_at ?? null,
        rank: result ? leaderboard.find((row) => row.code === 'T07')?.rank ?? null : null,
      },
      leaderboard: devEventState.board === 'r1' ? leaderboard : null,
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
          description:
            'Dispatch and inventory reconciliation under intermittent links.',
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

export const MOCK_R1_GRID: R1GridCell[] = Array.from(
  { length: 15 },
  (_, idx) => ({
    idx,
    value: `VAL-${String(idx + 1).padStart(2, '0')}`,
    claimed_question: idx < 3 ? idx + 1 : null,
  }),
);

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
  {
    team_id: 12,
    code: 'T12',
    name: 'Binary Searchers',
    score: 6,
    submitted_at: minusMinutesIso(91),
    rank: 2,
  },
];

export function getMockR1Results(): Array<R1LeaderboardRow & {
  entered_by: string | null;
  entered_by_name: string | null;
  updated_at: string | null;
}> {
  return devTeams
    .map((team) => {
      const result = devR1Results.get(team.id);
      return {
        team_id: team.id,
        code: team.code,
        name: team.name,
        score: result?.score ?? null,
        submitted_at: result?.submitted_at ?? null,
        rank: null,
        entered: Boolean(result),
        entered_by: result?.entered_by ?? null,
        entered_by_name: result?.entered_by_name ?? null,
        updated_at: result?.updated_at ?? null,
      };
    })
    .sort((a, b) => {
      if (a.score === null && b.score === null) return a.code.localeCompare(b.code);
      if (a.score === null) return 1;
      if (b.score === null) return -1;
      return b.score - a.score ||
        Date.parse(a.submitted_at ?? '') - Date.parse(b.submitted_at ?? '') ||
        a.code.localeCompare(b.code);
    })
    .map((row, index) => ({
      ...row,
      rank: row.score === null ? null : index + 1,
    }));
}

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

function shiftIso(iso: string | null, deltaMs: number, pivotMs: number): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms) || ms <= pivotMs) return iso;
  return new Date(ms + deltaMs).toISOString();
}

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
      return getMockR1Results() as T;
    case 'r1_results_admin':
      return getMockR1Results() as T;
    case 'r1_record_result': {
      const teamId = Number(args?.p_team);
      const score = Number(args?.p_score);
      const submittedAt = String(args?.p_at ?? '');
      const team = devTeams.find((item) => item.id === teamId);
      if (!team) throw new Error('Team not found');
      if (!Number.isInteger(score) || score < 0 || score > 7) {
        throw new Error('Score must be an integer from 0 to 7');
      }
      if (!submittedAt || Date.parse(submittedAt) > Date.now()) {
        throw new Error('Submission time is in the future');
      }
      const updatedAt = nowIso();
      devR1Results.set(teamId, {
        score,
        submitted_at: submittedAt,
        entered_by: MOCK_PROFILES.admin.id,
        entered_by_name: MOCK_PROFILES.admin.display_name,
        updated_at: updatedAt,
      });
      return getMockR1Results().find((row) => row.team_id === teamId) as T;
    }
    case 'r2_leaderboard':
      return MOCK_R2_LEADERBOARD.filter((r) => {
        const team = devTeams.find((t) => t.id === r.team_id);
        return (team?.round_reached ?? 1) >= 2;
      }) as T;
    case 'r3_leaderboard':
      return MOCK_R3_LEADERBOARD.filter((r) => {
        const team = devTeams.find((t) => t.id === r.team_id);
        return (team?.round_reached ?? 1) >= 3;
      }) as T;
    case 'timer_start': {
      const secs = typeof args?.p_seconds === 'number' ? args.p_seconds : 0;
      const label =
        typeof args?.p_label === 'string' && args.p_label.trim()
          ? args.p_label.trim()
          : null;
      if (secs <= 0) {
        devEventState.timer_label = null;
        devEventState.timer_ends_at = null;
        devEventState.updated_at = nowIso();
        return null as T;
      }
      const baseMs = devEventState.paused_at
        ? Date.parse(devEventState.paused_at)
        : Date.now();
      const endsAt = new Date(baseMs + secs * 1000).toISOString();
      devEventState.timer_label = label;
      devEventState.timer_ends_at = endsAt;
      devEventState.updated_at = nowIso();
      return endsAt as T;
    }
    case 'event_pause': {
      if (devEventState.paused_at) {
        throw new Error('The event is already paused');
      }
      const pausedAt = nowIso();
      devEventState.paused_at = pausedAt;
      devEventState.updated_at = pausedAt;
      return pausedAt as T;
    }
    case 'event_resume': {
      if (!devEventState.paused_at) {
        throw new Error('The event is not paused');
      }
      const pivotMs = Date.parse(devEventState.paused_at);
      const deltaMs = Math.max(0, Date.now() - pivotMs);
      devEventState.timer_ends_at = shiftIso(
        devEventState.timer_ends_at,
        deltaMs,
        pivotMs,
      );
      devEventState.r1_deadline = shiftIso(
        devEventState.r1_deadline,
        deltaMs,
        pivotMs,
      );
      devEventState.r2_deadline = shiftIso(
        devEventState.r2_deadline,
        deltaMs,
        pivotMs,
      );
      devEventState.paused_at = null;
      devEventState.updated_at = nowIso();
      return Math.floor(deltaMs / 1000) as T;
    }
    case 'round_open': {
      const round = Number(args?.p_round) as 1 | 2 | 3;
      const mins =
        typeof args?.p_minutes === 'number' && args.p_minutes > 0
          ? args.p_minutes
          : null;
      const baseMs = devEventState.paused_at
        ? Date.parse(devEventState.paused_at)
        : Date.now();
      const deadline = mins ? new Date(baseMs + mins * 60_000).toISOString() : null;
      devEventState.round = round;
      if (round === 1) {
        devEventState.r1_open = true;
        devEventState.r1_deadline = deadline;
      } else if (round === 2) {
        devEventState.r2_open = true;
        devEventState.r2_deadline = deadline;
      }
      devEventState.updated_at = nowIso();
      return null as T;
    }
    case 'round_close': {
      const round = Number(args?.p_round);
      if (round === 1) devEventState.r1_open = false;
      if (round === 2) devEventState.r2_open = false;
      devEventState.updated_at = nowIso();
      return null as T;
    }
    case 'set_board': {
      devEventState.board = (args?.p_board as BoardKind | null) ?? null;
      devEventState.updated_at = nowIso();
      return null as T;
    }
    case 'set_frozen': {
      const round = Number(args?.p_round);
      const frozen = Boolean(args?.p_frozen);
      if (round === 1) devEventState.r1_frozen = frozen;
      if (round === 2) devEventState.r2_frozen = frozen;
      if (round === 3) devEventState.r3_frozen = frozen;
      devEventState.updated_at = nowIso();
      return null as T;
    }
    case 'set_checked_in': {
      const teamId = Number(args?.p_team);
      const value = Boolean(args?.p_value);
      const team = devTeams.find((t) => t.id === teamId);
      if (!team) throw new Error('Team not found');
      team.checked_in = value;
      return value as T;
    }
    case 'set_qualified': {
      const round = Number(args?.p_round) as 2 | 3;
      const ids = Array.isArray(args?.p_team_ids)
        ? args.p_team_ids.map(Number)
        : [];
      for (const team of devTeams) {
        if (ids.includes(team.id) && team.round_reached < round) {
          team.round_reached = round;
        } else if (!ids.includes(team.id) && team.round_reached >= round) {
          team.round_reached = (round - 1) as 1 | 2;
        }
      }
      return devTeams.filter((t) => t.round_reached >= round).length as T;
    }
    default:
      throw new Error(`No development mock defined for RPC "${rpcName}"`);
  }
}
