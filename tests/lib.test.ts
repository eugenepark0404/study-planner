import { describe, expect, it } from "vitest";
import { addDays, addMonths, dayTitle, formatTime, isDay, localDay, monthGrid, parseTime } from "@/lib/dates";
import { layoutDay } from "@/lib/layout";
import { compareItems, newItem } from "@/lib/types";

describe("dates", () => {
  it("crosses month, year and leap boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-01-15", -1)).toBe("2026-12-15");
  });
  it("builds whole Sunday-first weeks", () => {
    const dec = monthGrid("2026-12-24");
    expect([dec[0], dec.at(-1), dec.length]).toEqual(["2026-11-29", "2027-01-02", 35]);
    expect(monthGrid("2026-02-10")).toHaveLength(28);
    expect(monthGrid("2026-08-01")).toHaveLength(42);
  });
  it("uses the local day just after midnight", () => {
    expect(localDay(new Date(2026, 11, 24, 0, 5))).toBe("2026-12-24");
  });
  it("validates and formats", () => {
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("2026-13-01")).toBe(false);
    expect(isDay(null)).toBe(false);
    expect(isDay("2026-12-24")).toBe(true);
    expect(dayTitle("2026-12-24")).toBe("12월 24일 목요일");
    expect(formatTime(545)).toBe("09:05");
    expect(parseTime("09:05")).toBe(545);
    expect(parseTime("")).toBeNull();
  });
});

const at = (start: number, end: number) => newItem({ date: "2026-12-24", start, end });
const columns = (...items: ReturnType<typeof at>[]) => layoutDay(items).map((b) => [b.column, b.columns]);

describe("layoutDay", () => {
  it("splits overlapping items and reuses free columns", () => {
    expect(columns(at(540, 660), at(570, 600), at(610, 650))).toEqual([[0, 2], [1, 2], [1, 2]]);
  });
  it("keeps back-to-back items full width", () => {
    expect(columns(at(540, 600), at(600, 660))).toEqual([[0, 1], [0, 1]]);
  });
  it("keeps very short items readable and inside the day", () => {
    const [b] = layoutDay([at(1435, 1439)]);
    expect([b.top, b.bottom]).toEqual([1412, 1440]);
  });
});

it("orders to-dos first, finished to-dos last among them", () => {
  const done = newItem({ date: "2026-12-24", done: true, createdAt: "1" });
  const open = newItem({ date: "2026-12-24", createdAt: "2" });
  expect([at(60, 120), done, open].sort(compareItems).slice(0, 2)).toEqual([open, done]);
});
