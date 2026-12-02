'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useToast } from '@/components/Toast';
import { isDevMockEnabled, MOCK_STAFF_LIST } from '@/lib/mock';
import { createClient } from '@/lib/supabase/client';
import type { ProfileRow, Role } from '@/lib/types';

type StaffRole = Exclude<Role, 'team'>;

const STAFF_ROLES: Array<{ value: StaffRole; label: string }> = [
  { value: 'validator', label: 'Validator' },
  { value: 'judge', label: 'Judge' },
  { value: 'auctioneer', label: 'Auctioneer' },
  { value: 'display', label: 'Display' },
  { value: 'admin', label: 'Admin' },
];

export function StaffTab() {
  const toast = useToast();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRole>('validator');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [staffList, setStaffList] = useState<ProfileRow[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(true);
  const [staffLoadError, setStaffLoadError] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    setLoadingStaff(true);
    setStaffLoadError(null);
    try {
      if (isDevMockEnabled()) {
        setStaffList(MOCK_STAFF_LIST);
        return;
      }

      const supabase = createClient();
      const { data, error } = await supabase
        .from('profiles')
        .select('id, role, team_id, display_name, created_at')
        .neq('role', 'team')
        .order('role', { ascending: true })
        .order('display_name', { ascending: true });

      if (error) {
        throw new Error(error.message);
      }

      setStaffList((data ?? []) as ProfileRow[]);
    } catch (err) {
      setStaffLoadError(
        err instanceof Error ? err.message : 'Failed to load staff profiles',
      );
    } finally {
      setLoadingStaff(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadStaff();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadStaff]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const trimmedName = displayName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setFormError('Display name is required.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setFormError('Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmedEmail,
          password,
          role,
          display_name: trimmedName,
        }),
      });

      if (response.status === 404 || response.status === 405) {
        const msg =
          'POST /api/admin/staff is not available yet (pending M1 admin API route).';
        setFormError(msg);
        toast.error(msg);
        return;
      }

      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        const msg =
          body?.error || `Staff registration failed (HTTP ${response.status}).`;
        setFormError(msg);
        toast.error(msg);
        return;
      }

      toast.success(`Staff account created for ${trimmedName} (${role}).`);
      setDisplayName('');
      setEmail('');
      setPassword('');
      setShowPassword(false);
      await loadStaff();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to reach /api/admin/staff';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Staff Registration Form */}
      <section className="border border-neutral-300 bg-white p-5 lg:col-span-5">
        <div className="border-b border-neutral-200 pb-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">
            Create Staff Account
          </h2>
          <p className="mt-1 text-xs text-neutral-600">
            Submits to <code className="font-mono">POST /api/admin/staff</code>.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="staff-display-name"
              className="block text-xs font-semibold uppercase tracking-wider text-neutral-700"
            >
              Display Name
            </label>
            <input
              id="staff-display-name"
              type="text"
              placeholder="e.g. Validator Desk 1"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={submitting}
              required
              className="mt-1 block w-full rounded border border-neutral-300 px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none disabled:bg-neutral-100"
            />
          </div>

          <div>
            <label
              htmlFor="staff-create-email"
              className="block text-xs font-semibold uppercase tracking-wider text-neutral-700"
            >
              Email
            </label>
            <input
              id="staff-create-email"
              type="email"
              placeholder="staff@organization.org"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
              required
              className="mt-1 block w-full rounded border border-neutral-300 px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none disabled:bg-neutral-100"
            />
          </div>

          <div>
            <label
              htmlFor="staff-create-password"
              className="block text-xs font-semibold uppercase tracking-wider text-neutral-700"
            >
              Password
            </label>
            <div className="mt-1 flex rounded border border-neutral-300 focus-within:border-neutral-950">
              <input
                id="staff-create-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                required
                className="block w-full rounded-l px-3 py-2 text-sm text-neutral-950 focus:outline-none disabled:bg-neutral-100"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                disabled={submitting}
                className="border-l border-neutral-300 bg-neutral-50 px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="staff-role"
              className="block text-xs font-semibold uppercase tracking-wider text-neutral-700"
            >
              Role
            </label>
            <select
              id="staff-role"
              value={role}
              onChange={(e) => setRole(e.target.value as StaffRole)}
              disabled={submitting}
              className="mt-1 block w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none disabled:bg-neutral-100"
            >
              {STAFF_ROLES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {formError ? (
            <div
              role="alert"
              className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
            >
              {formError}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded border border-neutral-950 bg-neutral-950 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Creating Staff Account…' : 'Create Staff Account'}
          </button>
        </form>
      </section>

      {/* Existing Staff Accounts */}
      <section className="border border-neutral-300 bg-white p-5 lg:col-span-7">
        <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">
            Staff Accounts ({staffList.length})
          </h2>
          <button
            type="button"
            onClick={() => void loadStaff()}
            disabled={loadingStaff}
            className="rounded border border-neutral-300 bg-white px-3 py-1 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 disabled:opacity-50"
          >
            {loadingStaff ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {staffLoadError ? (
          <div
            role="alert"
            className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900"
          >
            {staffLoadError}
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto border border-neutral-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-600">
              <tr>
                <th className="px-3 py-2">Display Name</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Profile ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {staffList.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-neutral-500">
                    {loadingStaff ? 'Loading staff…' : 'No staff profiles found.'}
                  </td>
                </tr>
              ) : (
                staffList.map((member) => (
                  <tr key={member.id} className="bg-white">
                    <td className="px-3 py-2 font-medium text-neutral-900">
                      {member.display_name || '—'}
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-neutral-800">
                        {member.role}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-neutral-500">
                      {member.id}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
