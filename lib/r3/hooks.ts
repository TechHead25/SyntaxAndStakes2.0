'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isDevMockEnabled } from '@/lib/mock';
import { subscribeR3Mock } from './mock-engine';

export interface R3PollResult<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** When the last successful response arrived (ms, client clock). */
  updatedAt: number | null;
  /** Server clock minus device clock (ms), from the feed's `server_now`. */
  offset: number;
  refresh: () => Promise<void>;
}

/**
 * Polls `fetcher` every `ms` (2 s by default, as the event plan specifies),
 * refreshes immediately after the tab regains focus, and in mock mode also on
 * every change made in another tab. Out-of-order responses are dropped.
 */
export function useR3Poll<T>(
  fetcher: () => Promise<T>,
  ms: number | ((data: T | null) => number) = 2000,
  key = '',
): R3PollResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const seq = useRef(0);
  const fetcherRef = useRef(fetcher);

  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const next = await fetcherRef.current();
      if (mine !== seq.current) return;
      const receivedAt = Date.now();
      setData(next);
      setError(null);
      setUpdatedAt(receivedAt);
      const serverNow = (next as { server_now?: unknown } | null)?.server_now;
      if (typeof serverNow === 'string') {
        const measured = new Date(serverNow).getTime() - receivedAt;
        // Ignore jitter under half a second so countdowns don't flicker.
        setOffset((prev) => (Math.abs(prev - measured) > 500 ? measured : prev));
      }
    } catch (err) {
      if (mine !== seq.current) return;
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, []);

  const interval = typeof ms === 'function' ? ms(data) : ms;

  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0);
    const id = window.setInterval(() => void refresh(), interval);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    const unsub = isDevMockEnabled() ? subscribeR3Mock(() => void refresh()) : () => {};
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
      unsub();
    };
  }, [refresh, interval, key]);

  return { data, error, loading, updatedAt, offset, refresh };
}

const tickSubscribers = new Set<() => void>();
let tickTimer: number | null = null;
let tickNow = 0;

function subscribeTick(fn: () => void) {
  tickSubscribers.add(fn);
  if (tickTimer === null) {
    tickNow = Date.now();
    tickTimer = window.setInterval(() => {
      tickNow = Date.now();
      tickSubscribers.forEach((s) => s());
    }, 250);
  }
  return () => {
    tickSubscribers.delete(fn);
    if (tickSubscribers.size === 0 && tickTimer !== null) {
      window.clearInterval(tickTimer);
      tickTimer = null;
    }
  };
}

/** Client clock ticking 4×/s; 0 during SSR so markup hydrates identically. */
export function useNow(): number {
  return useSyncExternalStore(subscribeTick, () => tickNow || Date.now(), () => 0);
}

/** Seconds left until `iso` on server time (never negative). null if no deadline. */
export function secondsLeft(iso: string | null | undefined, now: number, offset: number, pausedAt?: string | null): number | null {
  if (!iso || !now) return null;
  const ref = pausedAt ? new Date(pausedAt).getTime() : now + offset;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - ref) / 1000));
}

export function formatClock(secs: number | null): string {
  if (secs === null) return '--:--';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
