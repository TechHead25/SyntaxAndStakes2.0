"use client";

import { useState, type ReactNode } from "react";
import { notify } from "@/app/_r2/m2";
import { Button, type ButtonVariant } from "@/app/_r2/ui/Button";
import { ConfirmDialog } from "@/app/_r2/ui/Dialog";

/**
 * A control that always confirms first. The dialog says exactly what will
 * change (and, for time actions, the time impact); the database call runs
 * only on confirm, and a refusal is shown inside the dialog.
 */
export function ActionButton({
  label,
  variant = "secondary",
  disabled,
  disabledReason,
  title,
  body,
  confirmLabel,
  confirmVariant = "primary",
  requireText,
  onRun,
  success,
  size = "md",
  ariaLabel,
  onOpen,
  canConfirm = true,
}: {
  label: ReactNode;
  variant?: ButtonVariant;
  disabled?: boolean;
  /** Shown under the button when it is disabled. */
  disabledReason?: string;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  confirmVariant?: ButtonVariant;
  requireText?: string;
  onRun: () => Promise<string | void>;
  /** Toast after success (or the string onRun returns). */
  success?: string;
  size?: "sm" | "md";
  ariaLabel?: string;
  onOpen?: () => void;
  /** Extra condition from inputs inside the dialog. */
  canConfirm?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (busy || !canConfirm) return;
    setBusy(true);
    setError(null);
    try {
      const msg = await onRun();
      setOpen(false);
      const text = msg || success;
      if (text) notify.success(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="inline-flex flex-col items-start gap-1">
        <Button
          variant={variant}
          size={size}
          disabled={disabled}
          aria-label={ariaLabel}
          onClick={() => {
            setError(null);
            onOpen?.();
            setOpen(true);
          }}
        >
          {label}
        </Button>
        {disabled && disabledReason && <span className="max-w-[260px] text-[12px] leading-snug text-zinc-500">{disabledReason}</span>}
      </div>
      <ConfirmDialog
        open={open}
        title={title}
        confirmLabel={confirmLabel}
        confirmVariant={confirmVariant}
        requireText={requireText}
        busy={busy}
        error={error}
        onConfirm={() => void run()}
        onClose={() => setOpen(false)}
        confirmDisabled={!canConfirm}
      >
        {body}
      </ConfirmDialog>
    </>
  );
}

/** "2:30:00 PM → 2:40:00 PM", for time-impact lines in dialogs. */
export function TimeChange({ from, to }: { from: string; to: string }) {
  return (
    <p className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 font-medium tabular-nums text-zinc-900">
      {from} <span className="text-zinc-400">→</span> {to}
    </p>
  );
}
