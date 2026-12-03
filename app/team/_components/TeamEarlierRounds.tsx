'use client';

import { R2Frame } from '@/app/_r2/m2';
import { TeamRound1Result } from '@/components/team/TeamRound1Result';
import { usePoll } from '@/lib/usePoll';
import type { TeamState } from '@/lib/types';
import { TeamPortal } from './TeamPortal';

/**
 * Team screen before Round 3 takes over: the Round 2 portal once the event
 * has reached Round 2, otherwise the Round 1 result.
 */
export function TeamEarlierRounds() {
  const { data } = usePoll<TeamState>('team_state', undefined, 5000);

  if (data && data.event.round >= 2) {
    return (
      <R2Frame>
        <TeamPortal />
      </R2Frame>
    );
  }

  return (
    <div className="flex-1 bg-neutral-100">
      <TeamRound1Result />
    </div>
  );
}
