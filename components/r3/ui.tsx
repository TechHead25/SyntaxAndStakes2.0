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
    <section className={cx('border border-[#51463A] bg-[#24211C]', className)}>
      {title || actions ? (
        <header className="flex min-h-10 items-center justify-between gap-3 border-b border-[#51463A] px-4 py-2">
          <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-[#C6A269]">{title}</h2>
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cx('p-4', bodyClassName)}>{children}</div>
    </section>
  );
}

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-[#C6A269] text-[#171511] hover:bg-[#d7b57d] border-[#C6A269]',
  secondary: 'bg-[#302B24] text-[#EBD3AF] hover:bg-[#3b352c] border-[#51463A]',
  danger: 'bg-[#C43D32] text-white hover:bg-[#d24b40] border-[#C43D32]',
  success: 'bg-[#3F6B3C] text-white hover:bg-[#4a7c46] border-[#4a7c46]',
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
        'inline-flex items-center justify-center gap-2 border font-bold uppercase tracking-wider transition-colors',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C6A269]',
        'disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' && 'h-8 px-3 text-[11px]',
        size === 'md' && 'h-10 px-4 text-xs',
        size === 'lg' && 'h-12 px-6 text-sm',
        size === 'xl' && 'h-16 w-full px-6 text-lg',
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
      variant={armed ? 'danger' : variant}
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
          'h-10 w-full border border-[#51463A] bg-[#171511] px-3 text-sm text-[#EBD3AF] placeholder:text-[#6f6557]',
          'focus:border-[#C6A269] focus:outline-none disabled:opacity-50',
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
      <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#9C8F7D]">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-[#9C8F7D]">{hint}</span> : null}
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
      className="flex w-full items-start gap-3 border border-[#51463A] bg-[#171511] p-3 text-left disabled:opacity-50"
    >
      <span
        className={cx(
          'mt-0.5 flex h-5 w-9 shrink-0 items-center border px-0.5 transition-colors',
          checked ? 'justify-end border-[#C6A269] bg-[#C6A269]' : 'justify-start border-[#51463A] bg-[#302B24]',
        )}
      >
        <span className={cx('h-3.5 w-3.5', checked ? 'bg-[#171511]' : 'bg-[#9C8F7D]')} />
      </span>
      <span>
        <span className="block text-sm font-bold text-[#EBD3AF]">{label}</span>
        {description ? <span className="block text-xs text-[#9C8F7D]">{description}</span> : null}
      </span>
    </button>
  );
}

const STATUS_STYLE: Record<LotStatus, string> = {
  draft: 'border-[#51463A] text-[#9C8F7D]',
  bidding: 'border-[#C6A269] bg-[#C6A269] text-[#171511]',
  awarded: 'border-[#C6A269] text-[#C6A269]',
  solving: 'border-[#6FA36B] bg-[#3F6B3C] text-white',
  closed: 'border-[#51463A] bg-[#302B24] text-[#9C8F7D]',
};

export function StatusChip({ status, className }: { status: LotStatus; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex h-5 items-center border px-1.5 text-[10px] font-bold uppercase tracking-wider',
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
        'inline-flex h-5 items-center border px-1.5 text-[10px] font-bold uppercase tracking-wider',
        tone === 'muted' && 'border-[#51463A] text-[#9C8F7D]',
        tone === 'gold' && 'border-[#C6A269] text-[#C6A269]',
        tone === 'green' && 'border-[#6FA36B] text-[#8fc48a]',
        tone === 'red' && 'border-[#C43D32] text-[#e0786e]',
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
        'flex items-center justify-between gap-4 border px-4',
        size === 'lg' ? 'py-3' : 'py-2',
        over ? 'border-[#C43D32] bg-[#3a1d19]' : urgent ? 'border-[#C43D32]' : 'border-[#51463A] bg-[#171511]',
      )}
      role="timer"
      aria-live="off"
    >
      <span className="text-[11px] font-bold uppercase tracking-wider text-[#9C8F7D]">
        {label}
        {paused ? <span className="ml-2 text-[#C43D32]">Paused</span> : null}
      </span>
      <span
        className={cx(
          'font-mono font-bold tabular-nums',
          size === 'lg' ? 'text-4xl' : 'text-2xl',
          over || urgent ? 'text-[#e0786e]' : 'text-[#EBD3AF]',
        )}
      >
        {over ? "TIME'S UP" : `${m}:${s}`}
      </span>
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="border border-dashed border-[#51463A] p-6 text-center text-sm text-[#9C8F7D]">{children}</p>;
}

export function ErrorBanner({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="border border-[#C43D32] bg-[#3a1d19] px-4 py-2 text-sm text-[#f0b0a8]">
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
