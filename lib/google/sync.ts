import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, localDay } from "../dates";
import { fromRow, toRow, type Row } from "../rows";
import { calendar, GoogleError, requestTokens, type Calendar } from "./api";
import { changes, eventIdFor, fromEvent, isRecordId, itemIdFrom, recordEvent, same, toEvent, type GoogleEvent, type Synced } from "./events";
import { decrypt } from "./server";

type SyncRow = Row & { user_id: string; google_id: string | null; needs_push: boolean; updated_at: string };
export type SyncResult = { state: "off" | "busy" | "expired" | "ok"; more?: boolean; changed?: boolean };

const PUSH_LIMIT = 200;
const PAST = 60;
const FUTURE = 400;

function must<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

/** Pushes planner changes, then pulls Google's. One run at a time per user. */
export async function syncGoogle(db: SupabaseClient, userId: string): Promise<SyncResult> {
  const accounts = () => db.from("google_accounts");
  const now = new Date();
  const locked = must(
    await accounts()
      .update({ lock_until: new Date(now.getTime() + 120_000).toISOString() })
      .eq("user_id", userId)
      .not("refresh_token", "is", null)
      .or(`lock_until.is.null,lock_until.lt.${now.toISOString()}`)
      .select(),
  );
  const account = locked?.[0];
  if (!account) {
    const row = must(await accounts().select("refresh_token").eq("user_id", userId).maybeSingle());
    return { state: row?.refresh_token ? "busy" : "off" };
  }

  try {
    const { access_token } = await requestTokens({
      grant_type: "refresh_token",
      refresh_token: decrypt(account.refresh_token),
    });
    const google = calendar(access_token);
    const { pushed, more } = await push(db, google, userId);
    if (account.push_sessions) await pushRecords(db, google, userId);

    const stale = !account.full_synced_at || now.getTime() - Date.parse(account.full_synced_at) > 7 * 86_400_000;
    let full = stale || !account.sync_token;
    let result;
    if (!full) {
      try {
        result = await google.list({ syncToken: account.sync_token });
      } catch (e) {
        // Google drops old sync tokens; start over from a full read.
        if (!(e instanceof GoogleError && e.status === 410)) throw e;
        full = true;
      }
    }
    const today = localDay(now);
    result ??= await google.list({
      timeMin: `${addDays(today, -PAST)}T00:00:00Z`,
      timeMax: `${addDays(today, FUTURE)}T00:00:00Z`,
    });
    // Two days inside the range that was read, so edge events are never taken for deleted ones.
    const covered = full ? { from: addDays(today, 2 - PAST), to: addDays(today, FUTURE - 2) } : null;
    const changed = await pull(db, userId, result.events, covered, pushed);
    must(
      await accounts()
        .update({
          sync_token: result.syncToken ?? null,
          synced_at: now.toISOString(),
          ...(full && { full_synced_at: now.toISOString() }),
        })
        .eq("user_id", userId),
    );
    return { state: "ok", more, changed };
  } catch (e) {
    if (e instanceof GoogleError && e.reason === "invalid_grant") {
      // Access was revoked or expired: only connecting again helps.
      await accounts().update({ refresh_token: null }).eq("user_id", userId);
      return { state: "expired" };
    }
    throw e;
  } finally {
    await accounts().update({ lock_until: null }).eq("user_id", userId);
  }
}

async function push(db: SupabaseClient, google: Calendar, userId: string) {
  const deletes =
    must(await db.from("google_deletes").select("google_id").eq("user_id", userId).limit(PUSH_LIMIT)) ?? [];
  await each(deletes, async ({ google_id }) => {
    await google.remove(google_id).catch((e) => {
      // Already gone, or not ours to delete.
      if (!(e instanceof GoogleError && [400, 403, 404, 410].includes(e.status))) throw e;
    });
    must(await db.from("google_deletes").delete().eq("user_id", userId).eq("google_id", google_id));
  });

  const rows = (must(
    await db.from("items").select("*").eq("user_id", userId).eq("needs_push", true).order("updated_at").limit(PUSH_LIMIT),
  ) ?? []) as SyncRow[];
  const pushed = new Set<string>();
  await each(rows, async (row) => {
    const eventId = row.google_id ?? eventIdFor(row.id);
    const update = (values: object) => db.from("items").update(values).eq("user_id", userId).eq("id", row.id);
    let refused = false;
    try {
      await pushOne(google, row, eventId);
    } catch (e) {
      if (!(e instanceof GoogleError && [400, 403, 404].includes(e.status))) throw e;
      refused = true;
    }
    // When Google refuses a change, show what Google has instead of retrying forever.
    const current = refused ? await google.get(eventId).then(fromEvent, () => null) : null;
    if (!refused) {
      pushed.add(eventId);
      must(await update({ google_id: eventId }));
    }
    // An edit made meanwhile has a newer updated_at and stays queued.
    must(await update({ needs_push: false, ...(current && columns(current)) }).eq("updated_at", row.updated_at));
  });
  return { pushed, more: deletes.length === PUSH_LIMIT || rows.length === PUSH_LIMIT };
}

