
'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { isDevMockEnabled, mockRpc } from '@/lib/mock';

export interface TimerProps {
  label?: string | null;
  endsAt: string | null;
  pausedAt?: string | null;
  serverNow?: string | null;
  syncServerClock?: boolean;
  size?: 'compact' | 'default' | 'large';
  className?: string;
}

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
  className = '',
}: TimerProps) {
  // Deterministic initial state for SSR and hydration
  const [offsetMs, setOffsetMs] = useState<number>(0);
  const [clientNowMs, setClientNowMs] = useState<number>(0);
  const [mounted, setMounted] = useState(false);

  // Initialize client clock after hydration
  useEffect(() => {
    setClientNowMs(Date.now());
    setMounted(true);
  }, []);

  // Sync with serverNow prop
  useEffect(() => {
    if (!serverNow) return;

    const parsed = Date.parse(serverNow);
    if (Number.isNaN(parsed)) return;

    const id = window.setTimeout(() => {
      setOffsetMs(parsed - Date.now());
    }, 0);

    return () => window.clearTimeout(id);
  }, [serverNow]);

  // Periodically synchronize server clock
  useEffect(() => {
    if (!syncServerClock) return;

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
        // Ignore transient sync errors.
      }
    };

    const initialId = window.setTimeout(() => {
      void syncClock();
    }, 0);

    const syncId = window.setInterval(() => {
      void syncClock();
    }, 30_000);

    return () => {
      cancelled = true;
      window.clearTimeout(initialId);
      window.clearInterval(syncId);
    };
  }, [syncServerClock]);

  // Update countdown every 250ms
  useEffect(() => {
    if (!mounted || !endsAt || pausedAt) return;

    const immediateId = window.setTimeout(() => {
      setClientNowMs(Date.now());
    }, 0);

    const tickId = window.setInterval(() => {
      setClientNowMs(Date.now());
    }, 250);

    return () => {
      window.clearTimeout(immediateId);
      window.clearInterval(tickId);
    };
  }, [mounted, endsAt, pausedAt]);

  const endsAtMs = endsAt ? Date.parse(endsAt) : NaN;
  const pausedAtMs = pausedAt ? Date.parse(pausedAt) : NaN;

  const isPaused = Boolean(pausedAt) && !Number.isNaN(pausedAtMs);

  let remainingMs: number | null = null;

  if (endsAt && !Number.isNaN(endsAtMs)) {
    if (isPaused) {
      remainingMs = Math.max(0, endsAtMs - pausedAtMs);
    } else if (mounted) {
      const referenceNowMs = clientNowMs + offsetMs;
      remainingMs = Math.max(0, endsAtMs - referenceNowMs);
    }
  }

  const isExpired = remainingMs === 0 && !isPaused;

  const sizeStyles = {
    compact: {
      wrapper: 'flex items-center gap-2',
      label: 'text-xs font-medium text-neutral-600',
      clock:
        'font-mono text-sm font-semibold tabular-nums tracking-tight',
      badge:
        'rounded border border-amber-700 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-900',
    },
    default: {
      wrapper: 'flex flex-col gap-1',
      label: 'text-xs font-medium uppercase tracking-wider text-neutral-500',
      clock:
        'font-mono text-2xl font-semibold tabular-nums tracking-tight',
      badge:
        'rounded border border-amber-700 bg-amber-50 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-amber-900',
    },
    large: {
      wrapper: 'flex flex-col gap-1.5',
      label: 'text-sm font-semibold uppercase tracking-widest text-neutral-500',
      clock:
        'font-mono text-5xl font-bold tabular-nums tracking-tight',
      badge:
        'rounded border border-amber-700 bg-amber-50 px-2.5 py-1 text-xs font-bold uppercase tracking-widest text-amber-900',
    },
  }[size];

  return (
    <div className={`${sizeStyles.wrapper} ${className}`.trim()}>
      {label ? (
        <span className={sizeStyles.label}>{label}</span>
      ) : null}

      <div className="flex items-center gap-2">
        <span
          className={`${sizeStyles.clock} ${isExpired
            ? 'text-red-700'
            : isPaused
              ? 'text-amber-900'
              : 'text-neutral-950'
            }`}
        >
          {remainingMs !== null
            ? formatDuration(remainingMs)
            : '--:--'}
        </span>


        {isPaused ? (
          <span className={sizeStyles.badge}>PAUSED</span>
        ) : null}

        {isExpired ? (
          <span className="rounded border border-red-700 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-900">
            ENDED
          </span>
        ) : null}
      </div>
    </div>
  );
}
