import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { GET } from "@/app/api/voca/route";
import { makeClaudeKey, makeToeflLink } from "@/lib/google/server";
import { answer, batch, isDue, isKnown, merge, needsClue, readChanges, setClue, unsent, type Progress } from "@/lib/voca";

it("spaces out what is known and brings back what is not", () => {
  let p: Progress = answer({}, "1.1", true, "2026-12-28", 100);
  expect(p["1.1"]).toEqual({ b: 1, due: "2026-12-29", t: "2026-12-28", m: 0, at: 100 });
  expect(answer(p, "1.1", true, "2026-12-28", 200)).toBe(p);
  p = answer(p, "1.1", true, "2026-12-29", 300);
  expect(p["1.1"].due).toBe("2027-01-01");
  expect(isDue(p, "1.1", "2026-12-31")).toBe(false);
  expect(isDue(p, "1.1", "2027-01-02")).toBe(true);
  // Early practice changes nothing.
  expect(answer(p, "1.1", true, "2026-12-31", 350)).toBe(p);
  p = answer(p, "1.1", false, "2027-01-02", 400);
  expect(isKnown(p, "1.1")).toBe(false);
  expect(isDue(p, "1.1", "2027-01-02")).toBe(true);
  expect(isDue(p, "1.2", "2027-01-02")).toBe(false);
});

it("gives the book to nobody who is not signed in or linked", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost";
  process.env.SUPABASE_SECRET_KEY ??= "x";
  process.env.APP_SECRET ??= randomBytes(32).toString("base64");
  const get = (authorization = "") => GET(new Request("http://x/api/voca", { headers: { authorization } }));
  expect((await get()).status).toBe(401);
  const id = "00000000-0000-0000-0000-00000000000a";
  expect((await get(`Toefl ${id}.x`)).status).toBe(401);
  expect((await get(`Toefl ${makeClaudeKey(id)}`)).status).toBe(401);
  // 404 where the book has not been added.
  expect([200, 404]).toContain((await get(`Toefl ${makeToeflLink(id)}`)).status);
});

it("sends each answer once and keeps the latest from any device", () => {
  let p: Progress = { "1.1": { b: 1, due: "2026-12-29", t: "2026-12-28" }, "1.2": { b: 1, due: "2026-12-29", t: "2026-12-28", at: 500, m: 0 } };
  const sent = unsent(p);
  expect(sent["1.1"]).toEqual({ b: 1, due: "2026-12-29", t: "2026-12-28", m: 0, at: Date.parse("2026-12-28") });
  // 1.2 was answered again while the first answer was on its way.
  p = merge({ ...p, "1.2": { ...p["1.2"], b: 0, at: 600 } }, sent, null);
  expect(Object.keys(unsent(p))).toEqual(["1.2"]);
  const other = { b: 2, due: "2026-12-31", t: "2026-12-28", m: 1 };
  p = merge(p, {}, { "1.2": { ...other, at: 550 }, "1.3": { ...other, at: 1 } });
  expect(p["1.2"].b).toBe(0);
  expect(p["1.3"]).toEqual({ ...other, at: 1, s: 1 });
  p = merge(p, {}, { "1.2": { ...other, at: 700 } });
  expect(p["1.2"].b).toBe(2);
  expect(unsent(p)).toEqual({});
});

it("keeps the memory aid through answers and devices that lack it", () => {
  let p: Progress = {};
  for (let i = 0; i < 3; i++) p = answer(p, "1.1", false, "2026-12-28", i);
  expect(needsClue(p["1.1"])).toBe(true);
  p = answer(setClue(p, "1.1", "연상", 10), "1.1", true, "2026-12-28", 20);
  expect(unsent(p)["1.1"]).toMatchObject({ b: 1, m: 3, c: "연상" });
  p = merge(p, {}, { "1.1": { b: 0, due: "2026-12-28", t: "2026-12-28", m: 4, at: 30 } });
  expect(p["1.1"]).toMatchObject({ b: 0, c: "연상" });
  expect(readChanges(unsent({ "1.1": { ...p["1.1"], s: undefined } }), 1000)!["1.1"].c).toBe("연상");
  expect(readChanges({ "1.1": { ...p["1.1"], c: "x".repeat(201) } }, 1000)).toBeNull();
});

it("takes fewer new words while most are missed", () => {
  const marks = (missed: number): Progress =>
    Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`1.${i}`, { b: 1, due: "2026-12-29", t: "2026-12-28", m: i < missed ? 1 : 0, at: i }]));
  expect([batch({}), batch(marks(10)), batch(marks(11))]).toEqual([20, 20, 10]);
});

it("accepts only progress", () => {
  const ok = { b: 1, due: "2026-12-29", t: "2026-12-28", m: 0, at: 5000 };
  expect(readChanges({ "1.1": ok }, 1000)).toEqual({ "1.1": { ...ok, at: 1000 } });
  expect(readChanges({}, 1000)).toEqual({});
  for (const bad of [null, [], { x: ok }, { "1.1": null }, { "1.1": { ...ok, b: 9 } }, { "1.1": { ...ok, due: "x" } }, { "1.1": { ...ok, at: "1" } }])
    expect(readChanges(bad, 1000)).toBeNull();
});
