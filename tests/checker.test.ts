import { describe, expect, it } from "vitest";
import { forms } from "../checker/browser";
import { shortName, type Item } from "../checker/blackboard";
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
