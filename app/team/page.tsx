import { Header } from '@/components/Header';
import { RoleGate } from '@/components/RoleGate';
import { TeamRound1Result } from '@/components/team/TeamRound1Result';

export default function TeamPage() {
  return (
    <RoleGate allowed={['team']}>
      <div className="min-h-screen bg-neutral-100">
        <Header />
        <TeamRound1Result />
      </div>
    </RoleGate>
  );
}
