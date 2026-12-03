import { cx } from "@/app/_r2/ui/cx";
import { fmtTime } from "@/app/_r2/time";
import type { TeamState } from "@/app/_r2/types";

const NEW_FOR_MS = 90_000;

export function DropsFeed({ state, eventNow }: { state: TeamState; eventNow: number }) {
  const { drops, drops_total } = state.r2;
  const total = drops_total || 8;

  return (
    <section aria-labelledby="drops-heading">
      <div className="flex items-baseline justify-between gap-3 border-b border-zinc-200 pb-3">
        <h2 id="drops-heading" className="text-xl font-semibold text-zinc-900">
          Drops
        </h2>
        <p className="text-sm tabular-nums text-zinc-600">
          <span className="font-semibold text-zinc-900">{drops.length}</span> of {total} released
        </p>
      </div>

      {drops.length === 0 ? (
        <div className="mt-4 rounded-md border border-dashed border-zinc-300 px-6 py-10 text-center">
          <p className="text-[15px] font-medium text-zinc-900">No drops yet</p>
          <p className="mt-1 text-sm text-zinc-600">
            New requirements appear here during the round. You’ll see them within a few seconds, no refresh needed.
          </p>
        </div>
      ) : (
        <ol className="mt-4 space-y-3" aria-live="polite">
          {drops.map((d) => {
            const fresh = eventNow > 0 && eventNow - new Date(d.release_at).getTime() < NEW_FOR_MS;
            return (
              <li
                key={d.id}
                className={cx(
                  "rounded-md border bg-white transition-colors duration-700",
                  fresh ? "border-blue-300 bg-blue-50/50 shadow-[inset_3px_0_0_0_#1d4ed8]" : "border-zinc-200",
                )}
              >
                <article className="px-5 py-4">
                  <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                      Drop {d.id} <span className="font-normal text-zinc-400">/ {total}</span>
                    </span>
                    {fresh && <span className="rounded bg-blue-700 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white">New</span>}
                    <span className="ml-auto text-[13px] tabular-nums text-zinc-500">Released {fmtTime(d.release_at)}</span>
                  </header>
                  <h3 className="mt-1.5 text-lg font-semibold leading-snug text-zinc-900">{d.title}</h3>
                  {d.body && <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-zinc-700">{d.body}</p>}
                  {d.asset_url && (
                    <a
                      href={d.asset_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-blue-700 hover:border-zinc-400 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      Open attached resource
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
                        <path d="M4.5 2.5h5v5M9.5 2.5L3 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                      </svg>
                    </a>
                  )}
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
