import { expect, it } from "vitest";
import { GET } from "@/app/api/voca/route";
import { answer, isDue, isKnown, type Progress } from "@/lib/voca";

it("spaces out what is known and brings back what is not", () => {
  let p: Progress = answer({}, "1.1", true, "2026-12-28");
  expect(p["1.1"]).toEqual({ b: 1, due: "2026-12-29", t: "2026-12-28" });
  expect(answer(p, "1.1", true, "2026-12-28")).toBe(p);
  p = answer(p, "1.1", true, "2026-12-29");
  expect(p["1.1"].due).toBe("2027-01-01");
  expect(isDue(p, "1.1", "2026-12-31")).toBe(false);
  expect(isDue(p, "1.1", "2027-01-02")).toBe(true);
  p = answer(p, "1.1", false, "2027-01-02");
  expect(isKnown(p, "1.1")).toBe(false);
  expect(isDue(p, "1.1", "2027-01-02")).toBe(true);
  expect(isDue(p, "1.2", "2027-01-02")).toBe(false);
});

it("gives the book to nobody who is not signed in", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost";
  process.env.SUPABASE_SECRET_KEY ??= "x";
  expect((await GET(new Request("http://x/api/voca"))).status).toBe(401);
});
