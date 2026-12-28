import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { beforeAll, beforeEach, expect, it } from "vitest";
import { noteId, toeflTime } from "@/lib/toefl";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const MIN = 60_000;
const pg = new PGlite();
const q = async (sql: string) => (await pg.query<Record<string, unknown>>(sql)).rows;

/** Just enough of Supabase's REST interface, on the real schema. */
const rest: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  const headers = new Headers(init?.headers);
  const table = url.pathname.split("/").pop();
  const lit = (v: string) => `'${v.replaceAll("'", "''")}'`;
  const one = (column: string, test: string): string => {
    const [, op, v] = /^(\w+)\.([^]*)$/.exec(test)!;
    if (op === "is") return `${column} is ${v}`;
    if (op === "in") return `${column} in (${v.slice(1, -1).split(",").filter(Boolean).map(lit).join(",") || "null"})`;
    return `${column} ${{ eq: "=", lt: "<", gt: ">" }[op]} ${lit(v)}`;
  };
  const where = [...url.searchParams]
    .filter(([k]) => !["select", "order", "on_conflict", "columns", "limit"].includes(k))
    .map(([k, v]) =>
      k === "or"
        ? `(${v.slice(1, -1).split(",").map((p) => one(p.split(".")[0], p.slice(p.indexOf(".") + 1))).join(" or ")})`
        : one(k, v),
    );
  const filter = where.length ? `where ${where.join(" and ")}` : "";
  const columns = url.searchParams.get("select") ?? "*";
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  const keys = Object.keys(body);
  const values = keys.map((k) => (body[k] === null ? "null" : lit(String(body[k]))));
  const order = url.searchParams.get("order");
  const sql = {
    GET: `select ${columns} from ${table} ${filter} ${order ? `order by ${order.replace(".", " ")}` : ""}`,
    DELETE: `delete from ${table} ${filter} returning *`,
    PATCH: `update ${table} set ${keys.map((k, i) => `${k} = ${values[i]}`)} ${filter} returning *`,
    POST: `insert into ${table} (${keys}) values (${values}) ${
      headers.get("prefer")?.includes("merge-duplicates") ? `on conflict (id) do update set ${keys.map((k) => `${k} = excluded.${k}`)}` : ""
    } returning *`,
  }[init?.method ?? "GET"]!;
  try {
    const rows = await pg.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      return (await tx.query(sql)).rows;
    });
    return Response.json(headers.get("accept")?.includes("vnd.pgrst.object") ? rows[0] : rows);
  } catch (e) {
    return Response.json({ message: String(e), code: "x" }, { status: 400 });
  }
};
const time = toeflTime(createClient("http://db", "key", { global: { fetch: rest }, auth: { persistSession: false } }), A);

beforeAll(async () => {
  await pg.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key);
    insert into auth.users values ('${A}'), ('${B}');
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create publication supabase_realtime;
  `);
  for (const file of readdirSync("supabase/migrations").sort()) await pg.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
}, 60_000);

const math = "00000000-0000-0000-0000-0000000000c1";
const other = "00000000-0000-0000-0000-0000000000c2";
beforeEach(async () => {
  await pg.exec(`delete from study_sessions; delete from subjects;
    insert into subjects (id, user_id, name) values ('${math}', '${A}', '수학'), ('${other}', '${B}', '토플');
    insert into study_sessions (user_id, subject_id, started_at, ended_at)
      values ('${A}', '${math}', '2026-12-20T01:00Z', '2026-12-20T02:00Z'), ('${B}', '${other}', '2026-12-20T01:00Z', '2026-12-20T02:00Z')`);
});
const DAY = "2026-12-20";
const days = () => time.days("2026-12-01", "2026-12-31", -540);

it("counts only this user's TOEFL time", async () => {
  expect(await days()).toEqual({});
  expect(await time.setDay(DAY, -540, 90)).toBe(90 * MIN);
  expect(await days()).toEqual({ [DAY]: 90 * MIN });
  expect(await q(`select name, color from subjects where user_id = '${A}' and name = '토플'`)).toHaveLength(1);
});

it("changes the day's record instead of adding another, and removes it at zero", async () => {
  await time.setDay(DAY, -540, 90);
  await q("update study_sessions set needs_push = false");
  await time.setDay(DAY, -540, 40);
  expect(await days()).toEqual({ [DAY]: 40 * MIN });
  expect(await q(`select needs_push from study_sessions where id = '${noteId(A, DAY)}'`)).toEqual([{ needs_push: true }]);
  expect(await time.setDay(DAY, -540, 0)).toBe(0);
  expect(await days()).toEqual({});
  expect(await q("select id from study_sessions")).toHaveLength(2);
});

it("never shortens timed study", async () => {
  await time.setDay(DAY, -540, 1);
  await q(`insert into study_sessions (user_id, subject_id, started_at, ended_at)
    select '${A}', id, '2026-12-20T03:00Z', '2026-12-20T04:00Z' from subjects where user_id = '${A}' and name = '토플'`);
  expect(await time.setDay(DAY, -540, 30)).toBe(60 * MIN);
  expect(await time.setDay(DAY, -540, 80)).toBe(80 * MIN);
  expect(await days()).toEqual({ [DAY]: 80 * MIN });
});

it("starts and stops the one timer", async () => {
  await q(`insert into study_sessions (user_id, subject_id, started_at) values
    ('${A}', '${math}', now() - interval '1 hour'), ('${B}', '${other}', now() - interval '1 hour')`);
  await time.stopToefl();
  expect(await q("select id from study_sessions where ended_at is null")).toHaveLength(2);
  await time.start();
  expect(await time.running()).toBeGreaterThan(Date.now() - 5000);
  expect(await q(`select id from study_sessions where ended_at is null and user_id = '${A}'`)).toHaveLength(1);
  await time.start();
  await q(`update study_sessions set started_at = now() - interval '10 minutes' where ended_at is null and user_id = '${A}'`);
  await time.stopToefl();
  expect(await time.running()).toBeNull();
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const recent = Object.values(await time.days(day(Date.now() - 1440 * MIN), day(Date.now()), 0)).reduce((a, b) => a + b, 0);
  expect(Math.round(recent / MIN)).toBe(10);
  expect(await q(`select id from study_sessions where ended_at is null and user_id = '${B}'`)).toHaveLength(1);
});
