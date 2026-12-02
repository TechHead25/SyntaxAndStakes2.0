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
        <div className="w-full border border-[#51463A] bg-[#24211C] p-6">
          <p className="text-xs font-bold uppercase tracking-wider text-[#C43D32]">
            Access Restricted
          </p>
          <h1 className="mt-2 text-lg font-bold text-[#EBD3AF]">
            This area is not assigned to your role
          </h1>
          <p className="mt-2 text-sm text-[#9C8F7D]">
            Signed in as{' '}
            <span className="font-medium text-[#EBD3AF]">
              {profile.display_name || profile.role}
            </span>{' '}
            ({profile.role}).
          </p>
          <Link
            href={homeHref}
            className="mt-5 inline-flex items-center border border-[#C6A269] bg-[#C43D32] px-4 py-2 text-sm font-semibold text-[#EBD3AF] hover:bg-[#a93228]"
          >
            Go to assigned workspace
          </Link>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
