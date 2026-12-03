import { redirect } from 'next/navigation';
import { isDevMockEnabled } from '@/lib/mock';
import { getCurrentUserProfile } from '@/lib/supabase/server';
import { ROLE_HOME } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  if (isDevMockEnabled()) {
    redirect('/admin');
  }

  const session = await getCurrentUserProfile();
  if (!session) {
    redirect('/login');
  }

  if (!session.profile) {
    redirect('/login?error=missing_profile');
  }

  redirect(ROLE_HOME[session.profile.role]);
}
