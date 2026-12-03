import { Header } from '@/components/Header';
import { RoleGate } from '@/components/RoleGate';
import { R3Workspace } from '@/components/r3/R3Workspace';
import { isDevMockEnabled, MOCK_PROFILES } from '@/lib/mock';
import { getCurrentUserProfile } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AdminRound3Page() {
  const profile = isDevMockEnabled()
    ? MOCK_PROFILES.admin
    : (await getCurrentUserProfile())?.profile ?? null;

  return (
    <RoleGate allowed={['admin']}>
      <div className="flex min-h-screen flex-col bg-[#171511] text-[#EBD3AF]">
        <Header
          displayName={profile?.display_name ?? null}
          role={profile?.role ?? null}
          navLinks={[
            { href: '/admin', label: 'Control Centre' },
            { href: '/auctioneer', label: 'Score desk' },
            { href: '/display', label: 'Projector' },
          ]}
        />
        <R3Workspace role="admin" />
      </div>
    </RoleGate>
  );
}
