/** Dates are plain YYYY-MM-DD strings, so time zones and clock changes can't move a day. */

export function today(): string {
  if (process.env.BIG_ASS_YEAR_TODAY) return process.env.BIG_ASS_YEAR_TODAY; // for tests
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export const isRealDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s)) && new Date(utc(s)).toISOString().startsWith(s);
export const addDays = (iso: string, n: number) => new Date(utc(iso) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 86_400_000);
export const yearOf = (iso: string) => Number(iso.slice(0, 4));
export const monthEnd = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** "Day 45 of 365", with how many are left. */
export function yearProgress(year: number, on: string): { day: string; left: string } {
  const total = daysBetween(`${year}-01-01`, `${year}-12-31`) + 1;
  const n = daysBetween(`${year}-01-01`, on) + 1;
  const days = (d: number) => `${d} ${d === 1 ? "day" : "days"}`;
  if (n < 1) return { day: `Starts in ${days(1 - n)}`, left: `${total} days to fill` };
  if (n > total) return { day: `${year} is over`, left: "What a year" };
  return { day: `Day ${n} of ${total}`, left: n === total ? "Last day!" : `${days(total - n)} left` };
}

/** Monday of the same week. */
export const weekStart = (iso: string) => addDays(iso, -((new Date(utc(iso)).getUTCDay() + 6) % 7));

export const pretty = (iso: string) =>
  new Date(utc(iso)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
