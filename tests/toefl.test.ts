import { randomBytes } from "node:crypto";
import { beforeAll, expect, it } from "vitest";
import { OPTIONS, GET, PUT } from "@/app/api/toefl/route";
import { encrypt, makeToeflLink, readToeflLink } from "@/lib/google/server";
import { isToefl, noteId, notePlace } from "@/lib/toefl";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const MIN = 60_000;
beforeAll(() => {
  process.env.APP_SECRET = randomBytes(32).toString("base64");
});

it("accepts only links it made", () => {
  const link = makeToeflLink(A);
  expect(readToeflLink(link)).toBe(A);
  expect(readToeflLink(link.replace(A, B))).toBeNull();
  for (const bad of ["", A, `${A}.`, `${A}.x`, encrypt(A)]) expect(readToeflLink(bad)).toBeNull();
});

it("refuses requests without a link, and only answers the notes site", async () => {
  expect((await GET(new Request("http://x/api/toefl"))).status).toBe(401);
  expect((await PUT(new Request("http://x/api/toefl", { method: "PUT", headers: { authorization: `Toefl ${B}.x` } }))).status).toBe(401);
  expect(OPTIONS().headers.get("access-control-allow-origin")).toBe("https://eugenepark0404.github.io");
});

it("finds the subject by name", () => {
  expect(["토플", "TOEFL Reading", "토플 단어"].every(isToefl)).toBe(true);
  expect(isToefl("토익")).toBe(false);
});

it("gives each user and day its own record", () => {
  expect(noteId(A, "2026-12-28")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(noteId(A, "2026-12-28")).toBe(noteId(A, "2026-12-28"));
  expect(new Set([noteId(A, "2026-12-28"), noteId(A, "2026-12-27"), noteId(B, "2026-12-28")]).size).toBe(3);
});

it("adds only what the timer did not measure", () => {
  const from = Date.parse("2026-12-28T00:00:00+09:00");
  const now = from + 600 * MIN;
  expect(notePlace(90, 30 * MIN, from, now)).toEqual({ start: now - 60 * MIN, end: now });
  expect(notePlace(30, 30 * MIN, from, now)).toBeNull();
  expect(notePlace(0, 0, from, now)).toBeNull();
  expect(notePlace(601, 0, from, now)).toBe("too long");
  // An earlier day is filled from its end; a coming day has no time yet.
  expect(notePlace(60, 0, from - 1440 * MIN, now)).toEqual({ start: from - 60 * MIN, end: from });
  expect(notePlace(60, 0, from + 1440 * MIN, now)).toBe("too long");
});
