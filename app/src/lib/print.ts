// Zillow's monthly print: the one place the app derives a release date.
// Zillow publishes its monthly data update on the 16th (zillow.com/research/calendar); prediction markets
// stop trading before it (on-chain expiry_ts, set by the keepers on the 14th). keepers/src/keepers.ts uses
// the same release day (ZILLOW_RELEASE_DAY, default 16).
export const ZILLOW_RELEASE_DAY = 16;

/** The 16th at 12:00 UTC: noon keeps the calendar date on the 16th in almost every time zone. */
const releaseOf = (year: number, month: number) => Date.UTC(year, month, ZILLOW_RELEASE_DAY, 12) / 1000;

/** Unix seconds of Zillow's first monthly release on or after `fromSecs`. */
export function zillowPrintTs(fromSecs: number): number {
  const d = new Date(fromSecs * 1000);
  const thisMonth = releaseOf(d.getUTCFullYear(), d.getUTCMonth());
  return thisMonth >= fromSecs ? thisMonth : releaseOf(d.getUTCFullYear(), d.getUTCMonth() + 1);
}

/** A date in the user's local time zone, e.g. "Dec 16, 2026". */
export const localDay = (ts: number) =>
  new Date(ts * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** A date and time in the user's local time zone, e.g. "Dec 14, 2026, 5:30 AM". */
export const localDayTime = (ts: number) =>
  new Date(ts * 1000).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
