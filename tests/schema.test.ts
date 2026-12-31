import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { COLORS } from "../lib/types";
import { beforeAll, expect, it } from "vitest";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const db = new PGlite();

// Minimal stand-ins for what Supabase provides.
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    insert into auth.users values ('${A}'), ('${B}');
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create publication supabase_realtime;
  `);
  for (const file of readdirSync("supabase/migrations").sort())
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
}, 60_000);

const as = (role: string, uid: string, sql: string) =>
  db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}; set local app.uid = '${uid}';`);
    return tx.query(sql);
  });

it("keeps each user's items private", async () => {
  await as("authenticated", A, "insert into items (title, date) values ('a', '2026-12-24')");
  expect((await as("authenticated", A, "select * from items")).rows).toHaveLength(1);
  expect((await as("authenticated", B, "select * from items")).rows).toHaveLength(0);
  expect((await as("authenticated", B, "delete from items returning id")).rows).toHaveLength(0);
  await expect(
    as("authenticated", B, `insert into items (title, date, user_id) values ('x', '2026-12-24', '${A}')`),
  ).rejects.toThrow(/row-level security/);
  await expect(as("anon", "", "select * from items")).rejects.toThrow(/permission denied/);
});

it("rejects broken times and empty titles", async () => {
  const insert = (v: string) =>
    as("authenticated", A, `insert into items (title, date, start_min, end_min) values (${v})`);
  await expect(insert("'t', '2026-12-24', 600, 540")).rejects.toThrow(/items_time/);
  await expect(insert("'t', '2026-12-24', 600, null")).rejects.toThrow(/items_time/);
  await expect(insert("'', '2026-12-24', null, null")).rejects.toThrow(/title/);
  await insert("'t', '2026-12-24', 540, 600");
});

it("stores every colour the picker offers", async () => {
  await db.exec("begin");
  for (const c of COLORS)
    await db.exec(`insert into items (title, date, user_id, color) values ('t', '2026-12-24', '${A}', '${c}');
      insert into subjects (name, user_id, color) values ('s', '${A}', '${c}')`);
  await db.exec("rollback");
});

it("queues client changes for Google, but not the server's own", async () => {
  const one = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows[0];
  const row = "select needs_push, updated_at from items where title like 'sync%'";
  await as("authenticated", A, "insert into items (title, date, needs_push) values ('sync', '2026-12-24', false)");
  expect((await one(row)).needs_push).toBe(true);
  const before = await one(row);
  await as("service_role", "", "update items set needs_push = false, google_id = 'g1' where title = 'sync'");
  expect(await one(row)).toEqual({ needs_push: false, updated_at: before.updated_at });
  await as("authenticated", A, "update items set title = 'sync2' where title = 'sync'");
  expect((await one(row)).needs_push).toBe(true);

  await as("authenticated", A, "delete from items where title = 'sync2'");
  expect((await db.query("select google_id from google_deletes")).rows).toEqual([{ google_id: "g1" }]);
  await as("service_role", "", `insert into items (title, date, user_id, google_id) values ('sync3', '2026-12-24', '${A}', 'g2')`);
  await as("service_role", "", "delete from items where title = 'sync3'");
  expect((await db.query("select google_id from google_deletes")).rows).toHaveLength(1);
});

it("hides Google tokens from browsers and lets accounts be deleted", async () => {
  for (const table of ["google_accounts", "google_deletes"])
    await expect(as("authenticated", A, `select * from ${table}`)).rejects.toThrow(/permission denied/);
  await as("service_role", "", `insert into items (title, date, user_id, google_id) values ('x', '2026-12-24', '${B}', 'g3')`);
  await db.exec(`delete from auth.users where id = '${B}'`);
});

