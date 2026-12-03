'use client';

import { useCallback, useState } from 'react';
import { useToast } from '@/components/Toast';

/**
 * Runs one console action at a time per key, shows a toast on failure (and
 * optionally on success), then refreshes the feed so every pane updates.
 */
export function useAction(refresh: () => Promise<void>) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run = useCallback(
    async <T,>(key: string, fn: () => Promise<T>, success?: string | ((r: T) => string)): Promise<T | undefined> => {
      setBusy(key);
      try {
        const result = await fn();
        if (success) toast.success(typeof success === 'function' ? success(result) : success);
        return result;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Action failed');
        return undefined;
      } finally {
        setBusy(null);
        void refresh();
      }
    },
    [refresh, toast],
  );

  return { busy, run };
}
