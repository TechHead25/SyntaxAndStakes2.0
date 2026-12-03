'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { createClient } from '@/lib/supabase/client';
import { isDevMockEnabled, mockRpc } from '@/lib/mock';

export interface TimerProps {
  label?: string | null;
  endsAt: string | null;
  pausedAt?: string | null;
  serverNow?: string | null;
  syncServerClock?: boolean;
  size?: 'compact' | 'default' | 'large' | 'projector';
  theme?: 'light' | 'dark';
  className?: string;
}

const emptySubscribe = () => () => {};

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function Timer({
  label,
  endsAt,
  pausedAt = null,
  serverNow = null,
  syncServerClock = true,
  size = 'default',
  theme = 'dark',
  className = '',
}: TimerProps) {
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [offsetMs, setOffsetMs] = useState<number>(0);
  const [clientNowMs, setClientNowMs] = useState<number>(0);

  useEffect(() => {
    if (!isHydrated || !serverNow) return;
    const parsed = Date.parse(serverNow);
    if (Number.isNaN(parsed)) return;

    const id = window.setTimeout(() => {
      setOffsetMs(parsed - Date.now());
    }, 0);
    return () => window.clearTimeout(id);
  }, [isHydrated, serverNow]);

  useEffect(() => {
    if (!isHydrated || !syncServerClock) return;

    let cancelled = false;

    const syncClock = async () => {
      const startedAt = Date.now();
      if (isDevMockEnabled()) {
        await Promise.resolve();
        const mocked = mockRpc<string>('server_now');
        const parsed = Date.parse(mocked);
        if (!cancelled && !Number.isNaN(parsed)) {
          setOffsetMs(parsed - Date.now());
        }
        return;
      }

      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc('server_now');
        if (cancelled || error || typeof data !== 'string') return;
        const parsed = Date.parse(data);
        if (!Number.isNaN(parsed)) {
          const finishedAt = Date.now();
          const rttHalf = Math.round((finishedAt - startedAt) / 2);
          setOffsetMs(parsed - (finishedAt - rttHalf));
        }
      } catch {
        // Ignore transient sync errors; local clock continues with last offset.
      }
    };

    const initialId = window.setTimeout(() => {
      void syncClock();
    }, 0);
    const syncId = window.setInterval(() => {
      void syncClock();
    }, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncClock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      window.clearTimeout(initialId);
      window.clearInterval(syncId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isHydrated, syncServerClock]);

  useEffect(() => {
    if (!isHydrated || !endsAt || pausedAt) return;
    const immediateId = window.setTimeout(() => {
      setClientNowMs(Date.now());
    }, 0);
    const tickId = window.setInterval(() => {
      setClientNowMs(Date.now());
    }, 250);
    const handleWake = () => {
      if (document.visibilityState === 'visible') {
        setClientNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('focus', handleWake);
    return () => {
      window.clearTimeout(immediateId);
      window.clearInterval(tickId);
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('focus', handleWake);
    };
  }, [isHydrated, endsAt, pausedAt]);

  const endsAtMs = endsAt ? Date.parse(endsAt) : NaN;
  const pausedAtMs = pausedAt ? Date.parse(pausedAt) : NaN;
  const serverNowMs = serverNow ? Date.parse(serverNow) : NaN;
  const isPaused = Boolean(pausedAt) && !Number.isNaN(pausedAtMs);

  let remainingMs: number | null = null;
  if (endsAt && !Number.isNaN(endsAtMs)) {
    if (isPaused) {
      // Deterministic paused remaining time: identical on SSR and client.
      remainingMs = Math.max(0, endsAtMs - pausedAtMs);
    } else if (!isHydrated || clientNowMs === 0) {
      // Deterministic SSR / initial hydration snapshot from serverNow if provided.
      if (!Number.isNaN(serverNowMs)) {
        remainingMs = Math.max(0, endsAtMs - serverNowMs);
      }
    } else {
      remainingMs = Math.max(0, endsAtMs - (clientNowMs + offsetMs));
    }
  }

  const isExpired = remainingMs === 0 && !isPaused;
  const isDark = theme === 'dark';

  const sizeStyles = {
    compact: {
      wrapper: 'flex items-center gap-2',
      label: isDark
        ? 'text-xs font-medium text-[#9C8F7D]'
        : 'text-xs font-medium text-neutral-600',
      clock: 'font-mono text-sm font-semibold tabular-nums tracking-tight',
      badge: isDark
        ? 'border border-[#C43D32] bg-[#C43D32]/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#EBD3AF]'
        : 'border border-[#C43D32] bg-red-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#C43D32]',
      endedBadge: isDark
        ? 'border border-[#C43D32] bg-[#C43D32]/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#EBD3AF]'
        : 'border border-[#C43D32] bg-red-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#C43D32]',
    },
    default: {
      wrapper: 'flex flex-col gap-1',
      label: isDark
        ? 'text-xs font-medium uppercase tracking-wider text-[#9C8F7D]'
        : 'text-xs font-medium uppercase tracking-wider text-neutral-600',
      clock: 'font-mono text-3xl font-bold tabular-nums tracking-tight',
      badge: isDark
        ? 'border border-[#C43D32] bg-[#C43D32] px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-[#EBD3AF]'
        : 'border border-[#C43D32] bg-red-50 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-[#C43D32]',
      endedBadge: isDark
        ? 'border border-[#C43D32] bg-[#C43D32]/20 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-[#EBD3AF]'
        : 'border border-[#C43D32] bg-red-50 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-[#C43D32]',
    },
    large: {
      wrapper: 'flex flex-col gap-1.5',
      label: isDark
        ? 'text-xs font-semibold uppercase tracking-widest text-[#9C8F7D]'
        : 'text-xs font-semibold uppercase tracking-widest text-neutral-600',
      clock: 'font-mono text-5xl font-bold tabular-nums tracking-tight',
      badge: isDark
        ? 'border border-[#C43D32] bg-[#C43D32] px-2.5 py-1 text-xs font-bold uppercase tracking-widest text-[#EBD3AF]'
        : 'border border-[#C43D32] bg-red-50 px-2.5 py-1 text-xs font-bold uppercase tracking-widest text-[#C43D32]',
      endedBadge: isDark
        ? 'border border-[#C43D32] bg-[#C43D32]/20 px-2.5 py-1 text-xs font-bold uppercase tracking-widest text-[#EBD3AF]'
        : 'border border-[#C43D32] bg-red-50 px-2.5 py-1 text-xs font-bold uppercase tracking-widest text-[#C43D32]',
    },
    projector: {
      wrapper: 'flex flex-col gap-2',
      label: isDark
        ? 'text-sm font-bold uppercase tracking-widest text-[#9C8F7D] 2xl:text-base'
        : 'text-sm font-bold uppercase tracking-widest text-neutral-600',
      clock:
        'font-mono text-6xl font-bold tabular-nums tracking-tight 2xl:text-8xl',
      badge: isDark
        ? 'border border-[#C43D32] bg-[#C43D32] px-3 py-1 text-sm font-bold uppercase tracking-widest text-[#EBD3AF]'
        : 'border border-[#C43D32] bg-red-50 px-3 py-1 text-sm font-bold uppercase tracking-widest text-[#C43D32]',
      endedBadge: isDark
        ? 'border border-[#C43D32] bg-[#C43D32]/20 px-3 py-1 text-sm font-bold uppercase tracking-widest text-[#EBD3AF]'
        : 'border border-[#C43D32] bg-red-50 px-3 py-1 text-sm font-bold uppercase tracking-widest text-[#C43D32]',
    },
  }[size];

  const clockColor = isDark
    ? isExpired
      ? 'text-[#C43D32]'
      : isPaused
        ? 'text-[#C6A269]'
        : 'text-[#EBD3AF]'
    : isExpired
      ? 'text-[#C43D32]'
      : isPaused
        ? 'text-amber-800'
        : 'text-neutral-950';

  return (
    <div className={`${sizeStyles.wrapper} ${className}`.trim()}>
      {label ? <span className={sizeStyles.label}>{label}</span> : null}
      <div className="flex flex-wrap items-center gap-3">
        <span className={`${sizeStyles.clock} ${clockColor}`}>
          {remainingMs !== null ? formatDuration(remainingMs) : '--:--'}
        </span>
        {isPaused ? <span className={sizeStyles.badge}>PAUSED</span> : null}
        {isExpired ? (
          <span className={sizeStyles.endedBadge}>ENDED</span>
        ) : null}
      </div>
    </div>
  );
}
