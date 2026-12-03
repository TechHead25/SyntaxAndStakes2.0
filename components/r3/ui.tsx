'use client';

import {
  forwardRef,
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import type { LotStatus } from '@/lib/r3/types';

// Palette shared with the M2 shell (app/layout.tsx, RoleGate, r1-admin-theme).
export const C = {
  bg: '#171511',
  surface: '#24211C',
  raised: '#302B24',
  fg: '#EBD3AF',
  muted: '#9C8F7D',
  border: '#51463A',
  gold: '#C6A269',
  red: '#C43D32',
  green: '#6FA36B',
};

/** Small caption above a stat or field group (Round 1 stat-card label). */
export const LABEL = 'text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]';
/** Table header row, as in the Round 1 question bank. */
export const THEAD = 'bg-[#302B24] text-left text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]';
/** Inner box inside a panel. */
export const BOX = 'rounded border border-[#51463A] bg-[#171511]';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function Panel({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cx('overflow-hidden rounded border border-[#51463A] bg-[#24211C]', className)}>
      {title || actions ? (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-b border-[#51463A] px-5 py-3">
          <h2 className="text-base font-semibold text-[#EBD3AF]">{title}</h2>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cx('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

type Variant = 'primary' | 'secondary' | 'danger' | 'alert' | 'ghost' | 'success';

// Same button language as the Control Centre and Round 1 admin: gold fill for
// the main action, bordered surface for the rest, red outline for destructive.
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-[#C6A269] text-[#171511] hover:bg-[#d7b979] border-[#C6A269]',
  secondary: 'bg-[#24211C] text-[#EBD3AF] hover:bg-[#302B24] border-[#51463A] hover:border-[#C6A269]',
  danger: 'bg-[#171511] text-[#f08072] hover:bg-[#C43D32]/15 border-[#C43D32]',
  alert: 'bg-[#C43D32] text-white hover:bg-[#d24b40] border-[#C43D32]',
  success: 'bg-[#43866a]/20 text-[#70b895] hover:bg-[#43866a]/30 border-[#43866a]',
  ghost: 'bg-transparent text-[#9C8F7D] hover:text-[#EBD3AF] border-transparent',
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' | 'xl'; busy?: boolean }
>(function Button({ variant = 'secondary', size = 'md', busy, className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || busy}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded border font-semibold transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269]',
        'disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' && 'min-h-8 px-3 py-1.5 text-xs',
        size === 'md' && 'min-h-10 px-3.5 py-2 text-sm',
        size === 'lg' && 'min-h-12 px-5 py-2.5 text-base',
        size === 'xl' && 'min-h-14 w-full px-6 py-3 text-lg',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {busy ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" /> : null}
      {children}
    </button>
  );
});

/**
 * Two-click confirm (same pattern as M2's round close): the first click arms
 * it, the second within 10 s runs the action.
 */
export function ConfirmButton({
  onConfirm,
  children,
  confirmLabel = 'Click again to confirm',
  variant = 'danger',
  size = 'md',
  disabled,
  busy,
  className,
}: {
  onConfirm: () => void;
  children: ReactNode;
  confirmLabel?: string;
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  disabled?: boolean;
  busy?: boolean;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), 10_000);
    return () => window.clearTimeout(id);
  }, [armed]);
  return (
    <Button
      variant={armed ? 'alert' : variant}
      size={size}
      disabled={disabled}
      busy={busy}
      className={cx(armed && 'animate-pulse', className)}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
    >
      {armed ? confirmLabel : children}
    </Button>
  );
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function TextInput({ className, ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={cx(
          'min-h-10 w-full rounded border border-[#51463A] bg-[#171511] px-3 py-2 text-sm text-[#EBD3AF] placeholder:text-[#9C8F7D]',
          'focus:border-[#C6A269] focus:outline-none disabled:opacity-50 [color-scheme:dark]',
          className,
        )}
        {...rest}
      />
    );
  },
);

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-[#EBD3AF]">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-[#9C8F7D]">{hint}</span> : null}
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-start gap-3 rounded border border-[#51463A] bg-[#171511] p-3 text-left transition-colors hover:border-[#C6A269] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269] disabled:opacity-50"
    >
      <span
        className={cx(
          'mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full border px-0.5 transition-colors',
          checked ? 'justify-end border-[#C6A269] bg-[#C6A269]' : 'justify-start border-[#51463A] bg-[#302B24]',
        )}
      >
        <span className={cx('h-3.5 w-3.5 rounded-full', checked ? 'bg-[#171511]' : 'bg-[#9C8F7D]')} />
      </span>
      <span>
        <span className="block text-sm font-semibold text-[#EBD3AF]">{label}</span>
        {description ? <span className="block text-xs text-[#9C8F7D]">{description}</span> : null}
      </span>
    </button>
  );
}

const STATUS_STYLE: Record<LotStatus, string> = {
  draft: 'border-[#51463A] bg-[#302B24] text-[#9C8F7D]',
  bidding: 'border-[#C6A269] bg-[#C6A269]/20 text-[#e0b96f]',
  awarded: 'border-[#C6A269] bg-[#C6A269]/10 text-[#e0b96f]',
  solving: 'border-[#43866a] bg-[#43866a]/20 text-[#70b895]',
  closed: 'border-[#51463A] bg-[#24211C] text-[#9C8F7D]',
};

export function StatusChip({ status, className }: { status: LotStatus; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold capitalize',
        STATUS_STYLE[status],
        className,
      )}
    >
      {status}
    </span>
  );
}

export function Badge({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'gold' | 'green' | 'red' }) {
  return (
    <span
      className={cx(
        'inline-flex items-center whitespace-nowrap rounded border px-2 py-0.5 text-xs font-semibold',
        tone === 'muted' && 'border-[#51463A] bg-[#302B24] text-[#9C8F7D]',
        tone === 'gold' && 'border-[#C6A269] bg-[#C6A269]/15 text-[#e0b96f]',
        tone === 'green' && 'border-[#43866a] bg-[#43866a]/20 text-[#70b895]',
        tone === 'red' && 'border-[#C43D32] bg-[#C43D32]/15 text-[#f08072]',
      )}
    >
      {children}
    </span>
  );
}

export function Countdown({
  label,
  seconds,
  paused,
  size = 'md',
}: {
  label: string;
  seconds: number | null;
  paused?: boolean;
  size?: 'md' | 'lg';
}) {
  const urgent = seconds !== null && seconds <= 10;
  const over = seconds === 0;
  const m = seconds === null ? '--' : String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = seconds === null ? '--' : String(seconds % 60).padStart(2, '0');
  return (
    <div
      className={cx(
        'flex items-center justify-between gap-4 rounded border px-4',
        size === 'lg' ? 'py-3' : 'py-2',
        over ? 'border-[#C43D32] bg-[#3a1d19]' : urgent ? 'border-[#C43D32]' : 'border-[#51463A] bg-[#171511]',
      )}
      role="timer"
      aria-live="off"
    >
      <span className={LABEL}>
        {label}
        {paused ? <span className="ml-2 text-[#C43D32]">Paused</span> : null}
      </span>
      <span
        className={cx(
          'whitespace-nowrap font-mono font-bold tabular-nums',
          size === 'lg' ? 'text-3xl sm:text-4xl' : 'text-2xl',
          over || urgent ? 'text-[#e0786e]' : 'text-[#EBD3AF]',
        )}
      >
        {over ? "TIME'S UP" : `${m}:${s}`}
      </span>
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded border border-dashed border-[#51463A] p-6 text-center text-sm text-[#9C8F7D]">{children}</p>;
}

export function ErrorBanner({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded border border-[#C43D32] bg-[#C43D32]/15 px-4 py-3 text-sm text-[#f08072]">
      {children}
    </div>
  );
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

export function credits(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return n.toLocaleString('en-IN');
}
