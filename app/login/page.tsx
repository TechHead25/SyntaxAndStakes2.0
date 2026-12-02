import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/LoginForm';
import { isDevMockEnabled } from '@/lib/mock';
import {
  getCurrentUserProfile,
  isSupabaseConfigured,
} from '@/lib/supabase/server';
import { ROLE_HOME } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const supabaseConfigured = isSupabaseConfigured();
  const devMockEnabled = isDevMockEnabled();

  const session = await getCurrentUserProfile();

  if (session?.profile) {
    redirect(ROLE_HOME[session.profile.role]);
  }

  const missingProfile =
    Boolean(session && !session.profile) || params.error === 'missing_profile';

  return (
    <main className="flex min-h-screen flex-col justify-center bg-[#171511] px-4 py-8 text-[#EBD3AF] sm:px-8 lg:py-12">
      <div className="mx-auto grid w-full max-w-5xl gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
        {/* Left: Editorial Event Composition */}
        <section className="space-y-5 lg:col-span-7">
          <div className="flex items-center gap-3">
            <span className="h-px w-8 bg-[#C6A269]" aria-hidden="true" />
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#EBD3AF]">
              Coding Club BMSITM Presents
            </p>
          </div>

          <div>
            <h1 className="ss-font-display text-5xl font-black leading-[0.95] tracking-tight text-[#EBD3AF] sm:text-6xl lg:text-7xl">
              SYNTAX &amp;
              <span className="mt-1 flex flex-wrap items-center gap-3">
                <span className="text-[#C43D32]">STAKES</span>
                <span className="inline-block -skew-x-6 border-2 border-[#EBD3AF] px-3 py-0.5 text-3xl font-extrabold text-[#EBD3AF] sm:text-4xl lg:text-5xl">
                  2.0
                </span>
              </span>
            </h1>
            <p className="mt-3 text-sm font-semibold italic tracking-wide text-[#C6A269] sm:text-base">
              THREE ROUNDS. ONE WINNING TEAM.
            </p>
          </div>

          <div
            aria-hidden="true"
            className="flex items-center gap-4 text-lg tracking-widest"
          >
            <span className="text-[#C43D32]">♦</span>
            <span className="text-[#EBD3AF]">♠</span>
            <span className="text-[#C43D32]">♥</span>
            <span className="text-[#EBD3AF]">♣</span>
            <div className="ss-checkerboard flex-1 opacity-80" />
          </div>

          <div className="grid grid-cols-1 gap-3 border-y border-[#51463A] py-4 text-xs sm:grid-cols-3">
            <div>
              <p className="font-bold uppercase tracking-wider text-[#9C8F7D]">
                Event Date
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#EBD3AF]">
                04 DECEMBER 2026
              </p>
            </div>
            <div>
              <p className="font-bold uppercase tracking-wider text-[#9C8F7D]">
                Rounds
              </p>
              <p className="mt-1 font-semibold tracking-wide text-[#EBD3AF]">
                HOUSIE · CHAOS · AUCTION
              </p>
            </div>
            <div>
              <p className="font-bold uppercase tracking-wider text-[#9C8F7D]">
                Format
              </p>
              <p className="mt-1 font-semibold tracking-wide text-[#C6A269]">
                SOLVE. BUILD. BID. WIN.
              </p>
            </div>
          </div>
        </section>

        {/* Right: Authentication Panel */}
        <section className="mx-auto w-full max-w-md lg:col-span-5 lg:max-w-none">
          <LoginForm
            supabaseConfigured={supabaseConfigured}
            devMockEnabled={devMockEnabled}
            initialMissingProfile={missingProfile}
            initialSessionEmail={session?.email ?? null}
          />
        </section>
      </div>
    </main>
  );
}
