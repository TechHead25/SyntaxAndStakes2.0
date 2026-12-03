"use client";

import { useState } from "react";
import { r2 } from "@/app/_r2/api";
import { notify } from "@/app/_r2/m2";
import { Button } from "@/app/_r2/ui/Button";
import { cx, focusRing } from "@/app/_r2/ui/cx";
import type { Theme } from "@/app/_r2/types";

export function ThemePicker({ themes, onChosen }: { themes: Theme[]; onChosen: () => void | Promise<void> }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const theme = themes.find((t) => t.id === picked) ?? null;

  const confirm = async () => {
    if (!theme) return;
    setSaving(true);
    setError(null);
    try {
      await r2().chooseTheme(theme.id);
      notify.success(`Theme locked: ${theme.title}`);
      await onChosen();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Couldn’t save your theme";
      setError(msg);
      notify.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="choose-theme">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="choose-theme" className="text-xl font-semibold text-zinc-900">
            Choose your theme
          </h2>
          <p className="mt-1 text-[15px] text-zinc-600">Pick one theme for your project. Once you confirm, it can’t be changed.</p>
        </div>
      </div>

      {themes.length === 0 ? (
        <p className="mt-6 rounded-md border border-zinc-200 bg-white px-5 py-8 text-center text-[15px] text-zinc-600">
          Themes will appear here in a moment. This page updates by itself.
        </p>
      ) : (
        <div role="radiogroup" aria-label="Themes" className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {themes.map((t, i) => {
            const on = picked === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={saving}
                onClick={() => {
                  setPicked(on ? null : t.id);
                  setError(null);
                }}
                className={cx(
                  "group flex min-h-[148px] flex-col rounded-md border bg-white p-5 text-left transition-colors duration-150 cursor-pointer",
                  on ? "border-blue-700 ring-1 ring-blue-700" : "border-zinc-200 hover:border-zinc-400",
                  focusRing,
                )}
              >
                <span className="flex items-center justify-between">
                  <span className={cx("text-xs font-medium uppercase tracking-wider", on ? "text-blue-700" : "text-zinc-500")}>Theme {i + 1}</span>
                  <span
                    className={cx(
                      "flex h-5 w-5 items-center justify-center rounded-full border",
                      on ? "border-blue-700 bg-blue-700" : "border-zinc-300 group-hover:border-zinc-400",
                    )}
                    aria-hidden
                  >
                    {on && <span className="h-2 w-2 rounded-full bg-white" />}
                  </span>
                </span>
                <span className="mt-2 text-lg font-semibold leading-snug text-zinc-900">{t.title}</span>
                {t.description && <span className="mt-1.5 text-sm leading-relaxed text-zinc-600">{t.description}</span>}
              </button>
            );
          })}
        </div>
      )}

      <div
        className={cx(
          "sticky bottom-4 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-md border px-5 py-4",
          theme ? "border-blue-700 bg-white shadow-[0_8px_24px_-12px_rgba(0,0,0,0.25)]" : "border-dashed border-zinc-300 bg-zinc-50",
        )}
        aria-live="polite"
      >
        {theme ? (
          <>
            <p className="text-[15px] text-zinc-800">
              You selected <strong className="font-semibold text-zinc-900">{theme.title}</strong>. This is final for your team.
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setPicked(null)} disabled={saving}>
                Choose another
              </Button>
              <Button variant="primary" size="lg" loading={saving} onClick={confirm}>
                Confirm theme
              </Button>
            </div>
          </>
        ) : (
          <p className="text-[15px] text-zinc-500">Select a theme above, then confirm it here.</p>
        )}
        {error && <p className="w-full text-sm text-red-700">{error}</p>}
      </div>
    </section>
  );
}
