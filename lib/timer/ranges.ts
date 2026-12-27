import { addDays, addMonths, dayTitle, monthTitle, weekday } from "../dates";

export type Range = "day" | "week" | "month";
export const isRange = (value: string | null): value is Range => value === "day" || value === "week" || value === "month";

/** The days a range covers; weeks start on Sunday. */
export function rangeDays(range: Range, date: string): string[] {
  const first = range === "day" ? date : range === "week" ? addDays(date, -weekday(date)) : `${date.slice(0, 7)}-01`;
  const end = range === "day" ? addDays(first, 1) : range === "week" ? addDays(first, 7) : addMonths(first, 1);
  const days: string[] = [];
  for (let day = first; day < end; day = addDays(day, 1)) days.push(day);
  return days;
}
export const stepRange = (range: Range, date: string, n: number) =>
  range === "month" ? addMonths(date, n) : addDays(date, n * (range === "week" ? 7 : 1));

export function rangeTitle(range: Range, date: string): string {
  if (range === "day") return dayTitle(date);
  if (range === "month") return monthTitle(date);
  const days = rangeDays("week", date);
  const [from, to] = [days[0], days[6]].map((d) => ({ month: Number(d.slice(5, 7)), day: Number(d.slice(8)) }));
  return `${from.month}월 ${from.day}일–${to.month === from.month ? "" : `${to.month}월 `}${to.day}일`;
}
