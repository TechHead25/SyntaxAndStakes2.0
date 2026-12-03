import type { Iso } from "./types";

// Every time on screen is shown in IST, whatever timezone a lab PC is set to,
// and every countdown uses the server clock (offset from server_now), never
// the device clock alone.

export const TZ = "Asia/Kolkata";
export const IST_OFFSET = "+05:30";

/** Default drop schedule from the M4 brief: Fri 4 Dec 2026, 11:40 IST, every 10 min. */
export const DEFAULT_DROP_DATE = "2026-12-04";
export const DEFAULT_DROP_TIME = "11:40";
export const DEFAULT_DROP_INTERVAL = 10;

const timeFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: TZ,
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});
const shortFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: TZ,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const dayFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short" });
const partsFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const upper = (s: string) => s.replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());

/** "1:04:32 PM" */
export function fmtTime(iso: Iso | null | undefined): string {
  return iso ? upper(timeFmt.format(new Date(iso))) : "—";
}

/** "11:40 AM" */
export function fmtTimeShort(iso: Iso | null | undefined): string {
  return iso ? upper(shortFmt.format(new Date(iso))) : "—";
}

/** "4 Dec, 11:40 AM" */
export function fmtDayTime(iso: Iso | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${dayFmt.format(d)}, ${upper(shortFmt.format(d))}`;
}

/** 754 000 ms → "12:34"; 3 754 000 ms → "1:02:34". Negative → "0:00". */
export function fmtCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "42 min" / "1 h 5 min" / "under a minute" */
export function fmtDuration(ms: number): string {
  const min = Math.floor(ms / 60000);
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

/** Date + time typed in IST ("2026-12-04", "11:40" or "11:40:05") → ISO with +05:30. */
export function istToIso(date: string, time: string): Iso {
  const t = time.length === 5 ? `${time}:00` : time;
  return `${date}T${t}${IST_OFFSET}`;
}

/** An instant → IST input values { date: "2026-12-04", time: "11:40:05" }. */
export function isoToIstInputs(ms: number): { date: string; time: string } {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const hour = p.hour === "24" ? "00" : p.hour;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${hour}:${p.minute}:${p.second}` };
}

/** Milliseconds to add to Date.now() to get the server's time. */
export function offsetFrom(serverNow: Iso | null | undefined, receivedAt: number): number {
  return serverNow ? new Date(serverNow).getTime() - receivedAt : 0;
}

/**
 * The event clock, as the database computes it: frozen at paused_at while
 * the event is paused, otherwise the server's current time.
 */
export function eventNowMs(nowMs: number, offset: number, pausedAt: Iso | null | undefined): number {
  return pausedAt ? new Date(pausedAt).getTime() : nowMs + offset;
}
