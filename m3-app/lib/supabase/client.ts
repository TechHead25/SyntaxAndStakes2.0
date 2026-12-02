import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./config";

let browserClient: SupabaseClient | null = null;

/**
 * Returns a singleton browser Supabase client using public env vars,
 * or null if Supabase env vars are not configured.
 */
export function createClient(): SupabaseClient | null {
  if (browserClient) {
    return browserClient;
  }

  const env = getSupabaseEnv();
  if (!env) {
    return null;
  }

  browserClient = createBrowserClient(env.url, env.anonKey);
  return browserClient;
}
