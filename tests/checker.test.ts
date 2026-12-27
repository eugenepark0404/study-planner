import { describe, expect, it } from "vitest";
import { forms } from "../checker/browser";
import { shortName, type Item } from "../checker/blackboard";
import { join } from "../checker/chart";
import { compare, type State } from "../checker/state";

describe("Blackboard checker", () => {
  it("reads forms the way a browser sends them", () => {
    const body = `<form name="x" method='post' action="/go?a=1&amp;b=2"><input type="checkbox" name="off"><input type=checkbox name=on value=Y checked="checked">
      <input type="hidden" name="SAMLResponse" value="a+b/c==&#10;"><INPUT NAME='r' VALUE='&quot;q&quot;'><input type="submit" name="s" value="go"><input id="only"></form>`;
    expect(forms({ url: "https://a.kr/b/c", status: 200, body })).toEqual([
      { action: "https://a.kr/go?a=1&b=2", fields: { on: "Y", SAMLResponse: "a+b/c==\n", r: '"q"' } },
    ]);
  });

  it("shortens course names", () => {
    expect(shortName("ECE241_ 신호 및 시스템(C068-3)")).toBe("신호 및 시스템");
    expect(shortName("물리학(실험)")).toBe("물리학(실험)");
  });

  it("reports only what appeared since the last look", () => {
    const item = (key: string, version = ""): Item => ({ key, kind: "grade", title: key, url: "", version });
    const state: State = { attempts: 0, salt: "s", seen: {} };
    const look = (items: Item[] | null) => {
      const { news, seen } = compare(state, "c1", [{ name: "grades", items }]);
      Object.assign(state.seen, seen);
      return news.map((n) => n.title);
    };
    expect(look([item("a", "10")])).toEqual([]); // first time: nothing is news
    expect(look([item("a", "10"), item("b", "9")])).toEqual(["b"]);
    expect(look(null)).toEqual([]); // switched off for a while
    expect(look([item("b", "9")])).toEqual([]);
    expect(look([item("a", "10"), item("b", "9.5")])).toEqual(["b"]); // corrected grade
    expect(JSON.stringify(state)).not.toContain("9.5");
  });

  it("joins the gradebook and the chart", () => {
    const col = (id: string, name: string, type = "Attempts") => ({ id, name, grading: { type } });
    const grade = (columnId: string, score: number) => ({ columnId, displayGrade: { score } });
    const row = (title: string, avg: number, median: number, date_added: string) => ({ title, avg, median, date_added, score: 0, rank: 1, possible: 10 });
    const s = (title: string, score: number | null, average: number | null = null, median: number | null = null) => ({ title, score, average, median });
    expect(
      join(
        [col("t", "전체 성적", "Calculated"), col("1", "HW1"), col("2", "HW2"), col("m", "중간고사 점수"), col("f", "기말고사", "Manual"), col("x", "미채점")],
        [grade("t", 88), grade("1", 9), grade("2", 0), grade("m", 48), grade("f", 70)],
        [row("HW1", 7.5, 8, "2026-09-10"), row("HW2", 0, 0, "2026-10-01"), row("중간고사 점수", 52, 54, "2026-10-20"), row("미채점", 0, 0, "2026-12-01")],
      ),
    ).toEqual([s("기말고사", 70), s("중간고사 점수", 48, 52, 54), s("HW2", 0), s("HW1", 9, 7.5, 8), s("전체 성적", 88)]);
  });

  it("notices the first item in an empty section", () => {
    const state: State = { attempts: 0, salt: "s", seen: { "c1/contents": {} } };
    const items: Item[] = [{ key: "c1", kind: "material", title: "t", url: "", version: "" }];
    expect(compare(state, "c1", [{ name: "contents", items }]).news).toHaveLength(1);
  });

  describe("changes", () => {
    const work = (key: string, due: string, modified: string, version = ""): Item => ({
      key, kind: "assignment", title: key, changed: `${key} 점수 수정`, url: "", version,
      details: [
        { name: "due", value: due, news: `${key} 마감 변경` },
        { name: "modified", value: modified, news: `${key} 수정` },
        { name: "feedback", value: due, news: null },
      ],
    });
    const looker = (state: State) => (items: Item[]) => {
      const { news, seen } = compare(state, "c1", [{ name: "contents", items }]);
      Object.assign(state.seen, seen);
      return news;
    };
    const titles = (news: { title: string }[]) => news.map((n) => n.title);

    it("stays silent about details it did not record before", () => {
      const state: State = { attempts: 0, salt: "s", seen: {} };
      const look = looker(state);
      look([{ ...work("a", "", ""), details: undefined }]);
      expect(look([work("a", "1", "1")])).toEqual([]);
      expect(titles(look([work("a", "2", "1")]))).toEqual(["a 마감 변경"]);
    });

    it("says once what changed, the due date first", () => {
      const look = looker({ attempts: 0, salt: "s", seen: {} });
      look([work("a", "1", "1", "9")]);
      const first = look([work("a", "2", "2", "9")]);
      expect(titles(first)).toEqual(["a 마감 변경"]);
      expect(look([work("a", "2", "2", "9")])).toEqual([]);
      expect(titles(look([work("a", "2", "3", "9")]))).toEqual(["a 수정"]);
      expect(titles(look([work("a", "2", "3", "10")]))).toEqual(["a 점수 수정"]);
      look([work("a", "1", "4", "10")]);
      expect(look([work("a", "2", "5", "10")])[0].reportKey).not.toBe(first[0].reportKey);
      expect(titles(look([work("a", "2", "5", "10"), work("b", "1", "1")]))).toEqual(["b"]);
    });

    it("joins many edits made at once", () => {
      const look = looker({ attempts: 0, salt: "s", seen: {} });
      const all = (modified: string) => ["a", "b", "c", "d", "e"].map((k) => work(k, "1", modified));
      look(all("1"));
      expect(titles(look(all("2")))).toEqual(["a 외 4개 수정"]);
      expect(look(all("3").slice(0, 3).concat(all("2").slice(3)))).toHaveLength(3);
      const [joined] = look(all("4"));
      expect(joined.reportKey.length).toBeLessThan(200);
    });
  });
});
