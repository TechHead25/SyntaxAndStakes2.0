"use client";

import { cx, focusRing } from "./cx";

/** Tap buttons 0..max for one score value (radio group semantics). */
export function ScoreButtons({
  label,
  value,
  max,
  onChange,
  disabled,
  size = "md",
}: {
  label: string;
  value: number;
  max: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  size?: "sm" | "md";
}) {
  const opts = Array.from({ length: max + 1 }, (_, i) => i);
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-zinc-300 bg-white p-0.5">
      {opts.map((v) => {
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${label}: ${v}`}
            disabled={disabled}
            onClick={() => onChange(v)}
            className={cx(
              "rounded-[4px] font-medium tabular-nums transition-colors duration-100 cursor-pointer disabled:cursor-not-allowed",
              size === "sm" ? "h-8 w-8 text-[13px]" : "h-9 w-10 text-sm",
              on ? "bg-blue-700 text-white" : "text-zinc-700 hover:bg-zinc-100 disabled:hover:bg-transparent",
              disabled && !on && "text-zinc-400",
              focusRing,
              "focus-visible:ring-offset-0",
            )}
          >
            {v}
          </button>
        );
      })}
    </div>
  );
}

/** A small two-or-more option switch (e.g. Assigned / All teams). */
export function Toggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex w-full rounded-md border border-zinc-300 bg-zinc-50 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "h-8 flex-1 rounded-[4px] px-3 text-[13px] font-medium transition-colors duration-100 cursor-pointer",
            o.value === value ? "bg-white text-zinc-900 shadow-[0_0_0_1px_rgb(212,212,216)]" : "text-zinc-600 hover:text-zinc-900",
            focusRing,
            "focus-visible:ring-offset-0",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
