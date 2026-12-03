'use client';

import { createClient } from '@/lib/supabase/client';
import { isDevMockEnabled, mockRpc } from '@/lib/mock';

export async function callRpc<T = unknown>(
  rpcName: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (isDevMockEnabled()) {
    return mockRpc<T>(rpcName, args);
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc(rpcName, args ?? {});
  if (error) {
    throw new Error(error.message);
  }
  return data as T;
}
