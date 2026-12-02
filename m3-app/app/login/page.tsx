"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { getQuestionBankGateway } from "@/lib/r1/client-gateway";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export default function StandaloneLoginPage() {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("Email and password are required.");
      return;
    }

    setSubmitting(true);
    try {
      const gateway = getQuestionBankGateway();
      await gateway.signIn(email, password);
      router.push("/admin/r1");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-xs">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          Syntax &amp; Stakes 2.0 · M3 Standalone
        </p>
        <h1 className="mt-1 text-xl font-bold text-slate-900">
          Round 1 Admin Sign In
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Temporary standalone auth screen while M2&apos;s app shell is pending.
        </p>

        {!supabaseReady ? (
          <div className="mt-6 space-y-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Supabase Not Configured</p>
            <p className="text-xs leading-relaxed text-amber-800">
              <code className="rounded bg-amber-100 px-1 py-0.5">
                NEXT_PUBLIC_SUPABASE_URL
              </code>{" "}
              and{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5">
                NEXT_PUBLIC_SUPABASE_ANON_KEY
              </code>{" "}
              are not set. The Question Bank runs in Local Mock Mode until you
              configure <code className="font-mono">.env.local</code>.
            </p>
            <Link
              href="/admin/r1"
              className="inline-flex rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Continue to Question Bank
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Admin Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {error && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:bg-slate-300"
            >
              {submitting ? "Signing in..." : "Sign In"}
            </button>

            <div className="text-center">
              <Link
                href="/admin/r1"
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Back to /admin/r1
              </Link>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
