import { addDays, formatTime } from "../dates";
import type { Color, Item } from "../types";

const TIME_ZONE = "Asia/Seoul";
const DONE = /^✓\s*/;

type When = { date?: string | null; dateTime?: string | null; timeZone?: string | null };
export type GoogleEvent = {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  colorId?: string;
  start?: When;
  end?: When;
  transparency?: string;
  attendees?: { self?: boolean; responseStatus?: string }[];
};
/** The part of an item that Google also stores. */
export type Synced = Pick<Item, "title" | "date" | "endDate" | "start" | "end" | "done" | "color" | "note">;

const COLOR_IDS: Record<Color, string> = {
  red: "11", orange: "6", amber: "5", lime: "2", green: "10", teal: "7", blue: "9", violet: "3", rose: "4", slate: "8",
};
const COLORS_BY_ID: Record<string, Color> = {
  "1": "violet", "2": "lime", "3": "violet", "4": "rose", "5": "amber", "6": "orange",
  "7": "teal", "8": "slate", "9": "blue", "10": "green", "11": "red",
};

/** Events created here reuse the item's id, so a retried insert cannot duplicate one. */
export const eventIdFor = (itemId: string) => itemId.replaceAll("-", "");
export const itemIdFrom = (eventId: string) =>
  /^[0-9a-f]{32}$/.test(eventId) ? eventId.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") : null;

/** Study records get their own ids, so reading the calendar never turns them into items. */
const recordIdFor = (sessionId: string) => `s${eventIdFor(sessionId)}`;
export const isRecordId = (eventId: string) => /^s[0-9a-f]{32}$/.test(eventId);
export type StudyRecord = { id: string; title: string; subject: string | null; color: Color; start: string; end: string };
export const recordEvent = (r: StudyRecord): GoogleEvent => ({
  id: recordIdFor(r.id),
  status: "confirmed",
  summary: `공부 · ${r.subject ?? (r.title || "항목 없음")}`,
  description: r.subject ? r.title : "",
  colorId: COLOR_IDS[r.color],
  transparency: "transparent",
  start: { dateTime: r.start, timeZone: TIME_ZONE },
  end: { dateTime: r.end, timeZone: TIME_ZONE },
});

const clock = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
function local(dateTime: string) {
  const p = Object.fromEntries(clock.formatToParts(new Date(dateTime)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

function plainText(html: string): string {
  if (!/<[a-z/][^>]*>|&[a-z#0-9]+;/i.test(html)) return html;
  const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
  return html
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => entities[name]);
}

/** null when the event is gone or not something to show. */
export function fromEvent(e: GoogleEvent): Synced | null {
  if (e.status === "cancelled" || !e.start || !e.end) return null;
  if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) return null;
  const summary = e.summary?.trim() ?? "";
  const base = {
    title: summary.replace(DONE, "").slice(0, 200).trim() || "(제목 없음)",
    done: DONE.test(summary),
    color: COLORS_BY_ID[e.colorId ?? ""] ?? "blue",
    note: plainText(e.description ?? "").slice(0, 5000).trim(),
  };
  const days = (first: string, last: string) => ({
    ...base, date: first, endDate: last > first ? last : null, start: null, end: null,
  });
  if (e.start.date && e.end.date) return days(e.start.date, addDays(e.end.date, -1));
  if (!e.start.dateTime || !e.end.dateTime) return null;

  const from = local(e.start.dateTime);
  const to = local(e.end.dateTime);
  // Longer than a day: shown like an all-day item on each day it touches.
  if (Date.parse(e.end.dateTime) - Date.parse(e.start.dateTime) > 86_400_000)
    return days(from.day, to.min === 0 ? addDays(to.day, -1) : to.day);
  // Past midnight: shown until the end of its first day.
  const end = to.day === from.day ? Math.max(to.min, from.min + 1) : 1440;
  return { ...base, date: from.day, endDate: null, start: from.min, end };
}

function times(i: Synced): Pick<GoogleEvent, "start" | "end"> {
  if (i.start === null || i.end === null)
    return {
      start: { date: i.date, dateTime: null, timeZone: null },
      end: { date: addDays(i.endDate ?? i.date, 1), dateTime: null, timeZone: null },
    };
  const at = (min: number): When => ({
    date: null,
    dateTime: min === 1440 ? `${addDays(i.date, 1)}T00:00:00` : `${i.date}T${formatTime(min)}:00`,
    timeZone: TIME_ZONE,
  });
  return { start: at(i.start), end: at(i.end) };
}

const summaryOf = (title: string, done: boolean) => (done ? `✓ ${title}` : title);

export const toEvent = (i: Synced, id: string): GoogleEvent => ({
  id,
  summary: summaryOf(i.title, i.done),
  description: i.note,
  colorId: COLOR_IDS[i.color],
  ...times(i),
});

/**
 * Only what the planner changed, so details it cannot show (formatted notes,
 * events past midnight, custom colors) survive an edit to something else.
 */
export function changes(i: Synced, e: GoogleEvent): Partial<GoogleEvent> | null {
  const now = fromEvent(e);
  if (!now) return { ...toEvent(i, e.id), status: "confirmed" };
  const patch: Partial<GoogleEvent> = {};
  if (i.title !== now.title || i.done !== now.done)
    patch.summary = summaryOf(i.title === now.title ? (e.summary ?? "").trim().replace(DONE, "") : i.title, i.done);
  if (i.note !== now.note) patch.description = i.note;
  if (i.color !== now.color) patch.colorId = COLOR_IDS[i.color];
  if (i.date !== now.date || i.endDate !== now.endDate || i.start !== now.start || i.end !== now.end)
    Object.assign(patch, times(i));
  return Object.keys(patch).length ? patch : null;
}

export const same = (a: Synced, b: Synced) =>
  (["title", "date", "endDate", "start", "end", "done", "color", "note"] as const).every((k) => a[k] === b[k]);
