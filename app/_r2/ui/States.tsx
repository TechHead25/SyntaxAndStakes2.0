import type { ReactNode } from "react";
import { cx } from "./cx";
import { Button, Spinner } from "./Button";
import { SESSION_EXPIRED } from "../api";

export function Loading({ label = "Loading…", className }: { label?: string; className?: string }) {
  return (
    <div className={cx("flex items-center gap-2 py-10 text-sm text-zinc-500", className)} role="status">
      <Spinner /> {label}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  if (message === SESSION_EXPIRED) return <SessionExpired className="rounded-md border px-4 py-3" />;
  return (
    <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
      <p className="font-medium">Couldn’t load this page</p>
      <p className="mt-0.5">{message}</p>
      {onRetry && (
        <Button size="sm" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="text-sm font-medium text-zinc-900">{title}</p>
      {children && <div className="mt-1 text-sm text-zinc-500">{children}</div>}
    </div>
  );
}

/** Thin banner shown while the latest poll failed but older data is on screen. */
function SessionExpired({ className }: { className?: string }) {
  return (
    <div className={cx("border-red-200 bg-red-50 text-sm text-red-800", className)} role="alert">
      Your session has expired. Nothing more can be saved until you log in again.{" "}
      <a href="/login" className="font-medium underline">
        Log in again
      </a>
    </div>
  );
}

export function StaleNotice({ error }: { error: string | null }) {
  if (!error) return null;
  if (error === SESSION_EXPIRED) return <SessionExpired className="border-b px-4 py-2 text-center" />;
  return (
    <div className="border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-center text-[13px] text-amber-900" role="status">
      Connection problem: showing the last update. Retrying automatically.
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cx("rounded-md border border-zinc-200 bg-white", className)}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-zinc-900">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-zinc-500">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}
