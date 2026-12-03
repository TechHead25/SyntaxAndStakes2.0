'use client';

/**
 * Every Round 3 database call goes through here. In live mode it uses M2's
 * Supabase browser client (RPC names as in supabase/HANDOFF.md and
 * supabase/m5_round3.sql). With NEXT_PUBLIC_USE_MOCKS=true in development it
 * routes to the in-browser simulator instead; it never falls back silently.
 */

import { isDevMockEnabled } from '@/lib/mock';
import { createClient } from '@/lib/supabase/client';
import { r3Mock, type MockActor } from './mock-engine';
import type {
  CloseBiddingResult,
  LifelineKind,
  R3AuditRow,
  R3ConsoleState,
  R3LotDraft,
  R3SettingsColumns,
  R3TeamState,
  Verdict,
} from './types';

const AUDIT_TABLES = ['r3_challenges', 'r3_bids', 'r3_answers', 'r3_lifelines', 'event_state'];

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await createClient().rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export interface R3Api {
  mode: 'supabase' | 'mock';
  consoleState(chId: number | null): Promise<R3ConsoleState>;
  openBidding(chId: number, seconds: number): Promise<string>;
  placeBid(chId: number, teamId: number, amount: number): Promise<number>;
  closeBidding(chId: number, rebidSeconds: number | null): Promise<CloseBiddingResult>;
  startSolving(chId: number, solveSeconds: number, prioritySeconds: number | null): Promise<string>;
  submitAnswer(chId: number, teamId: number, answer: string, at: string | null): Promise<string>;
  judge(chId: number, teamId: number, verdict: Verdict | null): Promise<Verdict | null>;
  closeLot(chId: number): Promise<void>;
  resetLot(chId: number): Promise<void>;
  applyLifeline(chId: number, teamId: number, kind: LifelineKind): Promise<number>;
  setBoard(board: 'r1' | 'r2' | 'r3' | null): Promise<void>;
  setFrozen(frozen: boolean): Promise<void>;
  saveSettings(cols: R3SettingsColumns): Promise<void>;
  upsertLot(id: number | null, draft: R3LotDraft): Promise<void>;
  deleteLot(id: number): Promise<void>;
  auditLog(): Promise<R3AuditRow[]>;
  teamState(): Promise<R3TeamState>;
  teamBid(amount: number): Promise<number>;
  teamAnswer(answer: string): Promise<string>;
  teamLifeline(kind: LifelineKind): Promise<number>;
}

function supabaseApi(): R3Api {
  return {
    mode: 'supabase',
    consoleState: (chId) => rpc('r3_console_state', { p_ch: chId }),
    openBidding: (chId, seconds) => rpc('r3_open_bidding', { p_ch: chId, p_seconds: seconds }),
    placeBid: (chId, teamId, amount) => rpc('r3_place_bid', { p_ch: chId, p_team: teamId, p_amount: amount }),
    closeBidding: (chId, rebidSeconds) => rpc('r3_close_bidding', { p_ch: chId, p_rebid_seconds: rebidSeconds }),
    startSolving: (chId, solveSeconds, prioritySeconds) =>
      rpc('r3_start_solving', { p_ch: chId, p_solve_seconds: solveSeconds, p_priority_seconds: prioritySeconds }),
    submitAnswer: (chId, teamId, answer, at) =>
      rpc('r3_submit_answer', { p_ch: chId, p_team: teamId, p_answer: answer, p_at: at }),
    judge: (chId, teamId, verdict) => rpc('r3_judge', { p_ch: chId, p_team: teamId, p_verdict: verdict }),
    closeLot: (chId) => rpc('r3_close_challenge', { p_ch: chId }),
    resetLot: (chId) => rpc('r3_reset_challenge', { p_ch: chId }),
    applyLifeline: (chId, teamId, kind) => rpc('r3_use_lifeline', { p_ch: chId, p_team: teamId, p_kind: kind }),
    setBoard: (board) => rpc('set_board', { p_board: board }),
    setFrozen: (frozen) => rpc('set_frozen', { p_round: 3, p_frozen: frozen }),
    async saveSettings(cols) {
      const { error } = await createClient().from('event_state').update(cols).eq('id', 1);
      check(error);
    },
    async upsertLot(id, draft) {
      const supabase = createClient();
      const { error } = id === null
        ? await supabase.from('r3_challenges').insert(draft)
        : await supabase.from('r3_challenges').update(draft).eq('id', id);
      check(error);
    },
    async deleteLot(id) {
      const { error } = await createClient().from('r3_challenges').delete().eq('id', id).eq('status', 'draft');
      check(error);
    },
    async auditLog() {
      const { data, error } = await createClient()
        .from('audit_log')
        .select('id, at, actor_role, table_name, op, old_data, new_data')
        .in('table_name', AUDIT_TABLES)
        .order('at', { ascending: false })
        .limit(200);
      check(error);
      return (data ?? []) as R3AuditRow[];
    },
    teamState: () => rpc('r3_team_state'),
    teamBid: (amount) => rpc('r3_team_bid', { p_amount: amount }),
    teamAnswer: (answer) => rpc('r3_team_answer', { p_answer: answer }),
    teamLifeline: (kind) => rpc('r3_team_lifeline', { p_kind: kind }),
  };
}

