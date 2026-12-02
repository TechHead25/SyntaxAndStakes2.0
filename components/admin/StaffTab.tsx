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

    if (isDevMockEnabled()) {
      const msg =
        'Development mock mode is active: staff creation requires the live M1 backend API (POST /api/admin/staff). Live requests are disabled in mock mode.';
      setFormError(msg);
      toast.info(msg);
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
          'Staff provisioning endpoint (/api/admin/staff) is not available yet.';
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
      <section className="rounded border border-[#51463A] bg-[#24211C] p-5 lg:col-span-5">
        <div className="border-b border-[#51463A]/80 pb-3">
          <h2 className="ss-font-display text-lg uppercase tracking-wider text-[#EBD3AF]">
            Create Staff Account
          </h2>
          <p className="mt-1 text-xs text-[#9C8F7D]">
            Provision role-scoped credentials for judges, validators, auctioneers, and stage operators.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="staff-display-name"
              className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#9C8F7D]"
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
              className="mt-1 block w-full rounded border border-[#51463A] bg-[#171511] px-3 py-2 text-sm text-[#EBD3AF] placeholder:text-[#9C8F7D]/60 focus:border-[#C6A269] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="staff-create-email"
              className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#9C8F7D]"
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
              className="mt-1 block w-full rounded border border-[#51463A] bg-[#171511] px-3 py-2 text-sm text-[#EBD3AF] placeholder:text-[#9C8F7D]/60 focus:border-[#C6A269] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="staff-create-password"
              className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#9C8F7D]"
            >
              Password
            </label>
            <div className="mt-1 flex rounded border border-[#51463A] bg-[#171511] focus-within:border-[#C6A269]">
              <input
                id="staff-create-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                required
                className="block w-full rounded-l bg-transparent px-3 py-2 text-sm text-[#EBD3AF] placeholder:text-[#9C8F7D]/60 focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                disabled={submitting}
                className="border-l border-[#51463A] bg-[#24211C] px-3 text-xs font-semibold text-[#C6A269] hover:text-[#EBD3AF]"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="staff-role"
              className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#9C8F7D]"
            >
              Role
            </label>
            <select
              id="staff-role"
              value={role}
              onChange={(e) => setRole(e.target.value as StaffRole)}
              disabled={submitting}
              className="mt-1 block w-full rounded border border-[#51463A] bg-[#171511] px-3 py-2 text-sm text-[#EBD3AF] focus:border-[#C6A269] focus:outline-none disabled:opacity-60"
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
              className="rounded border border-[#C43D32] bg-[#C43D32]/15 px-3 py-2 text-xs font-medium text-[#EBD3AF]"
            >
              {formError}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded border border-[#C6A269] bg-[#C6A269] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.14em] text-[#171511] transition-colors hover:bg-[#D6B57E] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Creating Staff Account…' : 'Create Staff Account'}
          </button>
        </form>
      </section>

      {/* Existing Staff Accounts */}
      <section className="rounded border border-[#51463A] bg-[#24211C] p-5 lg:col-span-7">
        <div className="flex items-center justify-between border-b border-[#51463A]/80 pb-3">
          <h2 className="ss-font-display text-lg uppercase tracking-wider text-[#EBD3AF]">
            Staff Accounts ({staffList.length})
          </h2>
          <button
            type="button"
            onClick={() => void loadStaff()}
            disabled={loadingStaff}
            className="rounded border border-[#51463A] bg-[#171511] px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#EBD3AF] hover:border-[#C6A269] disabled:opacity-50"
          >
            {loadingStaff ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {staffLoadError ? (
          <div
            role="alert"
            className="mt-4 rounded border border-[#C43D32] bg-[#C43D32]/15 px-3 py-2 text-xs text-[#EBD3AF]"
          >
            {staffLoadError}
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto rounded border border-[#51463A] bg-[#171511]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#51463A] bg-[#302B24] text-[11px] font-bold uppercase tracking-wider text-[#9C8F7D]">
              <tr>
                <th className="px-3 py-2.5">Display Name</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5">Account ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#51463A]/60">
              {staffList.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-3 py-8 text-center text-[#9C8F7D]"
                  >
                    {loadingStaff ? 'Loading staff…' : 'No staff profiles found.'}
                  </td>
                </tr>
              ) : (
                staffList.map((member) => (
                  <tr key={member.id} className="hover:bg-[#24211C]/70">
                    <td className="px-3 py-2.5 font-semibold text-[#EBD3AF]">
                      {member.display_name || '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          member.role === 'admin'
                            ? 'border-[#C43D32] bg-[#C43D32]/20 text-[#EBD3AF]'
                            : member.role === 'display'
                              ? 'border-[#C6A269] bg-[#C6A269]/20 text-[#C6A269]'
                              : 'border-[#51463A] bg-[#24211C] text-[#EBD3AF]'
                        }`}
                      >
                        {member.role}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-[#9C8F7D]">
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
