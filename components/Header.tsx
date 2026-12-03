'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { isDevMockEnabled } from '@/lib/mock';
import { Timer } from '@/components/Timer';
import { useToast } from '@/components/Toast';
import type { Role } from '@/lib/types';

export interface HeaderNavLink {
  href: string;
  label: string;
}

export interface HeaderProps {
  title?: string;
  displayName?: string | null;
  role?: Role | null;
  timer?: {
    label?: string | null;
    endsAt: string | null;
    pausedAt?: string | null;
    serverNow?: string | null;
  } | null;
  navLinks?: HeaderNavLink[];
  showSignOut?: boolean;
}

const ADMIN_DEFAULT_NAV: HeaderNavLink[] = [
  { href: '/admin', label: 'Control Centre' },
  { href: '/display', label: 'Projector' },
];

const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin',
  validator: 'Validator',
  judge: 'Judge',
  auctioneer: 'Auctioneer',
  display: 'Display',
  team: 'Team',
};

export function Header({
  title = 'Syntax & Stakes 2.0',
  displayName = null,
  role = null,
  timer = null,
  navLinks,
  showSignOut = true,
}: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [signingOut, setSigningOut] = useState(false);

  const resolvedLinks =
    navLinks ?? (role === 'admin' ? ADMIN_DEFAULT_NAV : []);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      if (!isDevMockEnabled()) {
        const supabase = createClient();
        const { error } = await supabase.auth.signOut();
        if (error) {
          toast.error(error.message);
          setSigningOut(false);
          return;
        }
      }
      router.replace('/login');
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sign out failed');
      setSigningOut(false);
    }
  };

  return (
    <header className="border-b border-[#51463A] bg-[#24211C] text-[#EBD3AF]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 flex-wrap items-center gap-5">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <span className="ss-font-display text-lg font-extrabold tracking-wide text-[#EBD3AF]">
              {title === 'Syntax & Stakes' || title === 'SYNTAX & STAKES 2.0' ? (
                <>
                  SYNTAX &amp;{' '}
                  <span className="text-[#C43D32]">STAKES</span>{' '}
                  <span className="ml-0.5 inline-block border border-[#C6A269] px-1.5 py-0 text-xs font-bold text-[#EBD3AF]">
                    2.0
                  </span>
                </>
              ) : (
                title
              )}
            </span>
            {role ? (
              <span className="border border-[#C6A269]/60 bg-[#302B24] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#C6A269]">
                {ROLE_LABELS[role]}
              </span>
            ) : null}
          </Link>

          {resolvedLinks.length > 0 ? (
            <nav
              aria-label="Workspace navigation"
              className="flex flex-wrap items-center gap-1"
            >
              {resolvedLinks.map((link) => {
                const isActive =
                  link.href === '/admin'
                    ? pathname === '/admin'
                    : pathname === link.href ||
                      pathname.startsWith(`${link.href}/`);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`border-b-2 px-2.5 py-1.5 text-xs font-semibold tracking-wide transition-colors sm:text-sm ${
                      isActive
                        ? 'border-[#C43D32] bg-[#302B24] text-[#EBD3AF]'
                        : 'border-transparent text-[#9C8F7D] hover:bg-[#302B24]/60 hover:text-[#EBD3AF]'
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {timer ? (
            <div className="border border-[#51463A] bg-[#171511] px-3 py-1">
              <Timer
                label={timer.label}
                endsAt={timer.endsAt}
                pausedAt={timer.pausedAt}
                serverNow={timer.serverNow}
                syncServerClock={false}
                size="compact"
                theme="dark"
              />
            </div>
          ) : null}

          {displayName ? (
            <span className="text-xs font-medium text-[#EBD3AF] sm:text-sm">
              {displayName}
            </span>
          ) : null}

          {showSignOut ? (
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="border border-[#51463A] bg-[#302B24] px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#EBD3AF] hover:border-[#C6A269] hover:bg-[#3A342B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
