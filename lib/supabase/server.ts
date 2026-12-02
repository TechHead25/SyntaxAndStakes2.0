import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { ProfileRow } from '@/lib/types';

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export async function createClient() {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY',
    );
  }

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Server Components cannot mutate response cookies; proxy.ts handles refresh.
        }
      },
    },
  });
}

export interface CurrentUserProfileResult {
  userId: string;
  email: string | null;
  profile: ProfileRow | null;
  profileError: string | null;
}

export async function getCurrentUserProfile(): Promise<CurrentUserProfileResult | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return null;
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, role, team_id, display_name, created_at')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return {
        userId: user.id,
        email: user.email ?? null,
        profile: null,
        profileError:
          profileError?.message ?? 'No profile record found for this account.',
      };
    }

    return {
      userId: user.id,
      email: user.email ?? null,
      profile: profile as ProfileRow,
      profileError: null,
    };
  } catch {
    return null;
  }
}
