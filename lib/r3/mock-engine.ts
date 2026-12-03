'use client';

/**
 * Development-only Round 3 simulator (NEXT_PUBLIC_USE_MOCKS=true).
 *
 * Mirrors the rules in supabase/schema.sql + supabase/m5_round3.sql closely
 * enough to rehearse the whole lot flow in the browser. State lives in
 * localStorage and is broadcast between tabs, so the admin panel, the
 * auctioneer console and several team panels stay in sync while testing.
 * Never used in production: lib/r3/api.ts only routes here when
 * isDevMockEnabled() is true.
 */

import type {
  CloseBiddingResult,
  LifelineKind,
  R3AuditRow,
  R3ConsoleState,
  R3Lot,
  R3LotDraft,
  R3SettingsColumns,
  R3TeamState,
  Verdict,
} from './types';

export interface MockActor {
  role: 'admin' | 'auctioneer' | 'team';
  name: string;
  teamId?: number;
}

interface MockTeam {
  id: number;
  code: string;
  name: string;
}

interface MockBid {
  id: number;
  challenge_id: number;
  team_id: number;
  bid_round: number;
  amount: number;
  entered_at: string;
  entered_by: string;
}

interface MockAnswer {
  challenge_id: number;
  team_id: number;
  answer: string;
  answered_at: string;
  verdict: Verdict | null;
  entered_by: string;
  judged_by: string | null;
}

interface MockLifeline {
  challenge_id: number;
  team_id: number;
  kind: LifelineKind;
  cost: number;
  extra_seconds: number;
  used_at: string;
  entered_by: string;
}

type MockLot = Omit<R3Lot, 'winner_code'>;

interface MockDb {
  version: 1;
  settings: R3SettingsColumns;
  frozen: boolean;
  board: 'r1' | 'r2' | 'r3' | null;
  teams: MockTeam[];
  lots: MockLot[];
  bids: MockBid[];
  answers: MockAnswer[];
  lifelines: MockLifeline[];
  audit: R3AuditRow[];
  nextId: number;
}

const STORAGE_KEY = 'ss_dev_mock_r3_v1';
const CHANNEL = 'ss_dev_mock_r3';

const TEAM_NAMES = [
  'Stack Smashers', 'Null Pointers', 'Binary Bandits', 'Segfault Squad', 'Lambda Lords',
  'Heap Hustlers', 'Byte Me', 'Recursive Rebels', 'Kernel Panic', 'Git Pushers',
  'Async Avengers', 'Cache Me', 'Bit Flippers', 'Syntax Sinners', 'Root Access',
];

function seedLots(): MockLot[] {
  const now = new Date().toISOString();
  const base = {
    status: 'draft' as const, bid_round: 1, eligible_team_ids: null, winner_team_id: null,
    winning_bid: null, bid_ends_at: null, solve_ends_at: null, priority_ends_at: null,
    updated_at: now, bid_seconds: null, solve_seconds: null,
  };
  return [
    { ...base, id: 1, seq: 1, lot_type: 'priority', title: 'Palindrome Pairs',
      teaser: 'I read the same from both ends, yet I hide in pairs. Find me.',
      prompt: 'Given a list of words, return every pair (i, j) where words[i] + words[j] is a palindrome.',
      hint: 'Use a hash map of reversed words and check prefixes/suffixes.' },
    { ...base, id: 2, seq: 2, lot_type: 'hint', title: 'Matrix Spiral',
      teaser: 'I walk the edges and never step twice, spiralling inward like water down a drain.',
      prompt: 'Return the elements of an m × n matrix in clockwise spiral order.',
      hint: 'Keep four boundaries (top, bottom, left, right) and shrink them after each pass.' },
    { ...base, id: 3, seq: 3, lot_type: 'priority', title: 'Balanced Brackets',
      teaser: 'Every opening deserves a closing. Who keeps the promises?',
      prompt: 'Check whether a string of ()[]{} is balanced. Return the index of the first error, or -1.',
      hint: 'A stack of expected closing characters solves it in one pass.' },
    { ...base, id: 4, seq: 4, lot_type: 'hint', title: 'Coin Change',
      teaser: 'Pocket full of change, fewest pieces wins.',
      prompt: 'Given coin denominations and an amount, return the fewest coins needed (or -1).',
      hint: 'Bottom-up DP: dp[x] = min(dp[x - c] + 1).' },
  ];
}