function mockApi(actor: MockActor): R3Api {
  // Small delay so loading states are exercised like the real network.
  const run = <T>(fn: () => T) =>
    new Promise<T>((resolve, reject) => {
      window.setTimeout(() => {
        try {
          resolve(fn());
        } catch (err) {
          reject(err);
        }
      }, 60);
    });
  return {
    mode: 'mock',
    consoleState: (chId) => run(() => r3Mock.consoleState(actor, chId)),
    openBidding: (chId, s) => run(() => r3Mock.openBidding(actor, chId, s)),
    placeBid: (chId, t, a) => run(() => r3Mock.placeBid(actor, chId, t, a)),
    closeBidding: (chId, s) => run(() => r3Mock.closeBidding(actor, chId, s)),
    startSolving: (chId, s, p) => run(() => r3Mock.startSolving(actor, chId, s, p)),
    submitAnswer: (chId, t, a, at) => run(() => r3Mock.submitAnswer(actor, chId, t, a, at)),
    judge: (chId, t, v) => run(() => r3Mock.judge(actor, chId, t, v)),
    closeLot: (chId) => run(() => r3Mock.closeLot(actor, chId)),
    resetLot: (chId) => run(() => r3Mock.resetLot(actor, chId)),
    applyLifeline: (chId, t, k) => run(() => r3Mock.applyLifeline(actor, chId, t, k)),
    setBoard: (b) => run(() => r3Mock.setBoard(actor, b)),
    setFrozen: (f) => run(() => r3Mock.setFrozen(actor, f)),
    saveSettings: (c) => run(() => r3Mock.saveSettings(actor, c)),
    upsertLot: (id, d) => run(() => r3Mock.upsertLot(actor, id, d)),
    deleteLot: (id) => run(() => r3Mock.deleteLot(actor, id)),
    auditLog: () => run(() => r3Mock.auditLog(actor)),
    teamState: () => run(() => r3Mock.teamState(actor)),
    teamBid: (a) => run(() => r3Mock.teamBid(actor, a)),
    teamAnswer: (a) => run(() => r3Mock.teamAnswer(actor, a)),
    teamLifeline: (k) => run(() => r3Mock.teamLifeline(actor, k)),
  };
}

/** Staff API. `role` only matters in mock mode (the database checks it live). */
export function getR3StaffApi(role: 'admin' | 'auctioneer'): R3Api {
  if (isDevMockEnabled()) {
    return mockApi({ role, name: role === 'admin' ? 'Event Admin (Mock)' : 'Auctioneer Desk (Mock)' });
  }
  return supabaseApi();
}

/** Team API. `mockTeamId` picks which team to play as in mock mode. */
export function getR3TeamApi(mockTeamId: number): R3Api {
  if (isDevMockEnabled()) {
    return mockApi({ role: 'team', name: `Team ${mockTeamId} (Mock)`, teamId: mockTeamId });
  }
  return supabaseApi();
}
