import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, expect, it } from "vitest";
import { POST as mcp } from "@/app/api/mcp/route";
import { POST as claude } from "@/app/api/toefl/claude/route";
import { POST as docsRoute } from "@/app/api/toefl/docs/route";
import { makeClaudeKey, makeToeflLink, readClaudeKey, readToeflLink } from "@/lib/google/server";
import { toeflMcp } from "@/lib/toeflMcp";
import { baseForms, findInBook, readDocs, toeflNotes, type Doc } from "@/lib/toeflNotes";
import type { Day } from "@/lib/voca";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const TODAY = "2026-12-31";
const book: Day[] = [
  { day: 1, words: [{ n: 1, w: "allocate", s: [{ k: "할당하다", t: [["assign", 1]] }] }, { n: 2, w: "account for", s: [{ k: "설명하다", t: [] }] }] },
  { day: 2, words: [{ n: 7, w: "vary", s: [{ k: "다르다", t: [] }] }, { n: 8, w: "stop", s: [{ k: "멈추다", t: [] }] }] },
];
const pg = new PGlite();
const db = {
  rpc: async (_: string, p: { p_user: string; p_docs: Doc[]; p_since: number }) => {
    const { rows } = await pg.query<{ r: unknown }>("select sync_toefl_docs($1, $2::jsonb, $3) as r", [p.p_user, JSON.stringify(p.p_docs), p.p_since]);
    return { data: rows[0].r, error: null };
  },
} as unknown as SupabaseClient;

beforeAll(async () => {
  process.env.APP_SECRET = randomBytes(32).toString("base64");
  await pg.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create table auth.users (id uuid primary key); insert into auth.users values ('${A}'), ('${B}');`);
  await pg.exec(readFileSync("supabase/migrations/0012_toefl_docs.sql", "utf8"));
}, 60_000);

async function connect(user: string) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await toeflMcp(toeflNotes(db, user), book, TODAY).connect(b);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(a);
  return async (name: string, args: object) => {
    const r = await client.callTool({ name, arguments: { ...args } });
    return { text: (r.content as { text: string }[])[0].text, isError: Boolean(r.isError) };
  };
}

it("keeps the notes link and the Claude key apart", async () => {
  expect(readClaudeKey(makeClaudeKey(A))).toBe(A);
  expect(readClaudeKey(makeToeflLink(A))).toBeNull();
  expect(readToeflLink(makeClaudeKey(A))).toBeNull();
  const post = (authorization = "") => new Request("https://x.test/api", { method: "POST", headers: { authorization }, body: "{}" });
  expect((await mcp(post())).status).toBe(401);
  expect((await mcp(post(`Bearer ${makeToeflLink(A)}`))).status).toBe(401);
  expect((await docsRoute(post(`Toefl ${makeClaudeKey(A)}`))).status).toBe(401);
  expect((await docsRoute(post(`Toefl ${makeToeflLink(A)}`))).status).toBe(400);
  expect(claude(post()).status).toBe(401);
  expect(await claude(post(`Toefl ${makeToeflLink(A)}`)).json()).toEqual({ url: "https://x.test/api/mcp", key: makeClaudeKey(A) });
});

it("answers the first request of a Claude connector", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost";
  process.env.SUPABASE_SECRET_KEY ??= "x";
  const send = (body: object) =>
    mcp(new Request("https://x.test/api/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${makeClaudeKey(A)}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", ...body }),
    }));
  const hello = await send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  expect((await hello.json()).result.serverInfo.name).toBe("toefl-notes");
  const tools = (await (await send({ id: 2, method: "tools/list" })).json()).result.tools.map((t: { name: string }) => t.name);
  expect(tools).toEqual(["save_note", "add_words", "find_notes", "read_note"]);
  for (const name of ["x-api-key", "authorization"])
    expect((await mcp(new Request("https://x.test/api/mcp", { method: "POST", headers: { [name]: makeClaudeKey(A) }, body: "{}" }))).status).not.toBe(401);
});

it("finds inflected words in the book", () => {
  expect(findInBook(book, "Allocated")).toEqual({ id: "1.1", day: 1, meaning: "할당하다" });
  expect(["allocating", "allocates", "accounted for", "varies", "varied", "stopped"].map((w) => findInBook(book, w)?.id)).toEqual(["1.1", "1.1", "1.2", "2.7", "2.7", "2.8"]);
  expect(["account", "variable", "reallocate", ""].map((w) => findInBook(book, w))).toEqual([null, null, null, null]);
  expect(baseForms("red")).toEqual(["red"]);
});

it("saves a note from Claude with its words", async () => {
  const call = await connect(A);
  const saved = await call("save_note", {
    section: "R", title: "빙하 지문", body: "## 배운 내용\n- 추론 문제",
    words: [{ word: "allocate", meaning: "배정하다", example: "Funds were allocated." }, { word: "moraine", meaning: "빙퇴석" }],
  });
  expect(saved.text).toContain("allocate: added; in the word book, Day 1");
  const id = /id: ([\w-]+)/.exec(saved.text)![1];
  expect((await call("find_notes", { text: "추론" })).text).toBe(`${TODAY} [R] 빙하 지문 (id: ${id})`);
  await call("save_note", { id, title: "빙하" });
  expect((await call("read_note", { id })).text).toBe(`${TODAY} [R] 빙하\n\n## 배운 내용\n- 추론 문제`);
  expect((await call("save_note", { title: "x" })).isError).toBe(true);
  expect((await call("save_note", { id: "none", title: "x" })).isError).toBe(true);
  expect((await (await connect(B))("read_note", { id })).isError).toBe(true);

  const words = (await toeflNotes(db, A).sync([], 0)).docs.filter((d) => d.k === "word");
  expect(words.map((w) => w.d)).toMatchObject([
    { front: "allocate", back: "배정하다", bk: "1.1", sec: "R", note: id, date: TODAY },
    { front: "moraine", back: "빙퇴석", ex: "" },
  ]);
});