it("runs one timer per user and keeps records private", async () => {
  await db.exec(`insert into auth.users values ('${B}') on conflict do nothing`);
  const rows = async (uid: string, sql: string) => (await as("authenticated", uid, sql)).rows as Record<string, unknown>[];
  const [math] = await rows(A, "insert into subjects (name) values ('수학') returning id");
  const [first] = await rows(A, `select * from start_timer(p_subject => '${math.id}', p_focus => 25, p_break => 5)`);
  expect(first).toMatchObject({ subject_id: math.id, ended_at: null, focus_min: 25 });
  // Pretend it has been running, then switch: the old one ends and is kept.
  await as("service_role", "", `update study_sessions set started_at = now() - interval '1 hour' where id = '${first.id}'`);
  await rows(A, "select * from start_timer()");
  expect(await rows(A, "select 1 from study_sessions where ended_at is null")).toHaveLength(1);
  expect(await rows(A, `select 1 from study_sessions where id = '${first.id}' and ended_at is not null`)).toHaveLength(1);
  // A mistaken tap leaves nothing behind.
  await rows(A, "select stop_timer()");
  expect(await rows(A, "select 1 from study_sessions")).toHaveLength(1);

  expect(await rows(B, "select 1 from study_sessions union all select 1 from subjects")).toHaveLength(0);
  await expect(rows(B, `select * from start_timer(p_subject => '${math.id}')`)).rejects.toThrow(/foreign key/);
  await expect(as("anon", "", "select server_time()")).rejects.toThrow(/permission denied/);
  await rows(A, `delete from subjects where id = '${math.id}'`);
  expect(await rows(A, "select subject_id from study_sessions")).toEqual([{ subject_id: null }]);
  await db.exec(`delete from auth.users where id = '${A}'`);
});

it("keeps phones out of reach of browsers", async () => {
  await db.exec(`insert into auth.users values ('${A}') on conflict do nothing`);
  await as("service_role", "", `insert into devices (user_id, secret_hash) values ('${A}', 'h')`);
  expect((await db.query("select remind_min from devices")).rows).toEqual([{ remind_min: 10 }]);
  for (const role of ["authenticated", "anon"])
    await expect(as(role, A, "select * from devices")).rejects.toThrow(/permission denied/);
  await db.exec(`delete from auth.users where id = '${A}'`);
  expect((await db.query("select 1 from devices")).rows).toHaveLength(0);
});

it("keeps Blackboard news and the checker's key on the server", async () => {
  await db.exec(`insert into auth.users values ('${A}') on conflict do nothing`);
  await as("service_role", "", `insert into blackboard (user_id, secret_hash) values ('${A}', 'c')`);
  expect((await db.query("select retry from blackboard")).rows).toEqual([{ retry: false }]);
  const add = (key: string) =>
    as("service_role", "", `insert into notices (user_id, key, kind, title) values ('${A}', '${key}', 'grade', 't') on conflict do nothing returning id`);
  expect((await add("k")).rows).toHaveLength(1);
  expect((await add("k")).rows).toHaveLength(0);
  for (const table of ["blackboard", "notices"])
    for (const role of ["authenticated", "anon"])
      await expect(as(role, A, `select * from ${table}`)).rejects.toThrow(/permission denied/);
  await db.exec(`delete from auth.users where id = '${A}'`);
});

it("merges word progress from every device, for the server only", async () => {
  await db.exec(`insert into auth.users values ('${A}'), ('${B}') on conflict do nothing`);
  const sync = async (user: string, changes: object, all = true) =>
    (await as("service_role", "", `select sync_voca('${user}', '${JSON.stringify(changes)}', ${all}) as r`)).rows[0] as { r: unknown };
  const x = { b: 1, due: "2026-12-29", t: "2026-12-28", m: 0, at: 100 };
  expect((await sync(A, { "1.1": x, "24.59": x })).r).toEqual({ "1.1": x, "24.59": x });
  expect((await sync(A, { "1.1": { ...x, b: 0, at: 50 } })).r).toMatchObject({ "1.1": x });
  expect((await sync(A, { "1.1": { ...x, b: 0, m: 1, at: 200 } })).r).toMatchObject({ "1.1": { b: 0, m: 1, at: 200 } });
  await sync(A, { "1.1": { ...x, at: 300, c: "연상" } });
  expect((await sync(A, { "1.1": { ...x, b: 2, at: 400 } })).r).toMatchObject({ "1.1": { b: 2, c: "연상" }, "24.59": x });
  expect((await sync(A, {}, false)).r).toBeNull();
  expect((await sync(B, {})).r).toEqual({});
  await expect(as("authenticated", A, "select * from voca_progress")).rejects.toThrow(/permission denied/);
  await expect(as("authenticated", A, `select sync_voca('${B}', '{}', true)`)).rejects.toThrow(/permission denied/);
});

it("keeps TOEFL notes away from browsers", async () => {
  await expect(as("authenticated", A, "select * from toefl_docs")).rejects.toThrow(/permission denied/);
  await expect(as("authenticated", A, `select sync_toefl_docs('${B}', '[]', 0)`)).rejects.toThrow(/permission denied/);
  const docs = JSON.stringify([{ k: "word", id: "w", at: 1, d: { front: "a" } }]);
  expect((await as("service_role", "", `select sync_toefl_docs('${A}', '${docs}', 0) as r`)).rows[0]).toMatchObject({ r: { docs: [{ id: "w" }] } });
});
