import { callRpc } from '@/lib/rpc';
import type { R1LeaderboardRow } from '@/lib/types';

export interface R1ResultAdminRow extends R1LeaderboardRow {
  entered_by: string | null;
  entered_by_name: string | null;
  updated_at: string | null;
}

export async function listR1Results(): Promise<R1ResultAdminRow[]> {
  return callRpc<R1ResultAdminRow[]>('r1_results_admin');
}

export async function recordR1Result(
  teamId: number,
  score: number,
  submittedAt: string,
): Promise<R1ResultAdminRow> {
  return callRpc<R1ResultAdminRow>('r1_record_result', {
    p_team: teamId,
    p_score: score,
    p_at: submittedAt,
  });
}
