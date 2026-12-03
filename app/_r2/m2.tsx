"use client";

// Every touch point with M2's shared code is in this file, so Round 2
// adapts to M2's interfaces in one place. Interfaces used, as implemented
// on M2's `m2-shell` branch:
//   usePoll(rpcName, args, ms = 3000) → { data, error: string | null, refresh }   lib/usePoll.ts
//   <Timer endsAt pausedAt label serverNow size />                                 components/Timer.tsx
//   useToast() → { error, success, info } inside <ToastProvider> (root layout)     components/Toast.tsx
//   <Header role displayName />  (shared header with sign-out; admin nav links)   components/Header.tsx
//
// Access control: M2's app/team, app/judge and app/admin layouts wrap these
// pages in <RoleGate> (a server component), and the database enforces every
// rule again through RLS and the R2 functions. Nothing here is a security check.

import { useEffect, useState, type ReactNode } from "react";
import { usePoll } from "@/lib/usePoll";
import { Timer } from "@/components/Timer";
import { useToast } from "@/components/Toast";
import { Header } from "@/components/Header";
import { confirmSessionLost, SESSION_EXPIRED, sessionLost, watchSession } from "./api";
import type { Role, TeamState } from "./types";

type ToastApi = ReturnType<typeof useToast>;
let toastApi: ToastApi | null = null;

/** Hands M2's toast functions to `notify`, so event handlers anywhere in Round 2 can use them. */
function ToastBridge() {
  const t = useToast();
  useEffect(() => {
    toastApi = t;
    return () => {
      if (toastApi === t) toastApi = null;
    };
  }, [t]);
  return null;
}

/** Page frame for a Round 2 page: M2's shared header (sign-out, admin nav), then the page. */
export function R2Gate({ roles, children }: { roles: Role[]; children: ReactNode }) {
  useEffect(() => watchSession(), []);
  return (
    <div className="flex min-h-screen flex-col">
      <ToastBridge />
      <Header role={roles[0]} />
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}

/** Round 2 wiring (toasts, session watch) without the header, for pages that already render one. */
export function R2Frame({ children }: { children: ReactNode }) {
  useEffect(() => watchSession(), []);
  return (
    <div className="flex flex-1 flex-col">
      <ToastBridge />
      {children}
    </div>
  );
}

export function SharedTimer(props: {
  endsAt: string | null;
  pausedAt: string | null;
  label: string | null;
  serverNow: string;
}) {
  return (
    <Timer endsAt={props.endsAt} pausedAt={props.pausedAt} label={props.label} serverNow={props.serverNow} size="default" />
  );
}

export const notify = {
  error: (msg: string) => toastApi?.error(msg),
  success: (msg: string) => toastApi?.success(msg),
};

interface TeamPoll {
  data: TeamState | null;
  error: string | null;
  refresh: () => void | Promise<void>;
}

const NO_ARGS = {};

/** team_state() every 3 s, through M2's usePoll. */
export function useTeamState(): TeamPoll {
  const p = usePoll<TeamState>("team_state", NO_ARGS, 3000);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (p.error && !expired) void confirmSessionLost().then((lost) => lost && setExpired(true));
  }, [p.error, expired]);
  const error = p.error && (expired || sessionLost()) ? SESSION_EXPIRED : p.error;
  return { data: p.data ?? null, error, refresh: p.refresh };
}
