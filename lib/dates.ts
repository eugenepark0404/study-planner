// Days are plain "YYYY-MM-DD" strings. Arithmetic goes through UTC so it never
// shifts with the device's time zone or daylight saving.
const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const toUtc = (day: string) => Date.parse(`${day}T00:00:00Z`);
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function isDay(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = toUtc(value);
  return !Number.isNaN(ms) && fromUtc(ms) === value;
}

export const addDays = (day: string, n: number) => fromUtc(toUtc(day) + n * DAY);
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / DAY);
export const weekday = (day: string) => new Date(toUtc(day)).getUTCDay();

/** Moves by whole months, clamping to the last day (Jan 31 + 1 = Feb 28). */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return fromUtc(Date.UTC(y, m - 1 + n, Math.min(d, last)));
}

/** Full weeks (Sunday first) covering the month that contains `day`. */
export function monthGrid(day: string): string[] {
  const first = `${day.slice(0, 7)}-01`;
  const last = addDays(addMonths(first, 1), -1);
  const start = addDays(first, -weekday(first));
  const length = Math.ceil((weekday(first) + Number(last.slice(8))) / 7) * 7;
  return Array.from({ length }, (_, i) => addDays(start, i));
}

export const dayTitle = (day: string) =>
  `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일 ${WEEKDAYS[weekday(day)]}요일`;
export const monthTitle = (day: string) => `${day.slice(0, 4)}년 ${Number(day.slice(5, 7))}월`;

export const formatTime = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export function parseTime(value: string): number | null {
  const m = /^(\d{2}):(\d{2})/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
