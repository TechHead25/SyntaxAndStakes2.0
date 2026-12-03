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
        setErrorMessage('Enter your team code.');
        return;
      }
      if (!isValidTeamCode(teamCode)) {
        setErrorMessage(
          'Team code must be 1–20 letters, numbers, or hyphens (for example, T07).',
        );
        return;
      }
      if (!accessCode) {
        setErrorMessage('Enter your access code.');
        return;
      }
      email = teamCodeToEmail(teamCode);
      password = accessCode;
    } else {
      const trimmedEmail = staffEmail.trim();
      if (!trimmedEmail) {
        setErrorMessage('Enter your staff email.');
        return;
      }
      if (!staffPassword) {
        setErrorMessage('Enter your password.');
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
    <div className="w-full border border-[#51463A] border-t-4 border-t-[#C43D32] bg-[#24211C] text-[#EBD3AF]">
      <div className="border-b border-[#51463A] px-6 py-5">
        <p className="text-[11px] font-bold uppercase tracking-widest text-[#C6A269]">
          Portal Access
        </p>
        <h2 className="ss-font-display mt-1 text-2xl font-bold tracking-wide text-[#EBD3AF]">
          Sign in to your station
        </h2>
      </div>

      {!supabaseConfigured ? (
        <div
          role="status"
          className="border-b border-[#C6A269]/50 bg-[#302B24] px-6 py-3 text-xs text-[#EBD3AF]"
        >
          <span className="font-bold text-[#C6A269]">Configuration required:</span>{' '}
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
          className="border-b border-[#C43D32] bg-[#2D1815] px-6 py-3.5 text-sm text-[#EBD3AF]"
        >
          <p className="font-bold text-[#F08076]">Profile missing</p>
          <p className="mt-1 text-xs leading-relaxed text-[#EBD3AF]/90">
            {sessionEmail
              ? `Signed in as ${sessionEmail}, but no competition profile is assigned.`
              : 'Your session is active, but no competition profile is assigned.'}{' '}
            Contact an event admin or sign out to switch accounts.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="mt-2.5 border border-[#C43D32] bg-[#171511] px-3 py-1 text-xs font-semibold text-[#EBD3AF] hover:bg-[#302B24] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Sign-in mode"
        className="grid grid-cols-2 border-b border-[#51463A] bg-[#171511]"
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
          className={`border-b-2 px-4 py-3 text-xs font-bold uppercase tracking-widest focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269] focus-visible:ring-inset ${
            tab === 'team'
              ? 'border-[#C43D32] bg-[#24211C] text-[#EBD3AF]'
              : 'border-transparent text-[#9C8F7D] hover:text-[#EBD3AF]'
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
          className={`border-b-2 border-l border-l-[#51463A] px-4 py-3 text-xs font-bold uppercase tracking-widest focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269] focus-visible:ring-inset ${
            tab === 'staff'
              ? 'border-b-[#C43D32] bg-[#24211C] text-[#EBD3AF]'
              : 'border-b-transparent text-[#9C8F7D] hover:text-[#EBD3AF]'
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
                className="block text-xs font-bold uppercase tracking-wider text-[#C6A269]"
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
                className="mt-1.5 block w-full border border-[#51463A] bg-[#171511] px-3 py-2.5 font-mono text-sm text-[#EBD3AF] placeholder:font-sans placeholder:text-[#9C8F7D]/60 focus:border-[#C6A269] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="access-code"
                className="block text-xs font-bold uppercase tracking-wider text-[#C6A269]"
              >
                Access code
              </label>
              <div className="mt-1.5 flex border border-[#51463A] bg-[#171511] focus-within:border-[#C6A269]">
                <input
                  id="access-code"
                  name="accessCode"
                  type={showTeamSecret ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  disabled={submitting}
                  required
                  className="block w-full bg-transparent px-3 py-2.5 font-mono text-sm text-[#EBD3AF] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowTeamSecret((v) => !v)}
                  aria-label={
                    showTeamSecret ? 'Hide access code' : 'Show access code'
                  }
                  aria-pressed={showTeamSecret}
                  disabled={submitting}
                  className="border-l border-[#51463A] bg-[#302B24] px-3 text-xs font-semibold text-[#EBD3AF] hover:bg-[#3B352C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269]"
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
                className="block text-xs font-bold uppercase tracking-wider text-[#C6A269]"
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
                className="mt-1.5 block w-full border border-[#51463A] bg-[#171511] px-3 py-2.5 text-sm text-[#EBD3AF] placeholder:text-[#9C8F7D]/60 focus:border-[#C6A269] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="staff-password"
                className="block text-xs font-bold uppercase tracking-wider text-[#C6A269]"
              >
                Password
              </label>
              <div className="mt-1.5 flex border border-[#51463A] bg-[#171511] focus-within:border-[#C6A269]">
                <input
                  id="staff-password"
                  name="password"
                  type={showStaffPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  disabled={submitting}
                  required
                  className="block w-full bg-transparent px-3 py-2.5 text-sm text-[#EBD3AF] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowStaffPassword((v) => !v)}
                  aria-label={
                    showStaffPassword ? 'Hide password' : 'Show password'
                  }
                  aria-pressed={showStaffPassword}
                  disabled={submitting}
                  className="border-l border-[#51463A] bg-[#302B24] px-3 text-xs font-semibold text-[#EBD3AF] hover:bg-[#3B352C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269]"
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
            className="mt-4 border border-[#C43D32] bg-[#2D1815] px-3 py-2 text-xs font-medium text-[#EBD3AF]"
          >
            {errorMessage}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="mt-5 w-full border border-[#C6A269]/70 bg-[#C43D32] px-4 py-2.5 text-sm font-bold uppercase tracking-widest text-[#EBD3AF] hover:bg-[#a93228] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269] focus-visible:ring-offset-2 focus-visible:ring-offset-[#24211C] disabled:cursor-not-allowed disabled:opacity-60"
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
