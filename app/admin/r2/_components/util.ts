import type { Drop } from "@/app/_r2/types";

export type DropStatus = "released" | "scheduled" | "unscheduled";

export function dropStatus(d: Drop, eventNow: number): DropStatus {
  if (!d.release_at) return "unscheduled";
  return new Date(d.release_at).getTime() <= eventNow ? "released" : "scheduled";
}

export function releasedCount(drops: Drop[], eventNow: number): number {
  return drops.filter((d) => dropStatus(d, eventNow) === "released").length;
}

/** The next drop due to release, if any. */
export function nextDrop(drops: Drop[], eventNow: number): Drop | null {
  return (
    drops
      .filter((d) => dropStatus(d, eventNow) === "scheduled")
      .sort((a, b) => new Date(a.release_at!).getTime() - new Date(b.release_at!).getTime())[0] ?? null
  );
}

export const isHttpUrl = (v: string) => /^https?:\/\/[^\s]+$/i.test(v.trim());
