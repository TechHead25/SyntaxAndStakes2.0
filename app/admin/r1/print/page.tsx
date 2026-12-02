import { Header } from '@/components/Header';
import { RoleGate } from '@/components/RoleGate';
import { PrintTeamGrids } from '@/components/r1/PrintTeamGrids';
import { isDevMockEnabled, MOCK_PROFILES } from '@/lib/mock';
import { getCurrentUserProfile } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AdminRound1PrintPage() {
  const profile = isDevMockEnabled()
    ? MOCK_PROFILES.admin
    : (await getCurrentUserProfile())?.profile ?? null;

  return (
    <RoleGate allowed={['admin']}>
      <div className="r1-print-root min-h-screen bg-neutral-100">
        <div className="r1-print-non-printable">
          <Header
            displayName={profile?.display_name ?? null}
            role={profile?.role ?? null}
          />
        </div>
        <PrintTeamGrids />
      </div>
    </RoleGate>
  );
}
