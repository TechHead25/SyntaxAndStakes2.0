import { Header } from '@/components/Header';
import { RoleGate } from '@/components/RoleGate';
import { TeamRound3Home } from '@/components/r3/team/TeamRound3Home';
import { TeamRound1Result } from '@/components/team/TeamRound1Result';

export const dynamic = 'force-dynamic';

interface TeamPageProps {
  // Mock mode only: ?team=<id> picks which Round 3 team to play as.
  searchParams: Promise<{ team?: string }>;
}

export default async function TeamPage({ searchParams }: TeamPageProps) {
  const params = await searchParams;
  const mockTeamId = Math.min(15, Math.max(1, Number(params.team) || 1));

  return (
    <RoleGate allowed={['team']}>
      <div className="flex min-h-screen flex-col bg-[#171511]">
        <Header />
        <TeamRound3Home
          mockTeamId={mockTeamId}
          fallback={
            <div className="min-h-screen bg-neutral-100">
              <TeamRound1Result />
            </div>
          }
        />
      </div>
    </RoleGate>
  );
}