function seed(): MockDb {
  return {
    version: 1,
    settings: {
      r3_credits: 1000, r3_increment: 10, r3_riddle_mode: true, r3_answer_mode: 'winner_only',
      r3_lifelines_on: true, r3_hint_cost: 50, r3_time_cost: 50, r3_time_seconds: 60,
      r3_bid_seconds: 45, r3_rebid_seconds: 20, r3_priority_seconds: 60, r3_solve_seconds: 300,
    },
    frozen: false,
    board: null,
    teams: TEAM_NAMES.map((name, i) => ({
      id: i + 1, code: `T${String(i + 1).padStart(2, '0')}`, name,
    })),
    lots: seedLots(),
    bids: [],
    answers: [],
    lifelines: [],
    audit: [],
    nextId: 100,
  };
}

let db: MockDb | null = null;
let channel: BroadcastChannel | null = null;
const listeners = new Set<() => void>();

function load(): MockDb {
  if (db) return db;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockDb;
      if (parsed.version === 1) {
        db = parsed;
        return db;
      }
    }
  } catch {
    // fall through to seed
  }
  db = seed();
  return db;
}

function save(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // private mode: state stays in this tab only
  }
  try {
    channel?.postMessage('sync');
  } catch {
    // ignore
  }
  listeners.forEach((fn) => fn());
}

/** Re-read state written by another tab. */
function reload(): void {
  db = null;
  load();
  listeners.forEach((fn) => fn());
}

export function subscribeR3Mock(fn: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  if (!channel && 'BroadcastChannel' in window) {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = () => reload();
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) reload();
  };
  window.addEventListener('storage', onStorage);
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
}

export function resetR3Mock(): void {
  db = seed();
  save();
}

export function getMockR3Teams(): MockTeam[] {
  return load().teams.map((t) => ({ ...t }));
}

// ---------------------------------------------------------------------------
// helpers (same rules as the SQL)
// ---------------------------------------------------------------------------
function fail(msg: string): never {
  throw new Error(msg);
}
function ensure(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}
const nowIso = () => new Date().toISOString();
const plus = (secs: number, from = Date.now()) => new Date(from + secs * 1000).toISOString();
const ms = (iso: string | null) => (iso ? new Date(iso).getTime() : NaN);

function audit(actor: MockActor, table: string, op: string, oldData: unknown, newData: unknown) {
  const d = load();
  d.audit.unshift({
    id: d.nextId++,
    at: nowIso(),
    actor_role: actor.role,
    table_name: table,
    op,
    old_data: (oldData ?? null) as Record<string, unknown> | null,
    new_data: (newData ?? null) as Record<string, unknown> | null,
  });
  d.audit = d.audit.slice(0, 400);
}

