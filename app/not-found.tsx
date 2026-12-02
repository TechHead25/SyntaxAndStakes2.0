import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#171511] px-6 py-12 text-[#EBD3AF]">
      <div className="w-full max-w-xl rounded border border-[#51463A] border-t-4 border-t-[#C43D32] bg-[#24211C] p-8 text-center sm:p-10">
        <div
          className="flex items-center justify-center gap-4 text-sm tracking-widest"
          aria-hidden="true"
        >
          <span className="text-[#C43D32]">♦</span>
          <span className="text-[#EBD3AF]">♠</span>
          <span className="text-[#C43D32]">♥</span>
          <span className="text-[#EBD3AF]">♣</span>
        </div>

        <p className="mt-4 font-mono text-xs font-bold uppercase tracking-[0.26em] text-[#C6A269]">
          Error 404
        </p>

        <h1 className="ss-font-display mt-2 text-5xl uppercase tracking-wide text-[#EBD3AF] sm:text-6xl">
          Page Not Found
        </h1>

        <div className="ss-checkerboard mx-auto mt-5 h-2 w-40 opacity-80" />

        <p className="mt-5 text-sm leading-relaxed text-[#9C8F7D]">
          The requested Syntax &amp; Stakes 2.0 station or page is not available
          at this address. Return to the main event portal or sign in with your
          credentials.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="rounded border border-[#C43D32] bg-[#C43D32] px-5 py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-[#EBD3AF] transition-colors hover:bg-[#A63128]"
          >
            Return to Home
          </Link>
          <Link
            href="/login"
            className="rounded border border-[#51463A] bg-[#171511] px-5 py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-[#EBD3AF] transition-colors hover:border-[#C6A269] hover:text-[#C6A269]"
          >
            Sign In
          </Link>
        </div>
      </div>
    </main>
  );
}
