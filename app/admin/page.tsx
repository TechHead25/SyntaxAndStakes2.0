import { redirect } from 'next/navigation';
import { AdminDashboard, type AdminTab } from '@/components/admin/AdminDashboard';
import { isDevMockEnabled, MOCK_PROFILES } from '@/lib/mock';
import { getModuleRouteAvailability } from '@/lib/routes';
import { getCurrentUserProfile } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface AdminPageProps {
  searchParams: Promise<{ tab?: string }>;
}

function parseAdminTab(raw?: string): AdminTab {
  if (raw === 'teams') return 'teams';
  if (raw === 'staff') return 'staff';
  return 'event';
}

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const params = await searchParams;
  const initialTab = parseAdminTab(params.tab);
  const routeAvailability = getModuleRouteAvailability();

  if (isDevMockEnabled()) {
    return (
      <AdminDashboard
        profile={MOCK_PROFILES.admin}
        devMockEnabled={true}
        initialTab={initialTab}
        routeAvailability={routeAvailability}
      />
    );
  }

  const session = await getCurrentUserProfile();
  if (!session) {
    redirect('/login');
  }
  if (!session.profile) {
    redirect('/login?error=missing_profile');
  }

  return (
    <AdminDashboard
      profile={session.profile}
      devMockEnabled={false}
      initialTab={initialTab}
      routeAvailability={routeAvailability}
    />
  );
}
