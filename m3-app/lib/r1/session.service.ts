import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppRole, SessionInfo } from "./types";

/**
 * Resolves the signed-in user's profile role from public.profiles.
 * Separated from UI components so auth/profile lookups stay in lib/.
 */
export async function getSupabaseSessionInfo(
  supabase: SupabaseClient
): Promise<SessionInfo> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      mode: "supabase",
      authenticated: false,
      email: null,
      role: null,
      displayName: null,
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, display_name")
    .eq("id", user.id)
    .maybeSingle();

  return {
    mode: "supabase",
    authenticated: true,
    email: user.email ?? null,
    role: (profile?.role as AppRole | undefined) ?? null,
    displayName: profile?.display_name ?? null,
  };
}

export async function signInWithEmailPassword(
  supabase: SupabaseClient,
  email: string,
  password: string
): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function signOutSession(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(error.message);
  }
}
