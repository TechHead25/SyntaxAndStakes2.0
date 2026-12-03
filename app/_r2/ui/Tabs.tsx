"use client";

import { cx, focusRing } from "./cx";

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { id: T; label: string; count?: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-zinc-200">
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={on}
            aria-controls={`panel-${t.id}`}
            onClick={() => onChange(t.id)}
            className={cx(
              "-mb-px flex h-10 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors cursor-pointer",
              on ? "border-blue-700 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-900",
              focusRing,
              "focus-visible:ring-offset-0",
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span className={cx("rounded px-1.5 text-xs tabular-nums", on ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600")}>
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
