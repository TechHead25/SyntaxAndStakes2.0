import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { isDevMockEnabled, MOCK_PROFILES } from '@/lib/mock';
import { getCurrentUserProfile } from '@/lib/supabase/server';
import { ROLE_HOME, type Role } from '@/lib/types';

export interface RoleGateProps {
  allowed: readonly Role[];
  children: ReactNode;
  redirectMismatch?: boolean;
}

export async function RoleGate({
  allowed,
  children,
  redirectMismatch = true,
}: RoleGateProps) {
  if (isDevMockEnabled()) {
    const fallbackRole = allowed[0] ?? 'admin';
    const mockProfile = MOCK_PROFILES[fallbackRole];
    if (!allowed.includes(mockProfile.role)) {
      return null;
    }
    return <>{children}</>;
  }

  const session = await getCurrentUserProfile();

  if (!session) {
    redirect('/login');
  }

  if (!session.profile) {
    redirect('/login?error=missing_profile');
  }

  const { profile } = session;

  if (!allowed.includes(profile.role)) {
    const homeHref = ROLE_HOME[profile.role] ?? '/login';
    if (redirectMismatch) {
      redirect(homeHref);
    }

    return (
      <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-start justify-center px-6 py-12">
        <div className="w-full rounded border border-neutral-300 bg-white p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-red-700">
            Access Restricted
          </p>
          <h1 className="mt-2 text-lg font-semibold text-neutral-950">
            This area is not assigned to your role
          </h1>
          <p className="mt-2 text-sm text-neutral-600">
            Signed in as{' '}
            <span className="font-medium text-neutral-900">
              {profile.display_name || profile.role}
            </span>{' '}
            ({profile.role}).
          </p>
          <Link
            href={homeHref}
            className="mt-5 inline-flex items-center rounded border border-neutral-900 bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Go to assigned workspace
          </Link>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
