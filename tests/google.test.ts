import { describe, expect, it } from "vitest";
import { changes, eventIdFor, fromEvent, itemIdFrom, toEvent, type GoogleEvent } from "@/lib/google/events";
import { newItem } from "@/lib/types";

const timed = (start: string, end: string, more: Partial<GoogleEvent> = {}): GoogleEvent => ({
  id: "abc", summary: "회의", start: { dateTime: start }, end: { dateTime: end }, ...more,
});

describe("Google events", () => {
  it("round-trips planner items", () => {
    for (const item of [
      newItem({ date: "2026-12-31", title: "과제", done: true, note: "a\nb" }),
      newItem({ date: "2026-12-31", title: "수업", start: 540, end: 615, color: "rose" }),
      newItem({ date: "2026-12-31", title: "밤", start: 1380, end: 1440 }),
      newItem({ date: "2026-12-30", endDate: "2027-01-02", title: "여행" }),
    ]) {
      const event = toEvent(item, "x");
      // Google returns absolute times with an offset.
      for (const w of [event.start!, event.end!]) if (w.dateTime) w.dateTime += "+09:00";
      expect(fromEvent(event)).toMatchObject({
        title: item.title, date: item.date, endDate: item.endDate, start: item.start,
        end: item.end, done: item.done, color: item.color, note: item.note,
      });
      expect(changes(item, event)).toBeNull();
    }
  });
  it("converts other time zones to Korean time", () => {
    expect(fromEvent(timed("2026-12-24T15:30:00Z", "2026-12-24T16:30:00Z"))).toMatchObject({ date: "2026-12-25", start: 30, end: 90 });
  });
  it("clips events past midnight and spreads longer ones", () => {
    expect(fromEvent(timed("2026-12-24T23:00:00+09:00", "2026-12-25T01:00:00+09:00"))).toMatchObject({ date: "2026-12-24", start: 1380, end: 1440 });
    expect(fromEvent(timed("2026-12-24T10:00:00+09:00", "2026-12-26T12:00:00+09:00"))).toMatchObject({ date: "2026-12-24", endDate: "2026-12-26", start: null });
  });
  it("leaves alone what the planner did not change", () => {
    const event = timed("2026-12-24T23:00:00+09:00", "2026-12-25T01:00:00+09:00", { description: "<b>굵게</b><br>둘째", colorId: "11" });
    const item = { ...newItem({ date: "" }), ...fromEvent(event)! };
    expect(item.note).toBe("굵게\n둘째");
    expect(changes({ ...item, title: "새 제목" }, event)).toEqual({ summary: "새 제목" });
    expect(changes({ ...item, done: true }, event)).toEqual({ summary: "✓ 회의" });
  });
  it("clears the other time format when switching to a to-do", () => {
    const event = timed("2026-12-24T09:00:00+09:00", "2026-12-24T10:00:00+09:00");
    const item = { ...newItem({ date: "" }), ...fromEvent(event)!, start: null, end: null };
    expect(changes(item, event)).toEqual({
      start: { date: "2026-12-24", dateTime: null, timeZone: null },
      end: { date: "2026-12-25", dateTime: null, timeZone: null },
    });
  });
  it("skips cancelled and declined events", () => {
    const at = ["2026-12-24T09:00:00Z", "2026-12-24T10:00:00Z"] as const;
    expect(fromEvent({ id: "x", status: "cancelled" })).toBeNull();
    expect(fromEvent(timed(...at, { attendees: [{ self: true, responseStatus: "declined" }] }))).toBeNull();
  });
  it("derives event ids from item ids", () => {
    const id = crypto.randomUUID();
    expect(itemIdFrom(eventIdFor(id))).toBe(id);
    expect(itemIdFrom("abc_20261224T000000Z")).toBeNull();
  });
});
