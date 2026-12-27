import { expect, it } from "vitest";
import { bySubject, clock, dayStart, duration, scale, studied, type Session } from "@/lib/timer/calc";

const MIN = 60_000;
const session = (over: Partial<Session>): Session => ({
  id: "x", subjectId: null, itemId: null, title: "", start: 0, end: null, focus: null, rest: null, ...over,
});

it("counts a stopwatch up to now, or to its end", () => {
  expect(studied(session({}), 10 * MIN)).toBe(10 * MIN);
  expect(studied(session({ end: 5 * MIN }), 10 * MIN)).toBe(5 * MIN);
  expect(studied(session({ start: 5 * MIN }), 0)).toBe(0);
});

it("leaves pomodoro breaks out of old records", () => {
  const s = session({ focus: 25, rest: 5 });
  expect([20, 25, 29, 30, 40, 60].map((m) => studied(s, m * MIN) / MIN)).toEqual([20, 25, 25, 25, 35, 50]);
});

it("splits a session at midnight without losing time", () => {
  const midnight = dayStart("2026-12-25");
  const s = session({ start: midnight - 40 * MIN, end: midnight + 50 * MIN, focus: 25, rest: 5 });
  const before = studied(s, 0, dayStart("2026-12-24"), midnight);
  const after = studied(s, 0, midnight, dayStart("2026-12-26"));
  expect([before / MIN, after / MIN]).toEqual([35, 40]);
  expect(before + after).toBe(studied(s, 0));
});

it("formats", () => {
  expect([clock(0), clock(1_500_000), clock(3_723_999), clock(-5)]).toEqual(["00:00", "25:00", "1:02:03", "00:00"]);
  expect([duration(0), duration(59 * MIN), duration(120 * MIN), duration(125 * MIN)]).toEqual(["0분", "59분", "2시간", "2시간 5분"]);
  expect(scale(0).top).toBe(0.75);
  expect(scale(5 * 60 * MIN)).toEqual({ top: 6, lines: [2, 4, 6] });
});

it("adds up time per item, longest first", () => {
  const math = { id: "m", name: "수학", color: "blue" as const, archived: false };
  const list = [
    session({ id: "a", subjectId: "m", end: 20 * MIN }),
    session({ id: "b", start: 20 * MIN, end: 50 * MIN }),
    session({ id: "c", subjectId: "m", start: 60 * MIN }),
    session({ id: "d", subjectId: "gone", start: 500 * MIN, end: 510 * MIN }),
  ];
  expect(bySubject(list, [math], 75 * MIN, 0, 100 * MIN)).toEqual([
    { id: "m", ms: 35 * MIN, subject: math },
    { id: null, ms: 30 * MIN, subject: undefined },
  ]);
});