async function pushRecords(db: SupabaseClient, google: Calendar, userId: string) {
  const rows = must(
    await db
      .from("study_sessions")
      .select("id,title,started_at,ended_at,updated_at,subjects(name,color)")
      .eq("user_id", userId)
      .eq("needs_push", true)
      .not("ended_at", "is", null)
      .limit(PUSH_LIMIT),
  );
  await each(rows ?? [], async (row) => {
    const subject = row.subjects as unknown as { name: string; color: Synced["color"] } | null;
    const event = recordEvent({
      id: row.id, title: row.title, start: row.started_at, end: row.ended_at,
      subject: subject?.name ?? null, color: subject?.color ?? "slate",
    });
    await google.insert(event).catch((e) => {
      if (e instanceof GoogleError && e.status === 409) return google.patch(event.id, event);
      throw e;
    });
    const update = (values: object) => db.from("study_sessions").update(values).eq("user_id", userId).eq("id", row.id);
    must(await update({ google_id: event.id }));
    must(await update({ needs_push: false }).eq("updated_at", row.updated_at));
  });
}

async function pushOne(google: Calendar, row: SyncRow, eventId: string) {
  const item = synced(row);
  if (!row.google_id) {
    try {
      await google.insert(toEvent(item, eventId));
      return;
    } catch (e) {
      // 409: an earlier attempt got through, or the item was deleted and restored.
      if (!(e instanceof GoogleError && e.status === 409)) throw e;
    }
  }
  const patch = changes(item, await google.get(eventId));
  if (patch) await google.patch(eventId, patch);
}

async function pull(
  db: SupabaseClient,
  userId: string,
  events: GoogleEvent[],
  covered: { from: string; to: string } | null,
  pushed: Set<string>,
): Promise<boolean> {
  // Most looks find nothing new.
  if (!events.length && !covered) return false;
  const rows: SyncRow[] = [];
  for (let from = 0; ; from += 1000) {
    const page = must(await db.from("items").select("*").eq("user_id", userId).order("id").range(from, from + 999)) ?? [];
    rows.push(...(page as SyncRow[]));
    if (page.length < 1000) break;
  }
  const byGoogle = new Map(rows.filter((r) => r.google_id).map((r) => [r.google_id!, r]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const seen = new Set<string>();
  const added: object[] = [];
  const updated: { id: string; values: object }[] = [];
  const removed: string[] = [];

  for (const event of events) {
    if (isRecordId(event.id)) continue;
    const ownId = itemIdFrom(event.id);
    const row = byGoogle.get(event.id) ?? (ownId ? byId.get(ownId) : undefined);
    const next = fromEvent(event);
    if (next) seen.add(event.id);
    if (row?.needs_push) continue;
    if (!next) {
      if (row) removed.push(row.id);
    } else if (!row) {
      const item = { ...next, id: ownId ?? randomUUID(), createdAt: new Date().toISOString() };
      added.push({ ...toRow(item), user_id: userId, google_id: event.id, needs_push: false });
    } else if (!same(synced(row), next) || row.google_id !== event.id) {
      updated.push({ id: row.id, values: { ...columns(next), google_id: event.id } });
    }
  }
  // A full read does not mention deleted events; anything missing from it is gone.
  // Just-pushed events are exempt in case Google's list lags behind.
  if (covered)
    for (const r of rows)
      if (
        r.google_id && !r.needs_push && !seen.has(r.google_id) && !pushed.has(r.google_id) &&
        r.date >= covered.from && r.date <= covered.to
      )
        removed.push(r.id);

  for (let i = 0; i < added.length; i += 500)
    must(
      await db
        .from("items")
        .upsert(added.slice(i, i + 500), { onConflict: "user_id,google_id", ignoreDuplicates: true }),
    );
  await each(updated, async ({ id, values }) => {
    must(await db.from("items").update(values).eq("user_id", userId).eq("id", id).eq("needs_push", false));
  });
  for (let i = 0; i < removed.length; i += 100)
    must(
      await db.from("items").delete().eq("user_id", userId).eq("needs_push", false).in("id", removed.slice(i, i + 100)),
    );
  return added.length + updated.length + removed.length > 0;
}

const synced = (row: Row): Synced => {
  const item = fromRow(row);
  return { ...item, endDate: item.endDate ?? null };
};

function columns(next: Synced) {
  const { title, date, end_date, start_min, end_min, done, color, note } = toRow({ ...next, id: "", createdAt: "" });
  return { title, date, end_date, start_min, end_min, done, color, note };
}

/** Runs a few at a time, to stay well under Google's per-user rate limit. */
async function each<T>(list: T[], run: (item: T) => Promise<void>) {
  const queue = [...list];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await run(item);
    }),
  );
}
