import { Header } from '@/components/Header';
import { RoleGate } from '@/components/RoleGate';
import { R3Workspace } from '@/components/r3/R3Workspace';
import { isDevMockEnabled, MOCK_PROFILES } from '@/lib/mock';
import { getCurrentUserProfile } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AuctioneerPage() {
  const profile = isDevMockEnabled()
    ? MOCK_PROFILES.auctioneer
    : (await getCurrentUserProfile())?.profile ?? null;
  // Admins can also open the score desk; they get the admin extras.
  const role = profile?.role === 'admin' ? 'admin' : 'auctioneer';

  return (
    <RoleGate allowed={['auctioneer', 'admin']}>
      <div className="flex min-h-screen flex-col bg-[#171511] text-[#EBD3AF]">
        <Header
          displayName={profile?.display_name ?? null}
          role={profile?.role ?? null}
          navLinks={role === 'admin' ? [{ href: '/admin/r3', label: 'Round 3 admin' }, { href: '/display', label: 'Projector' }] : []}
        />
        <R3Workspace role={role} />
      </div>
    </RoleGate>
  );
}