function staff(actor: MockActor, roles: Array<MockActor['role']> = ['admin', 'auctioneer']) {
  ensure(roles.includes(actor.role), 'Not allowed');
}
function notFrozen() {
  ensure(!load().frozen, 'Round 3 is frozen');
}
function lot(id: number): MockLot {
  const l = load().lots.find((x) => x.id === id);
  ensure(l, 'Lot not found');
  return l;
}
function liveLot(): MockLot | null {
  const live = load().lots
    .filter((l) => l.status === 'bidding' || l.status === 'awarded' || l.status === 'solving')
    .sort((a, b) => ms(b.updated_at) - ms(a.updated_at));
  return live[0] ?? null;
}
function wallet(teamId: number): number {
  const d = load();
  const won = d.lots.filter((l) => l.winner_team_id === teamId).reduce((s, l) => s + (l.winning_bid ?? 0), 0);
  const life = d.lifelines.filter((l) => l.team_id === teamId).reduce((s, l) => s + l.cost, 0);
  return d.settings.r3_credits - won - life;
}
function extra(chId: number, teamId: number): number {
  return load().lifelines
    .filter((l) => l.challenge_id === chId && l.team_id === teamId)
    .reduce((s, l) => s + l.extra_seconds, 0);
}
function teamExists(teamId: number) {
  ensure(load().teams.some((t) => t.id === teamId), 'Team is not in Round 3');
}

function answerBlock(chId: number, teamId: number, atMs: number): string | null {
  const d = load();
  const l = d.lots.find((x) => x.id === chId);
  if (!l) return 'Lot not found';
  if (l.status !== 'solving') return 'This lot is not in solving';
  if (!d.teams.some((t) => t.id === teamId)) return 'Team is not in Round 3';
  if (d.settings.r3_answer_mode === 'winner_only') {
    if (l.winner_team_id !== teamId) return 'Only the team that won this lot may answer';
  } else if (l.priority_ends_at && atMs < ms(l.priority_ends_at) && teamId !== l.winner_team_id) {
    return 'Only the winning team may answer during the priority window';
  }
  if (l.solve_ends_at && atMs > ms(l.solve_ends_at) + extra(chId, teamId) * 1000) {
    return 'Answer was collected after the solve time ended';
  }
  return null;
}

function board() {
  const d = load();
  const correct = d.answers.filter((a) => a.verdict === 'correct');
  const fastestByLot = new Map<number, number>();
  for (const a of correct) {
    const t = ms(a.answered_at);
    const cur = fastestByLot.get(a.challenge_id);
    if (cur === undefined || t < cur) fastestByLot.set(a.challenge_id, t);
  }
  const rows = d.teams.map((t) => {
    const mine = correct.filter((a) => a.team_id === t.id);
    const fast = mine.filter((a) => fastestByLot.get(a.challenge_id) === ms(a.answered_at)).length;
    return {
      team_id: t.id, code: t.code, name: t.name,
      points: 100 * mine.length + 20 * fast, solves: mine.length, credits_left: wallet(t.id), rank: 0,
    };
  });
  const sorted = [...rows].sort(
    (a, b) => b.points - a.points || b.solves - a.solves || b.credits_left - a.credits_left,
  );
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    r.rank = prev && prev.points === r.points && prev.solves === r.solves && prev.credits_left === r.credits_left
      ? prev.rank : i + 1;
  });
  return sorted.sort((a, b) => a.rank - b.rank || a.code.localeCompare(b.code));
}

function setLot(actor: MockActor, l: MockLot, patch: Partial<MockLot>) {
  const before = { ...l };
  Object.assign(l, patch, { updated_at: nowIso() });
  audit(actor, 'r3_challenges', 'UPDATE', before, { ...l });
}

