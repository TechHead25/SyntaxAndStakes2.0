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
  { href: '/admin', label: 'Control' },
  { href: '/admin/r1', label: 'Round 1' },
  { href: '/admin/r2', label: 'Round 2' },
  { href: '/admin/r3', label: 'Round 3' },
  { href: '/display', label: 'Display' },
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
  title = 'Syntax & Stakes',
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
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2.5">
            <span className="text-base font-semibold tracking-tight text-neutral-950">
              {title}
            </span>
            {role ? (
              <span className="rounded border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-xs font-medium uppercase tracking-wider text-neutral-700">
                {ROLE_LABELS[role]}
              </span>
            ) : null}
          </div>

          {resolvedLinks.length > 0 ? (
            <nav aria-label="Workspace navigation" className="flex flex-wrap items-center gap-1">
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
                    className={`rounded px-2.5 py-1.5 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-neutral-900 text-white'
                        : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {timer ? (
            <div className="rounded border border-neutral-200 bg-neutral-50 px-3 py-1.5">
              <Timer
                label={timer.label}
                endsAt={timer.endsAt}
                pausedAt={timer.pausedAt}
                serverNow={timer.serverNow}
                size="compact"
              />
            </div>
          ) : null}

          {displayName ? (
            <span className="text-sm font-medium text-neutral-700">
              {displayName}
            </span>
          ) : null}

          {showSignOut ? (
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-800 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
