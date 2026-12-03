'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { isDevMockEnabled, mockRpc } from '@/lib/mock';

export interface UsePollResult<T> {
  data: T | null;
  error: string | null;
  refresh: () => Promise<void>;
}

export function usePoll<T = unknown>(
  rpcName: string,
  args?: Record<string, unknown>,
  ms = 3000,
): UsePollResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  const serializedArgs = JSON.stringify(args ?? {});
  const seqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchOnce = useCallback(async () => {
    if (!rpcName) return;

    const seq = ++seqRef.current;
    const parsedArgs = JSON.parse(serializedArgs) as Record<string, unknown>;

    if (isDevMockEnabled()) {
      try {
        await Promise.resolve();
        const mocked = mockRpc<T>(rpcName, parsedArgs);
        if (mountedRef.current && seq === seqRef.current) {
          setData(mocked);
          setError(null);
        }
      } catch (err) {
        if (mountedRef.current && seq === seqRef.current) {
          setError(err instanceof Error ? err.message : 'Mock RPC failed');
        }
      }
      return;
    }

    try {
      const supabase = createClient();
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        rpcName,
        parsedArgs,
      );

      if (!mountedRef.current || seq !== seqRef.current) return;

      if (rpcError) {
        setError(rpcError.message);
        return;
      }

      setData(rpcData as T);
      setError(null);
    } catch (err) {
      if (!mountedRef.current || seq !== seqRef.current) return;
      setError(err instanceof Error ? err.message : 'Request failed');
    }
  }, [rpcName, serializedArgs]);

  useEffect(() => {
    if (!rpcName) return;

    const initialId = window.setTimeout(() => {
      void fetchOnce();
    }, 0);

    if (ms <= 0) {
      return () => window.clearTimeout(initialId);
    }

    const intervalId = window.setInterval(() => {
      void fetchOnce();
    }, ms);

    return () => {
      window.clearTimeout(initialId);
      window.clearInterval(intervalId);
    };
  }, [fetchOnce, ms, rpcName]);

  return { data, error, refresh: fetchOnce };
}
