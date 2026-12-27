import { describe, expect, it } from "vitest";
import { change, hidden, mergeScores, readChange, readScores, shown, upgrade, type CourseScores, type Score } from "@/lib/scores";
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

describe("scores", () => {
  const item = { title: "과제 1", score: 9, average: 7.5, deviation: null, median: 8 };
  it("keeps only what is asked for and refuses anything else", () => {
    expect(readScores([{ id: "_1_1", name: "수학", items: [{ ...item, rank: 3, possible: 10 }, { title: "x", average: "7" }, null, { title: "성적부만", score: 5 }] }])).toEqual([
      { id: "_1_1", name: "수학", items: [item, { title: "성적부만", score: 5, average: null, deviation: null, median: null }] },
    ]);
    for (const bad of [null, {}, [], [null], [{ id: "", items: [item] }], [{ id: "a", items: [] }]]) expect(readScores(bad)).toBeNull();
  });
  it("replaces read courses and keeps past ones", () => {
    const course = (id: string, name: string) => ({ id, name, items: [item] });
    expect(mergeScores([course("a", "old"), course("b", "past")], [course("a", "new")]).map((c) => c.name)).toEqual(["new", "past"]);
  });

  const s = (title: string, score: number | null, average: number | null = null): Score => ({ title, score, average, deviation: null, median: null });
  let n = 0;
  const put = (list: CourseScores[], key: string | null, item: Score | null) => change(list, readChange({ course: "a", key, item })!, () => String(++n))!;
  const view = (list: CourseScores[]) => shown(list[0]).map((i) => [i.title, i.score, i.average]);
  const keyOf = (list: CourseScores[], title: string) => shown(list[0]).find((i) => i.title === title)!.key;

  it("lets the owner add, change and delete, also after a new reading", () => {
    const school = { id: "a", name: "수학", items: [s("중간고사", null, 50), s("HW", 9), s("HW", 7)] };
    let list = put([school], null, s("퀴즈", 5));
    list = put(list, keyOf(list, "퀴즈"), s("퀴즈 1", 6));
    list = put(list, keyOf(list, "중간고사"), s("중간", 40, 50));
    // The newer one of two with the same name.
    list = put(list, keyOf(list, "HW"), null);
    expect(view(list)).toEqual([["퀴즈 1", 6, null], ["중간", 40, 50], ["HW", 7, null]]);
    list = mergeScores(list, [{ ...school, items: [s("HW", 3), ...school.items.with(0, s("중간고사", null, 52))] }]);
    expect(view(list)).toEqual([["퀴즈 1", 6, null], ["HW", 3, null], ["중간", 40, 52], ["HW", 7, null]]);
    // The school's own score, once there, counts.
    list = mergeScores(list, [{ ...school, items: school.items.with(0, s("중간고사", 45, 52)) }]);
    expect(view(list)[1]).toEqual(["중간", 45, 52]);
    expect(hidden(list[0])).toBe(1);
    list = put(list, null, null);
    expect([hidden(list[0]), view(list).length]).toEqual([0, 4]);
    // Changed back: nothing left to remember.
    list = put(put(list, keyOf(list, "중간"), s("중간고사", 45, 52)), keyOf(list, "퀴즈 1"), null);
    expect(Object.keys(list[0])).toEqual(["id", "name", "items"]);
  });

  it("refuses changes that make no sense", () => {
    const item = s("x", 1);
    for (const bad of [null, {}, { course: "a", key: null }, { course: "a", item }, { course: "", key: null, item }, { course: "a", key: null, item: s("", 1) }, { course: "a", key: null, item: s("x", null) }, { course: "a", key: null, item: { ...item, median: "5" } }])
      expect(readChange(bad)).toBeNull();
    const list = [{ id: "a", name: "수학", items: [item] }];
    for (const c of [{ course: "b", key: null, item }, { course: "a", key: "+9", item }, { course: "a", key: "0:y", item: null }]) expect(change(list, c, () => "1")).toBeNull();
  });

  it("keeps scores typed in the old way", () => {
    const [course] = upgrade([{ id: "a", name: "수학", items: [], mine: { 중간고사: 56, 기말고사: 80 } }]);
    expect(shown(course).map((i) => [i.title, i.score])).toEqual([["중간고사", 56], ["기말고사", 80]]);
    expect(course).not.toHaveProperty("mine");
  });
});
