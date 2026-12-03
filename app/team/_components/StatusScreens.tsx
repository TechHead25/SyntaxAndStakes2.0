import type { ReactNode } from "react";
import type { TeamState } from "@/app/_r2/types";

function Screen({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <section className="mx-auto mt-10 max-w-2xl rounded-md border border-zinc-200 bg-white px-6 py-8 sm:px-10 sm:py-10">
      <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">{eyebrow}</p>
      <h2 className="mt-2 text-2xl font-semibold leading-tight text-zinc-900 sm:text-[28px]">{title}</h2>
      <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-zinc-700">{children}</div>
    </section>
  );
}

export function WaitingScreen({ state }: { state: TeamState }) {
  return (
    <Screen eyebrow="Waiting for Round 2" title="Round 2 hasn’t started yet">
      <p>
        You’re signed in as <strong className="text-zinc-900">{state.team.code} · {state.team.name}</strong>. Keep this page open.
        It updates by itself when the round begins, so there’s no need to refresh.
      </p>
      <div className="rounded-md border border-zinc-200 bg-zinc-50 px-5 py-4">
        <p className="text-sm font-semibold text-zinc-900">How Round 2 works</p>
        <ol className="mt-3 space-y-3 text-[15px]">
          {[
            ["Choose a theme.", "Pick one of five. Your choice is final for your team."],
            ["Build, and watch for drops.", "New requirements appear on this page during the round. Build each one into your project."],
            ["Submit your link.", "Paste a link to your project (repository, live site or shared folder). You can update it until the deadline."],
          ].map(([a, b], i) => (
            <li key={i} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">{i + 1}</span>
              <span>
                <strong className="font-semibold text-zinc-900">{a}</strong> {b}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </Screen>
  );
}

export function ThankYouScreen({ state }: { state: TeamState }) {
  return (
    <Screen eyebrow={`${state.team.code} · ${state.team.name}`} title="Thank you for participating">
      <p>Your team did not qualify for Round 2. Thank you for taking part in Syntax &amp; Stakes.</p>
      <p>You’re welcome to stay and follow the remaining rounds on the main screen.</p>
    </Screen>
  );
}
