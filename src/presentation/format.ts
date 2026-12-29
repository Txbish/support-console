const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
/** UTC, so a day here always matches the same day in the agent's trace. */
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const time = new Intl.DateTimeFormat("en-GB", { timeStyle: "short" });

export const money = (pence: number) => pounds.format(pence / 100);
export const formatDate = (iso: string) => date.format(new Date(iso));
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatTime = (at: number) => time.format(new Date(at));

const count = (amount: number, unit: string) => `${amount} ${unit}${amount === 1 ? "" : "s"}`;

/** How long since `iso`, in the largest whole unit. */
export function elapsed(iso: string, now: number): string {
  const ms = Math.max(0, now - Date.parse(iso));
  if (ms >= DAY_MS) return count(Math.floor(ms / DAY_MS), "day");
  if (ms >= HOUR_MS) return count(Math.floor(ms / HOUR_MS), "hour");
  if (ms >= MINUTE_MS) return `${Math.floor(ms / MINUTE_MS)} min`;
  return "under 1 min";
}
