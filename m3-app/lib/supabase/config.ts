/**
 * Environment configuration helpers for Supabase.
 * Credentials are read exclusively from Next.js environment variables.
 */

export interface SupabaseEnv {
  url: string;
  anonKey: string;
}

/**
 * Returns Supabase public URL and anon key if both are configured with real values,
 * or null when running without Supabase environment configuration.
 */
export function getSupabaseEnv(): SupabaseEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

  if (!url || !anonKey) {
    return null;
  }

  // Treat unedited .env.example placeholder values as unconfigured.
  if (
    url.includes("your-project-ref.supabase.co") ||
    anonKey.includes("your-supabase-anon-key")
  ) {
    return null;
  }

  return { url, anonKey };
}

/**
 * True when NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are configured.
 */
export function isSupabaseConfigured(): boolean {
  return getSupabaseEnv() !== null;
}
