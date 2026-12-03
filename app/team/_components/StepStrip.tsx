import { cx } from "@/app/_r2/ui/cx";
import { fmtTime } from "@/app/_r2/time";
import type { TeamState } from "@/app/_r2/types";

type StepState = "done" | "current" | "upcoming";

export function StepStrip({ state, closed }: { state: TeamState; closed: boolean }) {
  const { r2 } = state;
  const theme = r2.entry?.theme_id ? r2.entry.theme_title : null;
  const submittedAt = r2.entry?.submitted_at ?? null;
  const steps: { n: number; title: string; detail: string; state: StepState }[] = [
    {
      n: 1,
      title: "Choose a theme",
      detail: theme ?? "Pick 1 of the 5 themes",
      state: theme ? "done" : "current",
    },
    {
      n: 2,
      title: "Build with the drops",
      detail: `${r2.drops.length} of ${r2.drops_total || 8} drops released`,
      state: !theme ? "upcoming" : closed ? "done" : "current",
    },
    {
      n: 3,
      title: "Submit your link",
      detail: submittedAt ? `Submitted at ${fmtTime(submittedAt)}` : closed ? "Not submitted" : "Before the deadline",
      state: submittedAt ? "done" : theme ? "current" : "upcoming",
    },
  ];

  return (
    <ol className="grid gap-px overflow-hidden rounded-md border border-zinc-200 bg-zinc-200 sm:grid-cols-3" aria-label="Round 2 steps">
      {steps.map((s) => (
        <li key={s.n} className="flex items-center gap-3 bg-white px-4 py-3" aria-current={s.state === "current" ? "step" : undefined}>
          <span
            className={cx(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold",
              s.state === "done" && "bg-emerald-600 text-white",
              s.state === "current" && "bg-blue-700 text-white",
              s.state === "upcoming" && "border border-zinc-300 text-zinc-400",
            )}
          >
            {s.state === "done" ? (
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : (
              s.n
            )}
            <span className="sr-only">{s.state === "done" ? "Done" : s.state === "current" ? "Current step" : "Upcoming"}</span>
          </span>
          <div className="min-w-0">
            <p className={cx("text-sm font-semibold", s.state === "upcoming" ? "text-zinc-400" : "text-zinc-900")}>{s.title}</p>
            <p className={cx("truncate text-[13px] tabular-nums", s.state === "upcoming" ? "text-zinc-400" : "text-zinc-600")}>{s.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
