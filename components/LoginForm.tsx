'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { isValidTeamCode, teamCodeToEmail } from '@/lib/auth';
import { createClient } from '@/lib/supabase/client';
import { useToast } from '@/components/Toast';
import { ROLE_HOME, type Role } from '@/lib/types';

type LoginTab = 'team' | 'staff';

export interface LoginFormProps {
  supabaseConfigured: boolean;
  devMockEnabled: boolean;
  initialMissingProfile?: boolean;
  initialSessionEmail?: string | null;
  initialErrorMessage?: string | null;
}

function formatAuthError(
  error: { message: string; status?: number },
  tab: LoginTab,
): string {
  const msg = error.message || '';
  if (error.status === 429 || /rate limit|too many/i.test(msg)) {
    return 'Too many sign-in attempts. Wait a moment and try again.';
  }
  if (/invalid login credentials/i.test(msg)) {
    return tab === 'team'
      ? 'Invalid team code or access code.'
      : 'Invalid email or password.';
  }
  if (/fetch|network/i.test(msg)) {
    return 'Unable to reach authentication service. Check your connection and try again.';
  }
  return msg || 'Authentication failed.';
}

export function LoginForm({
  supabaseConfigured,
  devMockEnabled,
  initialMissingProfile = false,
  initialSessionEmail = null,
  initialErrorMessage = null,
}: LoginFormProps) {
  const router = useRouter();
  const toast = useToast();

  const [tab, setTab] = useState<LoginTab>('team');
  const [teamCode, setTeamCode] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');

  const [showTeamSecret, setShowTeamSecret] = useState(false);
  const [showStaffPassword, setShowStaffPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialErrorMessage,
  );
  const [missingProfile, setMissingProfile] = useState(initialMissingProfile);
  const [sessionEmail, setSessionEmail] = useState<string | null>(
    initialSessionEmail,
  );

  const switchTab = (nextTab: LoginTab) => {
    if (submitting) return;
    setTab(nextTab);
    setErrorMessage(null);
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      switchTab(tab === 'team' ? 'staff' : 'team');
    }
  };

  const handleSignOut = async () => {
    if (!supabaseConfigured) return;
    setSigningOut(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signOut();
      if (error) {
        toast.error(error.message);
        setSigningOut(false);
        return;
      }
      setMissingProfile(false);
      setSessionEmail(null);
      setErrorMessage(null);
      toast.info('Signed out.');
      router.replace('/login');
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to sign out right now.';
      toast.error(msg);
    } finally {
      setSigningOut(false);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    if (devMockEnabled && !supabaseConfigured) {
      const msg =
        'Development mock mode is active without Supabase credentials. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to test live sign-in.';
      setErrorMessage(msg);
      toast.info(msg);
      return;
    }

    if (!supabaseConfigured) {
      const msg =
        'Supabase environment variables are missing. Configure .env.local to authenticate.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    let email = '';
    let password = '';

    if (tab === 'team') {
      if (!teamCode.trim()) {
        const msg = 'Enter your team code.';
        setErrorMessage(msg);
        return;
      }
      if (!isValidTeamCode(teamCode)) {
        const msg =
          'Team code must be 1–20 letters, numbers, or hyphens (for example, T07).';
        setErrorMessage(msg);
        return;
      }
      if (!accessCode) {
        const msg = 'Enter your access code.';
        setErrorMessage(msg);
        return;
      }
      email = teamCodeToEmail(teamCode);
      password = accessCode;
    } else {
      const trimmedEmail = staffEmail.trim();
      if (!trimmedEmail) {
        const msg = 'Enter your staff email.';
        setErrorMessage(msg);
        return;
      }
      if (!staffPassword) {
        const msg = 'Enter your password.';
        setErrorMessage(msg);
        return;
      }
      email = trimmedEmail;
      password = staffPassword;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        const readable = formatAuthError(error, tab);
        setErrorMessage(readable);
        toast.error(readable);
        return;
      }

      const user = data.user;
      if (!user) {
        const msg = 'Authentication did not return a valid session.';
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

      if (profileError) {
        const msg =
          'Signed in, but failed to load your competition profile. Try again or contact an event admin.';
        setMissingProfile(true);
        setSessionEmail(user.email ?? email);
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      const role = profile?.role as Role | undefined;
      if (!role || !(role in ROLE_HOME)) {
        const msg =
          'Account authenticated, but no competition profile is assigned to this user. Contact an event admin.';
        setMissingProfile(true);
        setSessionEmail(user.email ?? email);
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      setMissingProfile(false);
      router.replace(ROLE_HOME[role]);
      router.refresh();
    } catch {
      const msg =
        'Unable to reach authentication service. Check your connection and try again.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md border border-neutral-300 bg-white">
      <div className="border-b border-neutral-200 px-6 py-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-neutral-500">
          Competition Management Platform
        </p>
        <h1 className="mt-1 text-xl font-bold tracking-tight text-neutral-950">
          SYNTAX &amp; STAKES 2.0
        </h1>
      </div>

      {!supabaseConfigured ? (
        <div
          role="status"
          className="border-b border-amber-300 bg-amber-50 px-6 py-3 text-xs text-amber-950"
        >
          <span className="font-semibold">Configuration required:</span>{' '}
          <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
          <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> are
          not set.
          {devMockEnabled
            ? ' Explicit development mock mode is active for non-auth shell routes.'
            : ''}
        </div>
      ) : null}

      {missingProfile ? (
        <div
          role="alert"
          className="border-b border-red-300 bg-red-50 px-6 py-3.5 text-sm text-red-950"
        >
          <p className="font-semibold">Profile missing</p>
          <p className="mt-1 text-xs leading-relaxed text-red-900">
            {sessionEmail
              ? `Signed in as ${sessionEmail}, but no row exists in profiles.`
              : 'Your session is active, but no competition profile is assigned.'}{' '}
            Contact an event admin or sign out to switch accounts.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="mt-2.5 rounded border border-red-800 bg-white px-3 py-1 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Sign-in mode"
        className="grid grid-cols-2 border-b border-neutral-200 bg-neutral-50"
      >
        <button
          id="tab-team"
          type="button"
          role="tab"
          aria-selected={tab === 'team'}
          aria-controls="panel-team"
          tabIndex={tab === 'team' ? 0 : -1}
          disabled={submitting}
          onClick={() => switchTab('team')}
          onKeyDown={handleTabKeyDown}
          className={`border-b-2 px-4 py-3 text-xs font-semibold uppercase tracking-wider focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-inset ${
            tab === 'team'
              ? 'border-neutral-950 bg-white text-neutral-950'
              : 'border-transparent text-neutral-600 hover:text-neutral-950'
          }`}
        >
          Team Login
        </button>
        <button
          id="tab-staff"
          type="button"
          role="tab"
          aria-selected={tab === 'staff'}
          aria-controls="panel-staff"
          tabIndex={tab === 'staff' ? 0 : -1}
          disabled={submitting}
          onClick={() => switchTab('staff')}
          onKeyDown={handleTabKeyDown}
          className={`border-b-2 border-l border-l-neutral-200 px-4 py-3 text-xs font-semibold uppercase tracking-wider focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-inset ${
            tab === 'staff'
              ? 'border-b-neutral-950 bg-white text-neutral-950'
              : 'border-b-transparent text-neutral-600 hover:text-neutral-950'
          }`}
        >
          Staff Login
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="px-6 py-6">
        {tab === 'team' ? (
          <div
            id="panel-team"
            role="tabpanel"
            aria-labelledby="tab-team"
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="team-code"
                className="block text-xs font-semibold uppercase tracking-wider text-neutral-700"
              >
                Team code
              </label>
              <input
                id="team-code"
                name="teamCode"
                type="text"
                autoComplete="username"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="e.g. T07"
                value={teamCode}
                onChange={(e) => setTeamCode(e.target.value)}
                disabled={submitting}
                required
                className="mt-1.5 block w-full rounded border border-neutral-300 bg-white px-3 py-2 font-mono text-sm text-neutral-950 placeholder:font-sans placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none disabled:bg-neutral-100"
              />
            </div>

            <div>
              <label
                htmlFor="access-code"
                className="block text-xs font-semibold uppercase tracking-wider text-neutral-700"
              >
                Access code
              </label>
              <div className="mt-1.5 flex rounded border border-neutral-300 focus-within:border-neutral-950">
                <input
                  id="access-code"
                  name="accessCode"
                  type={showTeamSecret ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  disabled={submitting}
                  required
                  className="block w-full rounded-l bg-white px-3 py-2 font-mono text-sm text-neutral-950 focus:outline-none disabled:bg-neutral-100"
                />
                <button
                  type="button"
                  onClick={() => setShowTeamSecret((v) => !v)}
                  aria-label={
                    showTeamSecret ? 'Hide access code' : 'Show access code'
                  }
                  aria-pressed={showTeamSecret}
                  disabled={submitting}
                  className="border-l border-neutral-300 bg-neutral-50 px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
                >
                  {showTeamSecret ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            id="panel-staff"
            role="tabpanel"
            aria-labelledby="tab-staff"
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="staff-email"
                className="block text-xs font-semibold uppercase tracking-wider text-neutral-700"
              >
                Email
              </label>
              <input
                id="staff-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="name@organization.org"
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                disabled={submitting}
                required
                className="mt-1.5 block w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none disabled:bg-neutral-100"
              />
            </div>

            <div>
              <label
                htmlFor="staff-password"
                className="block text-xs font-semibold uppercase tracking-wider text-neutral-700"
              >
                Password
              </label>
              <div className="mt-1.5 flex rounded border border-neutral-300 focus-within:border-neutral-950">
                <input
                  id="staff-password"
                  name="password"
                  type={showStaffPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  disabled={submitting}
                  required
                  className="block w-full rounded-l bg-white px-3 py-2 text-sm text-neutral-950 focus:outline-none disabled:bg-neutral-100"
                />
                <button
                  type="button"
                  onClick={() => setShowStaffPassword((v) => !v)}
                  aria-label={
                    showStaffPassword ? 'Hide password' : 'Show password'
                  }
                  aria-pressed={showStaffPassword}
                  disabled={submitting}
                  className="border-l border-neutral-300 bg-neutral-50 px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
                >
                  {showStaffPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
          </div>
        )}

        {errorMessage ? (
          <div
            role="alert"
            className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
          >
            {errorMessage}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="mt-5 w-full rounded border border-neutral-950 bg-neutral-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting
            ? 'Signing in…'
            : tab === 'team'
              ? 'Sign in as Team'
              : 'Sign in as Staff'}
        </button>
      </form>
    </div>
  );
}
