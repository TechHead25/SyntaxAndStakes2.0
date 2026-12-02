import { redirect } from 'next/navigation';
import { Header } from '@/components/Header';
import { isDevMockEnabled, MOCK_EVENT_STATE, MOCK_PROFILES } from '@/lib/mock';
import { getCurrentUserProfile } from '@/lib/supabase/server';
import { ROLE_HOME } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  if (isDevMockEnabled()) {
    const profile = MOCK_PROFILES.admin;
    return (
      <div className="min-h-screen bg-neutral-100">
        <Header
          displayName={profile.display_name}
          role={profile.role}
          timer={{
            label: MOCK_EVENT_STATE.timer_label,
            endsAt: MOCK_EVENT_STATE.timer_ends_at,
            pausedAt: MOCK_EVENT_STATE.paused_at,
          }}
        />
        <main className="mx-auto max-w-4xl px-6 py-10">
          <div className="rounded border border-neutral-300 bg-white p-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              Development Mock Mode
            </p>
            <h1 className="mt-1 text-xl font-semibold text-neutral-950">
              Syntax &amp; Stakes App Shell
            </h1>
            <p className="mt-2 text-sm text-neutral-600">
              Foundation infrastructure is active with explicit development mocks
              enabled via <code className="font-mono">NEXT_PUBLIC_USE_MOCKS=true</code>.
            </p>
          </div>
        </main>
      </div>
    );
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
