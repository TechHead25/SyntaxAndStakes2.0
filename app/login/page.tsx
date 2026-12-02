import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/LoginForm';
import { isDevMockEnabled } from '@/lib/mock';
import {
  getCurrentUserProfile,
  isSupabaseConfigured,
} from '@/lib/supabase/server';
import { ROLE_HOME } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const supabaseConfigured = isSupabaseConfigured();
  const devMockEnabled = isDevMockEnabled();

  const session = await getCurrentUserProfile();

  if (session?.profile) {
    redirect(ROLE_HOME[session.profile.role]);
  }

  const missingProfile =
    Boolean(session && !session.profile) || params.error === 'missing_profile';

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-neutral-100 px-4 py-10">
      <LoginForm
        supabaseConfigured={supabaseConfigured}
        devMockEnabled={devMockEnabled}
        initialMissingProfile={missingProfile}
        initialSessionEmail={session?.email ?? null}
      />
    </main>
  );
}
