"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button, type ButtonVariant } from "./Button";
import { cx } from "./cx";
import { inputClass, controlHeight } from "./Field";

/**
 * Modal confirmation built on the native <dialog> element (focus is trapped,
 * Escape closes it, the page behind is inert). Used for actions that change
 * what teams see or that can't be undone with one click.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  confirmVariant = "primary",
  requireText,
  busy = false,
  error,
  onConfirm,
  onClose,
  confirmDisabled = false,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  confirmVariant?: ButtonVariant;
  /** When set, the confirm button stays disabled until this exact text is typed. */
  requireText?: string;
  busy?: boolean;
  /** Shown inside the dialog, e.g. when the server refused the action. */
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
  /** Keeps confirm disabled, e.g. until inputs inside the dialog are valid. */
  confirmDisabled?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const titleId = useId();
  const inputId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const matches = (!requireText || typed === requireText) && !confirmDisabled;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => {
        setTyped("");
        onClose();
      }}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      className="m-auto w-[min(520px,calc(100vw-2rem))] rounded-lg border border-zinc-200 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-zinc-950/40"
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (matches && !busy) onConfirm();
        }}
      >
        <div className="px-6 pb-5 pt-6">
          <h2 id={titleId} className="text-[17px] font-semibold leading-snug">
            {title}
          </h2>
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-zinc-700">{children}</div>
          {requireText && (
            <div className="mt-5">
              <label htmlFor={inputId} className="block text-[13px] font-medium text-zinc-800">
                Type <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[12px] tracking-wide text-zinc-900">{requireText}</span> to confirm
              </label>
              <input
                id={inputId}
                className={cx(inputClass, controlHeight, "mt-1.5 font-mono")}
                value={typed}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                onChange={(e) => setTyped(e.target.value)}
              />
            </div>
          )}
          {error && (
            <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 rounded-b-lg border-t border-zinc-200 bg-zinc-50 px-6 py-3.5">
          <Button variant="secondary" disabled={busy} onClick={() => ref.current?.close()} autoFocus={!requireText}>
            Cancel
          </Button>
          <Button type="submit" variant={confirmVariant} loading={busy} disabled={!matches}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