// ---------------------------------------------------------------------------
// RPC equivalents
// ---------------------------------------------------------------------------
export const r3Mock = {
  consoleState(actor: MockActor, chId: number | null): R3ConsoleState {
    staff(actor);
    const d = load();
    const live = liveLot();
    const sel = chId ?? live?.id ?? null;
    const code = (id: number | null) => d.teams.find((t) => t.id === id)?.code ?? null;
    const s = d.settings;
    const fastest = new Map<number, number>();
    d.answers.filter((a) => a.verdict === 'correct').forEach((a) => {
      const cur = fastest.get(a.challenge_id);
      if (cur === undefined || ms(a.answered_at) < cur) fastest.set(a.challenge_id, ms(a.answered_at));
    });
    return {
      server_now: nowIso(),
      live_id: live?.id ?? null,
      selected_id: sel,
      event: { round: 3, paused_at: null, frozen: d.frozen, board: d.board, timer_label: null, timer_ends_at: null },
      settings: {
        credits: s.r3_credits, increment: s.r3_increment, riddle_mode: s.r3_riddle_mode,
        answer_mode: s.r3_answer_mode, lifelines_on: s.r3_lifelines_on, hint_cost: s.r3_hint_cost,
        time_cost: s.r3_time_cost, time_seconds: s.r3_time_seconds, bid_seconds: s.r3_bid_seconds,
        rebid_seconds: s.r3_rebid_seconds, priority_seconds: s.r3_priority_seconds,
        solve_seconds: s.r3_solve_seconds,
      },
      lots: [...d.lots].sort((a, b) => a.seq - b.seq).map((l) => ({ ...l, winner_code: code(l.winner_team_id) })),
      teams: board()
        .map((b) => ({
          team_id: b.team_id, code: b.code, name: b.name, points: b.points, solves: b.solves,
          wallet: b.credits_left, rank: b.rank,
          lots_won: d.lots.filter((l) => l.winner_team_id === b.team_id).length,
          lifeline_spend: d.lifelines.filter((l) => l.team_id === b.team_id).reduce((x, l) => x + l.cost, 0),
        }))
        .sort((a, b) => a.code.localeCompare(b.code)),
      bids: d.bids
        .filter((b) => b.challenge_id === sel)
        .sort((a, b) => b.bid_round - a.bid_round || b.amount - a.amount || ms(a.entered_at) - ms(b.entered_at))
        .map((b) => ({ id: b.id, team_id: b.team_id, bid_round: b.bid_round, amount: b.amount,
                       entered_at: b.entered_at, entered_by: b.entered_by })),
      answers: d.answers
        .filter((a) => a.challenge_id === sel)
        .sort((a, b) => ms(a.answered_at) - ms(b.answered_at))
        .map((a) => ({ team_id: a.team_id, answer: a.answer, answered_at: a.answered_at, verdict: a.verdict,
                       entered_by: a.entered_by, judged_by: a.judged_by,
                       fastest: a.verdict === 'correct' && fastest.get(a.challenge_id) === ms(a.answered_at) })),
      lifelines: d.lifelines
        .filter((l) => l.challenge_id === sel)
        .map((l) => ({ team_id: l.team_id, kind: l.kind, cost: l.cost, extra_seconds: l.extra_seconds,
                       used_at: l.used_at, entered_by: l.entered_by })),
    };
  },

  openBidding(actor: MockActor, chId: number, seconds: number): string {
    staff(actor); notFrozen();
    ensure(seconds > 0, 'Bid seconds must be positive');
    const l = lot(chId);
    ensure(l.status === 'draft', `Lot ${l.seq} is ${l.status}, not draft`);
    const other = liveLot();
    ensure(!other || other.id === chId, `Lot ${other?.seq} is still in progress`);
    const ends = plus(seconds);
    setLot(actor, l, { status: 'bidding', bid_round: 1, eligible_team_ids: null, winner_team_id: null,
      winning_bid: null, bid_ends_at: ends, solve_ends_at: null, priority_ends_at: null });
    save();
    return ends;
  },

  placeBid(actor: MockActor, chId: number, teamId: number, amount: number): number {
    staff(actor); notFrozen();
    const l = lot(chId);
    ensure(l.status === 'bidding', 'Bidding is not open for this lot');
    teamExists(teamId);
    ensure(!l.eligible_team_ids || l.eligible_team_ids.includes(teamId), 'Team is not in this re-bid');
    return putBid(actor, l, teamId, amount);
  },

  closeBidding(actor: MockActor, chId: number, rebidSeconds: number | null): CloseBiddingResult {
    staff(actor); notFrozen();
    const d = load();
    const l = lot(chId);
    ensure(l.status === 'bidding', 'Bidding is not open for this lot');
    const round = d.bids.filter((b) => b.challenge_id === chId && b.bid_round === l.bid_round);
    if (round.length === 0) {
      setLot(actor, l, { status: 'awarded', winner_team_id: null, winning_bid: null });
      save();
      return 'none';
    }
    const max = Math.max(...round.map((b) => b.amount));
    const tied = round.filter((b) => b.amount === max).map((b) => b.team_id).sort((a, b) => a - b);
    if (tied.length > 1) {
      ensure(rebidSeconds && rebidSeconds > 0, 'Top bids are tied: enter re-bid seconds');
      setLot(actor, l, { bid_round: l.bid_round + 1, eligible_team_ids: tied, bid_ends_at: plus(rebidSeconds) });
      save();
      return 'rebid';
    }
    ensure(max <= wallet(tied[0]), "Winning bid is more than the team's wallet");
    setLot(actor, l, { status: 'awarded', winner_team_id: tied[0], winning_bid: max });
    save();
    return 'won';
  },

  startSolving(actor: MockActor, chId: number, solveSeconds: number, prioritySeconds: number | null): string {
    staff(actor); notFrozen();
    const l = lot(chId);
    ensure(l.status === 'awarded', 'Close bidding before solving');
    ensure(solveSeconds > 0, 'Solve seconds must be positive');
    ensure(prioritySeconds === null || (prioritySeconds >= 0 && prioritySeconds <= solveSeconds),
      'Priority seconds must be between 0 and the solve time');
    const ends = plus(solveSeconds);
    setLot(actor, l, {
      status: 'solving', solve_ends_at: ends,
      priority_ends_at: l.lot_type === 'priority' && l.winner_team_id !== null && (prioritySeconds ?? 0) > 0
        ? plus(prioritySeconds ?? 0) : null,
    });
    save();
    return ends;
  },

  submitAnswer(actor: MockActor, chId: number, teamId: number, answer: string, at: string | null): string {
    staff(actor);
    return putAnswer(actor, chId, teamId, answer, at ?? nowIso());
  },

  judge(actor: MockActor, chId: number, teamId: number, verdict: Verdict | null): Verdict | null {
    staff(actor); notFrozen();
    const l = lot(chId);
    ensure(l.status === 'solving' || l.status === 'closed', 'This lot is not in solving');
    const a = load().answers.find((x) => x.challenge_id === chId && x.team_id === teamId);
    ensure(a, 'No answer from this team');
    const before = { ...a };
    a.verdict = verdict;
    a.judged_by = actor.name;
    audit(actor, 'r3_answers', 'UPDATE', before, { ...a });
    save();
    return verdict;
  },

  closeLot(actor: MockActor, chId: number): void {
    staff(actor); notFrozen();
    const l = lot(chId);
    ensure(l.status === 'awarded' || l.status === 'solving', `Cannot close a lot that is ${l.status}`);
    setLot(actor, l, { status: 'closed' });
    save();
  },

  resetLot(actor: MockActor, chId: number): void {
    staff(actor, ['admin']); notFrozen();
    const d = load();
    const l = lot(chId);
    d.bids = d.bids.filter((b) => b.challenge_id !== chId);
    d.answers = d.answers.filter((a) => a.challenge_id !== chId);
    d.lifelines = d.lifelines.filter((x) => x.challenge_id !== chId);
    setLot(actor, l, { status: 'draft', bid_round: 1, eligible_team_ids: null, winner_team_id: null,
      winning_bid: null, bid_ends_at: null, solve_ends_at: null, priority_ends_at: null });
    save();
  },

  applyLifeline(actor: MockActor, chId: number, teamId: number, kind: LifelineKind): number {
    staff(actor);
    return putLifeline(actor, chId, teamId, kind);
  },

  setBoard(actor: MockActor, value: 'r1' | 'r2' | 'r3' | null): void {
    staff(actor, ['admin']);
    load().board = value;
    save();
  },

  setFrozen(actor: MockActor, value: boolean): void {
    staff(actor, ['admin']);
    load().frozen = value;
    save();
  },

  saveSettings(actor: MockActor, cols: R3SettingsColumns): void {
    staff(actor, ['admin']);
    const d = load();
    audit(actor, 'event_state', 'UPDATE', { ...d.settings }, { ...cols });
    d.settings = { ...cols };
    save();
  },

  upsertLot(actor: MockActor, id: number | null, draft: R3LotDraft): void {
    staff(actor, ['admin']);
    const d = load();
    ensure(!d.lots.some((l) => l.seq === draft.seq && l.id !== id), `Lot number ${draft.seq} is already used`);
    if (id === null) {
      const l: MockLot = {
        ...draft, id: d.nextId++, status: 'draft', bid_round: 1, eligible_team_ids: null, winner_team_id: null,
        winning_bid: null, bid_ends_at: null, solve_ends_at: null, priority_ends_at: null, updated_at: nowIso(),
      };
      d.lots.push(l);
      audit(actor, 'r3_challenges', 'INSERT', null, { ...l });
    } else {
      setLot(actor, lot(id), draft);
    }
    save();
  },

  deleteLot(actor: MockActor, id: number): void {
    staff(actor, ['admin']);
    const d = load();
    const l = lot(id);
    ensure(l.status === 'draft', 'Only draft lots can be deleted');
    d.lots = d.lots.filter((x) => x.id !== id);
    audit(actor, 'r3_challenges', 'DELETE', { ...l }, null);
    save();
  },

  auditLog(actor: MockActor): R3AuditRow[] {
    staff(actor, ['admin']);
    return load().audit.slice(0, 200);
  },

  // ----- team side -----
  teamState(actor: MockActor): R3TeamState {
    ensure(actor.role === 'team' && actor.teamId, 'Not allowed');
    const d = load();
    const team = d.teams.find((t) => t.id === actor.teamId);
    ensure(team, 'Team not found');
    const s = d.settings;
    const me = board().find((b) => b.team_id === team.id);
    const l = liveLot();
    const code = (id: number | null) => d.teams.find((t) => t.id === id);
    let lotJ: R3TeamState['lot'] = null;
    if (l) {
      const myLifelines = d.lifelines.filter((x) => x.challenge_id === l.id && x.team_id === team.id);
      const hasHint = (l.lot_type === 'hint' && l.winner_team_id === team.id && l.status === 'solving')
        || myLifelines.some((x) => x.kind === 'hint');
      const block = l.status === 'solving' ? answerBlock(l.id, team.id, Date.now()) : null;
      const my = d.answers.find((a) => a.challenge_id === l.id && a.team_id === team.id);
      const winner = code(l.winner_team_id);
      lotJ = {
        id: l.id, seq: l.seq, lot_type: l.lot_type, status: l.status, bid_round: l.bid_round,
        bid_ends_at: l.bid_ends_at,
        riddle: s.r3_riddle_mode && l.teaser.trim() ? l.teaser : null,
        title: !s.r3_riddle_mode || l.status === 'solving' ? l.title : null,
        prompt: l.status === 'solving' ? l.prompt : null,
        hint: hasHint ? l.hint : null,
        has_hint: l.hint.trim().length > 0,
        solve_ends_at: l.solve_ends_at,
        priority_ends_at: l.priority_ends_at,
        my_deadline: l.solve_ends_at ? plus(extra(l.id, team.id), ms(l.solve_ends_at)) : null,
        can_bid: l.status === 'bidding'
          && (!l.eligible_team_ids || l.eligible_team_ids.includes(team.id))
          && (!l.bid_ends_at || Date.now() <= ms(l.bid_ends_at)),
        is_rebid: l.eligible_team_ids !== null,
        in_rebid: !l.eligible_team_ids || l.eligible_team_ids.includes(team.id),
        my_bid: d.bids.find((b) => b.challenge_id === l.id && b.team_id === team.id && b.bid_round === l.bid_round)?.amount ?? null,
        bids_in: d.bids.filter((b) => b.challenge_id === l.id && b.bid_round === l.bid_round).length,
        winner: winner ? { code: winner.code, name: winner.name } : null,
        winning_bid: l.status === 'awarded' || l.status === 'solving' ? l.winning_bid : null,
        i_won: l.winner_team_id === team.id,
        can_answer: l.status === 'solving' && block === null,
        answer_block: block,
        my_answer: my ? { answer: my.answer, answered_at: my.answered_at, verdict: my.verdict } : null,
        lifelines: myLifelines.map((x) => ({ kind: x.kind, cost: x.cost, extra_seconds: x.extra_seconds, used_at: x.used_at })),
      };
    }
    return {
      server_now: nowIso(),
      in_round3: true,
      team: { ...team },
      event: { round: 3, paused_at: null, frozen: d.frozen },
      wallet: wallet(team.id),
      points: me?.points ?? 0,
      solves: me?.solves ?? 0,
      rank: me?.rank ?? null,
      settings: {
        credits: s.r3_credits, increment: s.r3_increment, riddle_mode: s.r3_riddle_mode,
        answer_mode: s.r3_answer_mode, lifelines_on: s.r3_lifelines_on, hint_cost: s.r3_hint_cost,
        time_cost: s.r3_time_cost, time_seconds: s.r3_time_seconds,
      },
      lot: lotJ,
      lots_total: d.lots.length,
      lots_closed: d.lots.filter((x) => x.status === 'closed').length,
      history: d.lots
        .filter((x) => x.status === 'closed')
        .sort((a, b) => a.seq - b.seq)
        .map((x) => ({
          seq: x.seq, title: x.title, winner_code: code(x.winner_team_id)?.code ?? null,
          winning_bid: x.winning_bid, i_won: x.winner_team_id === team.id,
          my_verdict: d.answers.find((a) => a.challenge_id === x.id && a.team_id === team.id)?.verdict ?? null,
          lifeline_spend: d.lifelines.filter((y) => y.challenge_id === x.id && y.team_id === team.id)
            .reduce((sum, y) => sum + y.cost, 0),
        })),
      leaderboard: d.board === 'r3'
        ? board().map((b) => ({ rank: b.rank, code: b.code, name: b.name, points: b.points,
                                solves: b.solves, credits_left: b.credits_left }))
        : null,
    };
  },

  teamBid(actor: MockActor, amount: number): number {
    ensure(actor.role === 'team' && actor.teamId, 'Not allowed');
    notFrozen();
    const l = liveLot();
    ensure(l && l.status === 'bidding', 'Bidding is not open');
    ensure(!l.eligible_team_ids || l.eligible_team_ids.includes(actor.teamId),
      'Only the tied teams can bid in this re-bid');
    ensure(!l.bid_ends_at || Date.now() <= ms(l.bid_ends_at), 'Bidding time is over');
    return putBid(actor, l, actor.teamId, amount);
  },

  teamAnswer(actor: MockActor, answer: string): string {
    ensure(actor.role === 'team' && actor.teamId, 'Not allowed');
    const l = liveLot();
    ensure(l, 'No lot is live');
    return putAnswer(actor, l.id, actor.teamId, answer, nowIso());
  },

  teamLifeline(actor: MockActor, kind: LifelineKind): number {
    ensure(actor.role === 'team' && actor.teamId, 'Not allowed');
    const l = liveLot();
    ensure(l, 'No lot is live');
    return putLifeline(actor, l.id, actor.teamId, kind);
  },
};

