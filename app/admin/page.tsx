import { redirect } from 'next/navigation';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { isDevMockEnabled, MOCK_PROFILES } from '@/lib/mock';
import { getCurrentUserProfile } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (isDevMockEnabled()) {
    return (
      <AdminDashboard
        profile={MOCK_PROFILES.admin}
        devMockEnabled={true}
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
    />
  );
}
