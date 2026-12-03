"use client";

import { useEffect, useState } from "react";
import { Button, type ButtonProps, type ButtonVariant } from "./Button";

/**
 * Two-step button: the first click arms it and changes the label, the second
 * click (within 4 s) runs the action. Used instead of window.confirm().
 */
export function ConfirmButton({
  onConfirm,
  confirmLabel,
  confirmVariant = "danger",
  children,
  loading,
  ...rest
}: Omit<ButtonProps, "onClick"> & {
  onConfirm: () => void | Promise<unknown>;
  confirmLabel: string;
  confirmVariant?: ButtonVariant;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  return (
    <Button
      {...rest}
      loading={loading}
      variant={armed ? confirmVariant : rest.variant}
      aria-live="polite"
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        void onConfirm();
      }}
      onBlur={() => setArmed(false)}
    >
      {armed ? confirmLabel : children}
    </Button>
  );
}