function putBid(actor: MockActor, l: MockLot, teamId: number, amount: number): number {
  const d = load();
  const inc = d.settings.r3_increment;
  const w = wallet(teamId);
  ensure(Number.isFinite(amount) && amount > 0, 'Bid must be more than 0');
  ensure(amount % inc === 0, `Bid must be a multiple of ${inc}`);
  ensure(amount <= w, `Over wallet: ${w} credits left`);
  const existing = d.bids.find((b) => b.challenge_id === l.id && b.team_id === teamId && b.bid_round === l.bid_round);
  if (existing) {
    const before = { ...existing };
    Object.assign(existing, { amount, entered_by: actor.name, entered_at: nowIso() });
    audit(actor, 'r3_bids', 'UPDATE', before, { ...existing });
  } else {
    const b: MockBid = { id: d.nextId++, challenge_id: l.id, team_id: teamId, bid_round: l.bid_round,
      amount, entered_at: nowIso(), entered_by: actor.name };
    d.bids.push(b);
    audit(actor, 'r3_bids', 'INSERT', null, { ...b });
  }
  save();
  return amount;
}

function putAnswer(actor: MockActor, chId: number, teamId: number, answer: string, at: string): string {
  notFrozen();
  lot(chId);
  ensure(answer.trim().length > 0, 'Enter the answer');
  ensure(ms(at) <= Date.now() + 60_000, 'Collected time is in the future');
  const block = answerBlock(chId, teamId, ms(at));
  ensure(block === null, block ?? '');
  const d = load();
  const existing = d.answers.find((a) => a.challenge_id === chId && a.team_id === teamId);
  ensure(!existing || existing.verdict === null, 'This answer is already marked; clear the verdict first');
  if (existing) {
    const before = { ...existing };
    Object.assign(existing, { answer: answer.trim(), answered_at: at, entered_by: actor.name });
    audit(actor, 'r3_answers', 'UPDATE', before, { ...existing });
  } else {
    const a: MockAnswer = { challenge_id: chId, team_id: teamId, answer: answer.trim(), answered_at: at,
      verdict: null, entered_by: actor.name, judged_by: null };
    d.answers.push(a);
    audit(actor, 'r3_answers', 'INSERT', null, { ...a });
  }
  save();
  return at;
}

