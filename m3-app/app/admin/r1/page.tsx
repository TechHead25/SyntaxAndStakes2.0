import { QuestionBankEditor } from "@/components/r1/QuestionBankEditor";

const UPCOMING_TABS = [
  "Decoys",
  "Generate Grids",
  "Print Grids",
  "Validator",
  "Leaderboard",
] as const;

export default function AdminRound1Page() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                Syntax &amp; Stakes 2.0 · Round 1 Coding Housie
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                Round 1 Admin — Question Bank
              </h1>
            </div>
            <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              M3 Stage 1
            </span>
          </div>

          <nav
            aria-label="Round 1 sections"
            className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3"
          >
            <span className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">
              Question Bank
            </span>
            {UPCOMING_TABS.map((tab) => (
              <span
                key={tab}
                title="Planned for upcoming stage"
                className="cursor-not-allowed rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-400"
              >
                {tab}
              </span>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <QuestionBankEditor />
      </main>
    </div>
  );
}
