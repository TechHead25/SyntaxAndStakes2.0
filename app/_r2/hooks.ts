"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { confirmSessionLost, SESSION_EXPIRED } from "./api";

/** Re-renders every `ms` and returns the device time (0 until mounted). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, ms);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [ms]);
  return now;
}

/** Server time minus device time, re-measured whenever a new server_now arrives. */
export function useServerOffset(serverNow: string | null | undefined): number {
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    if (!serverNow) return;
    const t = setTimeout(() => setOffset(new Date(serverNow).getTime() - Date.now()), 0);
    return () => clearTimeout(t);
  }, [serverNow]);
  return offset;
}

export interface Polled<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** Device time when data last arrived. */
  receivedAt: number;
  refresh: () => Promise<void>;
}

/**
 * Polls an async loader (table reads that M2's RPC-based usePoll doesn't
 * cover). Keeps the last good data on a failed poll. Background polls are
 * skipped while a request is in flight; a manual refresh (after a save)
 * always runs, and only the newest response is applied, so the screen never
 * shows data older than the last change.
 */
export function usePolling<T>(load: () => Promise<T>, ms = 3000): Polled<T> {
  const [state, setState] = useState<{ data: T | null; error: string | null; receivedAt: number }>({
    data: null,
    error: null,
    receivedAt: 0,
  });
  const loadRef = useRef(load);
  const seq = useRef(0);
  const inflight = useRef(0);
  const alive = useRef(true);

  useEffect(() => {
    loadRef.current = load;
  });

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    inflight.current++;
    try {
      const data = await loadRef.current();
      if (alive.current && mine === seq.current) setState({ data, error: null, receivedAt: Date.now() });
    } catch (e) {
      const msg = (await confirmSessionLost()) ? SESSION_EXPIRED : e instanceof Error ? e.message : "Request failed";
      if (alive.current && mine === seq.current) setState((s) => ({ ...s, error: msg }));
    } finally {
      inflight.current--;
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    const poll = () => {
      if (inflight.current === 0) void refresh();
    };
    const first = setTimeout(poll, 0);
    const id = setInterval(poll, ms);
    return () => {
      alive.current = false;
      clearTimeout(first);
      clearInterval(id);
    };
  }, [ms, refresh]);

  return { ...state, loading: state.data === null && state.error === null, refresh };
}

/** Runs an async action with a busy flag; errors go to onError. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async <T,>(key: string, fn: () => Promise<T>, onError: (msg: string) => void) => {
    setBusy(key);
    try {
      return await fn();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Request failed");
      return undefined;
    } finally {
      setBusy(null);
    }
  }, []);
  return { busy, run };
}

/** Warns before closing the tab while `dirty` is true. */
export function useLeaveWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
}
