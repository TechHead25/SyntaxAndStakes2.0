import { Header } from '@/components/Header';
import { RoleGate } from '@/components/RoleGate';
import { R1ResultsEntry } from '@/components/r1/R1ResultsEntry';
import { isDevMockEnabled, MOCK_EVENT_STATE, MOCK_PROFILES } from '@/lib/mock';
import { getCurrentUserProfile } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AdminR1ResultsPage() {
  const profile = isDevMockEnabled()
    ? MOCK_PROFILES.admin
    : (await getCurrentUserProfile())?.profile ?? null;
  return (
    <RoleGate allowed={['admin']}>
      <div className="min-h-screen bg-neutral-100">
        <Header displayName={profile?.display_name ?? null} role={profile?.role ?? null}
          timer={isDevMockEnabled() ? { label: MOCK_EVENT_STATE.timer_label, endsAt: MOCK_EVENT_STATE.timer_ends_at, pausedAt: MOCK_EVENT_STATE.paused_at } : null} />
        <R1ResultsEntry />
      </div>
    </RoleGate>
  );
}