it("keeps review marks when a word comes again", async () => {
  const store = toeflNotes(db, A);
  const word = (await store.sync([], 0)).docs.find((d) => d.d?.front === "moraine")!;
  await store.sync([{ ...word, at: word.at + 5, d: { ...word.d, b: 3, due: "2027-01-07" } }], 0);
  const call = await connect(A);
  const r = await call("add_words", { words: [{ word: "Moraine", meaning: "다른 뜻", example: "A moraine formed." }, { word: "esker", meaning: "에스커" }, { word: "esker", meaning: "둘" }] });
  expect(r.text).toBe("- Moraine: was already in the notes\n- esker: added\n- esker: was already in the notes");
  const docs = (await store.sync([], 0)).docs;
  expect(docs.find((d) => d.id === word.id)!.d).toMatchObject({ back: "빙퇴석", ex: "A moraine formed.", b: 3, due: "2027-01-07" });
  expect(docs.filter((d) => d.d?.front === "esker")).toHaveLength(1);
});

it("gives each device what is new and keeps the latest change", async () => {
  const store = toeflNotes(db, B);
  const doc: Doc = { k: "note", id: "n1", at: 100, d: { title: "a" } };
  const first = await store.sync([doc], 0);
  expect(first.docs).toEqual([doc]);
  expect(await store.sync([], first.rev)).toEqual({ docs: [], rev: first.rev });
  expect((await store.sync([{ ...doc, at: 50, d: { title: "old" } }], first.rev)).docs).toEqual([]);
  expect((await store.sync([{ ...doc, at: 200, d: null }], first.rev)).docs).toEqual([{ ...doc, at: 200, d: null }]);
  await expect((await connect(B))("find_notes", {})).resolves.toMatchObject({ text: "No notes found." });
});

it("accepts only docs", () => {
  const ok = { k: "note", id: "a", at: 5000, d: {} };
  expect(readDocs([ok], 1000)).toEqual([{ ...ok, at: 1000 }]);
  for (const bad of [null, {}, [null], [{ ...ok, k: "x" }], [{ ...ok, id: "a/b" }], [{ ...ok, at: "1" }], [{ ...ok, d: [] }], [{ ...ok, d: undefined }], [ok, ok], [{ ...ok, d: { body: "x".repeat(60_001) } }]])
    expect(readDocs(bad, 1000)).toBeNull();
});
