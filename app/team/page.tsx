import { Header } from '@/components/Header';
import { RoleGate } from '@/components/RoleGate';
import { TeamRound3Home } from '@/components/r3/team/TeamRound3Home';
import { TeamEarlierRounds } from './_components/TeamEarlierRounds';

// Per-user page: always rendered at request time, after M2's layout has checked the session and role.
export const dynamic = 'force-dynamic';

interface TeamPageProps {
  // Mock mode only: ?team=<id> picks which Round 3 team to play as.
  searchParams: Promise<{ team?: string }>;
}

/**
 * /team shows the screen for the current round:
 *   Round 3 (and qualified) → Round 3 auction panel (M5)
 *   Round 2                 → Round 2 team portal (build-under-chaos)
 *   Round 1                 → Round 1 result (M3)
 */
export default async function TeamPage({ searchParams }: TeamPageProps) {
  const params = await searchParams;
  const mockTeamId = Math.min(15, Math.max(1, Number(params.team) || 1));

  return (
    <RoleGate allowed={['team']}>
      <div className="flex min-h-screen flex-col bg-[#171511]">
        <Header role="team" />
        <TeamRound3Home mockTeamId={mockTeamId} fallback={<TeamEarlierRounds />} />
      </div>
    </RoleGate>
  );
}