function putLifeline(actor: MockActor, chId: number, teamId: number, kind: LifelineKind): number {
  notFrozen();
  const d = load();
  ensure(d.settings.r3_lifelines_on, 'Lifelines are switched off');
  const l = lot(chId);
  ensure(l.status === 'solving', 'Lifelines can only be used while solving');
  let block = answerBlock(chId, teamId, Date.now());
  if (block?.startsWith('Answer was collected')) block = 'Solve time is over';
  ensure(block === null, block ?? '');
  ensure(!d.answers.some((a) => a.challenge_id === chId && a.team_id === teamId && a.verdict !== null),
    'This answer is already marked');
  ensure(!d.lifelines.some((x) => x.challenge_id === chId && x.team_id === teamId && x.kind === kind),
    `The ${kind} lifeline is already used on this lot`);
  let cost: number;
  let secs = 0;
  if (kind === 'hint') {
    ensure(l.hint.trim().length > 0, 'This lot has no hint');
    ensure(!(l.lot_type === 'hint' && l.winner_team_id === teamId), 'You already have the hint for this lot');
    cost = d.settings.r3_hint_cost;
  } else {
    cost = d.settings.r3_time_cost;
    secs = d.settings.r3_time_seconds;
  }
  const w = wallet(teamId);
  ensure(cost <= w, `Not enough credits: ${w} left, lifeline costs ${cost}`);
  const row: MockLifeline = { challenge_id: chId, team_id: teamId, kind, cost, extra_seconds: secs,
    used_at: nowIso(), entered_by: actor.name };
  d.lifelines.push(row);
  audit(actor, 'r3_lifelines', 'INSERT', null, { ...row });
  save();
  return cost;
}
