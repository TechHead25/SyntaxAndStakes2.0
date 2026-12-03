"use client";

import { ScoreButtons } from "@/app/_r2/ui/Segmented";
import { inputClass } from "@/app/_r2/ui/Field";
import { Badge } from "@/app/_r2/ui/Badge";
import { cx } from "@/app/_r2/ui/cx";
import { table, td, tdNum, th, thNum, thead } from "@/app/_r2/ui/table";
import {
  COHESION_MAX,
  DEMO_MAX,
  DROP_COUNT,
  INTEGRATION_MAX,
  POLISH_MAX,
  PRESENCE_MAX,
} from "@/app/_r2/score";
import { fmtTime } from "@/app/_r2/time";
import type { Drop, EntryRow, ScoreFields, TeamRow } from "@/app/_r2/types";

export function TeamHeader({ team, theme, entry }: { team: TeamRow; theme: string | null; entry: EntryRow | undefined }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 bg-white px-6 py-5">
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">{theme ?? "No theme chosen"}</p>
        <h2 className="mt-1 flex items-baseline gap-2.5 text-[22px] font-semibold leading-tight text-zinc-900">
          <span className="tabular-nums">{team.code}</span>
          <span className="truncate font-normal text-zinc-700">{team.name}</span>
        </h2>
        <p className="mt-1 text-[13px] tabular-nums text-zinc-500">
          {entry?.submitted_at ? `Submitted at ${fmtTime(entry.submitted_at)}` : "No submission yet"}
        </p>
      </div>
      <div className="flex max-w-full flex-col items-end gap-2">
        {entry?.url ? (
          <a
            href={entry.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 max-w-[420px] items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <span className="truncate">Open submission · {entry.url.replace(/^https?:\/\//, "")}</span>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden className="shrink-0">
              <path d="M4.5 2.5h5v5M9.5 2.5L3 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </a>
        ) : (
          !entry?.note && <Badge tone="neutral">No link submitted</Badge>
        )}
        {entry?.note && (
          <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm text-amber-900">Offline: {entry.note}</p>
        )}
      </div>
    </div>
  );
}

export function ScoreForm({
  value,
  drops,
  disabled,
  onChange,
}: {
  value: ScoreFields;
  drops: Drop[];
  disabled: boolean;
  onChange: (v: ScoreFields) => void;
}) {
  const dropBy = new Map(drops.map((d) => [d.id, d]));
  const setArr = (key: "presence" | "integration", i: number, v: number) => {
    const next = [...value[key]];
    next[i] = v;
    onChange({ ...value, [key]: next });
  };

  return (
    <div className="space-y-6 px-6 py-5">
      <section aria-labelledby="per-drop">
        <h3 id="per-drop" className="text-sm font-semibold text-zinc-900">
          Drops <span className="font-normal text-zinc-500">· presence and integration, 0–3 each</span>
        </h3>
        <div className="mt-2 overflow-x-auto rounded-md border border-zinc-200 bg-white">
          <table className={table}>
            <thead className={thead}>
              <tr>
                <th className={th}>Drop</th>
                <th className={cx(th, "w-[184px]")}>Presence (0–{PRESENCE_MAX})</th>
                <th className={cx(th, "w-[184px]")}>Integration (0–{INTEGRATION_MAX})</th>
                <th className={cx(thNum, "w-16")}>Sum</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: DROP_COUNT }, (_, i) => {
                const d = dropBy.get(i + 1);
                return (
                  <tr key={i}>
                    <td className={cx(td, "max-w-0")}>
                      <span className="mr-2 font-semibold tabular-nums text-zinc-500">{i + 1}</span>
                      <span className="truncate text-zinc-900" title={d?.body || undefined}>
                        {d?.title ?? `Drop ${i + 1}`}
                      </span>
                    </td>
                    <td className={cx(td, "py-1.5")}>
                      <ScoreButtons
                        label={`Drop ${i + 1} presence`}
                        value={value.presence[i]}
                        max={PRESENCE_MAX}
                        disabled={disabled}
                        onChange={(v) => setArr("presence", i, v)}
                      />
                    </td>
                    <td className={cx(td, "py-1.5")}>
                      <ScoreButtons
                        label={`Drop ${i + 1} integration`}
                        value={value.integration[i]}
                        max={INTEGRATION_MAX}
                        disabled={disabled}
                        onChange={(v) => setArr("integration", i, v)}
                      />
                    </td>
                    <td className={cx(tdNum, "text-zinc-600")}>{value.presence[i] + value.integration[i]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="whole-project" className="grid gap-x-8 gap-y-4 sm:grid-cols-[auto_1fr]">
        <h3 id="whole-project" className="text-sm font-semibold text-zinc-900 sm:col-span-2">
          Whole project
        </h3>
        {(
          [
            ["cohesion", "Cohesion", COHESION_MAX],
            ["polish", "Polish", POLISH_MAX],
            ["demo", "Demo", DEMO_MAX],
          ] as const
        ).map(([key, label, max]) => (
          <div key={key} className="contents">
            <p className="flex items-center text-sm text-zinc-800">
              {label} <span className="ml-1.5 text-zinc-500">(0–{max})</span>
            </p>
            <div>
              <ScoreButtons label={label} value={value[key]} max={max} disabled={disabled} onChange={(v) => onChange({ ...value, [key]: v })} />
            </div>
          </div>
        ))}
      </section>

      <section>
        <label htmlFor="judge-notes" className="text-sm font-semibold text-zinc-900">
          Notes <span className="font-normal text-zinc-500">· optional, visible to organisers</span>
        </label>
        <textarea
          id="judge-notes"
          rows={3}
          disabled={disabled}
          className={cx(inputClass, "mt-2 py-2 leading-relaxed")}
          value={value.notes}
          onChange={(e) => onChange({ ...value, notes: e.target.value })}
        />
      </section>
    </div>
  );
}
