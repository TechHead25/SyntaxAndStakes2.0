"use client";

import { Badge } from "@/app/_r2/ui/Badge";
import { Toggle } from "@/app/_r2/ui/Segmented";
import { inputClass } from "@/app/_r2/ui/Field";
import { cx, focusRing } from "@/app/_r2/ui/cx";
import type { TeamRow } from "@/app/_r2/types";

export type ListView = "assigned" | "all";

export interface ListItem {
  team: TeamRow;
  theme: string | null;
  hasSubmission: boolean;
  savedTotal: number | null;
  dirty: boolean;
}

export function TeamList({
  view,
  onView,
  query,
  onQuery,
  items,
  assignedCount,
  allCount,
  selectedId,
  onSelect,
}: {
  view: ListView;
  onView: (v: ListView) => void;
  query: string;
  onQuery: (q: string) => void;
  items: ListItem[];
  assignedCount: number;
  allCount: number;
  selectedId: number | null;
  onSelect: (id: number) => void;
}) {
  const scored = items.filter((i) => i.savedTotal !== null).length;

  return (
    <nav aria-label="Teams to judge" className="flex h-full flex-col">
      <div className="space-y-3 border-b border-zinc-200 p-4">
        <Toggle<ListView>
          label="Which teams"
          value={view}
          onChange={onView}
          options={[
            { value: "assigned", label: `Assigned (${assignedCount})` },
            { value: "all", label: `All (${allCount}, view only)` },
          ]}
        />
        <input
          type="search"
          aria-label="Search teams"
          placeholder="Search code, name or theme"
          className={cx(inputClass, "h-9")}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
        <div>
          <div className="flex justify-between text-[13px] text-zinc-600">
            <span>{view === "assigned" ? "Your evaluations" : "Scored by you"}</span>
            <span className="tabular-nums">
              <span className="font-semibold text-zinc-900">{scored}</span> / {items.length}
            </span>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-zinc-100">
            <div className="h-full bg-emerald-600 transition-[width]" style={{ width: items.length ? `${(scored / items.length) * 100}%` : 0 }} />
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-zinc-500">
          {query
            ? "No teams match your search."
            : view === "assigned"
              ? "No teams are assigned to you yet. The organisers assign teams; you can view all teams meanwhile."
              : "No Round 2 teams yet."}
        </p>
      ) : (
        <ul className="flex-1 overflow-y-auto">
          {items.map((it) => {
            const on = it.team.id === selectedId;
            return (
              <li key={it.team.id}>
                <button
                  type="button"
                  aria-current={on ? "true" : undefined}
                  onClick={() => onSelect(it.team.id)}
                  className={cx(
                    "flex w-full items-center gap-3 border-b border-l-[3px] border-b-zinc-100 px-4 py-2.5 text-left transition-colors cursor-pointer",
                    on ? "border-l-blue-700 bg-blue-50/70" : "border-l-transparent hover:bg-zinc-50",
                    focusRing,
                    "focus-visible:ring-inset focus-visible:ring-offset-0",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="text-sm font-semibold tabular-nums text-zinc-900">{it.team.code}</span>
                      <span className="truncate text-sm text-zinc-800">{it.team.name}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-zinc-500">
                      {it.theme ?? "No theme"}
                      {!it.hasSubmission && " · no submission"}
                    </span>
                  </span>
                  {it.dirty ? (
                    <Badge tone="warning">Unsaved</Badge>
                  ) : it.savedTotal !== null ? (
                    <Badge tone="success" dot>
                      {it.savedTotal}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">Unscored</Badge>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
