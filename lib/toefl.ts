import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, daysBetween } from "./dates";
import { studied, type Session } from "./timer/calc";

const MIN = 60_000;
const DAY = 86_400_000;
export const isToefl = (name: string) => /토플|toefl/i.test(name);

/** Midnight of a day in a zone given as Date.getTimezoneOffset() reports it. */
const midnight = (day: string, tz: number) => Date.parse(`${day}T00:00:00Z`) + tz * MIN;

/** The one record per day that holds minutes typed into the notes. */
export function noteId(userId: string, day: string): string {
  const h = createHash("sha256").update(`toefl-note ${userId} ${day}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Where the typed record goes so that the day adds up to `min`; null when timed study already covers it. */
export function notePlace(min: number, others: number, from: number, now: number): { start: number; end: number } | null | "too long" {
  const ms = min * MIN - others;
  if (ms <= 0) return null;
  const last = Math.min(now, from + DAY);
  if (ms > last - from) return "too long";
  return { start: last - ms, end: last };
}

function must<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}
const iso = (ms: number) => new Date(ms).toISOString();

/** Runs with full database access, so every query names the user. */
export function toeflTime(db: SupabaseClient, userId: string) {
  const sessions = () => db.from("study_sessions");
  const subjects = async () =>
    (must(await db.from("subjects").select("id,name,archived").eq("user_id", userId).order("created_at")) ?? []).filter((s) =>
      isToefl(s.name),
    );

  async function between(from: number, to: number): Promise<Session[]> {
    const ids = (await subjects()).map((s) => s.id);
    if (!ids.length) return [];
    const rows = must(
      await sessions()
        .select("id,subject_id,started_at,ended_at,focus_min,break_min")
        .eq("user_id", userId)
        .in("subject_id", ids)
        .lt("started_at", iso(to))
        .or(`ended_at.is.null,ended_at.gt.${iso(from)}`),
    );
    return (rows ?? []).map((r) => ({
      id: r.id, subjectId: r.subject_id, itemId: null, title: "",
      start: Date.parse(r.started_at), end: r.ended_at ? Date.parse(r.ended_at) : null,
      focus: r.focus_min, rest: r.break_min,
    }));
  }

  /** An existing TOEFL subject, or a new one. */
  async function subject(): Promise<string> {
    const found = (await subjects()).find((s) => !s.archived);
    if (found) return found.id;
    const made = must(await db.from("subjects").insert({ user_id: userId, name: "토플", color: "blue" }).select("id").single());
    return made!.id;
  }

  return {
    async days(from: string, to: string, tz: number) {
      const now = Date.now();
      const list = await between(midnight(from, tz), midnight(addDays(to, 1), tz));
      const days: Record<string, number> = {};
      for (let i = 0; i <= daysBetween(from, to); i++) {
        const day = addDays(from, i);
        const start = midnight(day, tz);
        const ms = list.reduce((sum, s) => sum + studied(s, now, start, start + DAY), 0);
        if (ms) days[day] = ms;
      }
      return days;
    },
    async running(): Promise<number | null> {
      const ids = (await subjects()).map((s) => s.id);
      if (!ids.length) return null;
      const row = must(
        await sessions().select("started_at").eq("user_id", userId).in("subject_id", ids).is("ended_at", null).maybeSingle(),
      );
      return row ? Date.parse(row.started_at) : null;
    },
    /** Ends what is running, as stop_timer does; with `only`, just those subjects. */
    async stop(only?: string[]) {
      const now = Date.now();
      const ended = { ended_at: iso(now) };
      let short = sessions().delete().eq("user_id", userId).is("ended_at", null).gt("started_at", iso(now - 5000));
      if (only) short = short.in("subject_id", only);
      must(await short);
      let rest = sessions().update(ended).eq("user_id", userId).is("ended_at", null);
      if (only) rest = rest.in("subject_id", only);
      must(await rest);
    },
    async stopToefl() {
      await this.stop((await subjects()).map((s) => s.id));
    },
    async start() {
      if ((await this.running()) !== null) return;
      const id = await subject();
      await this.stop();
      must(await sessions().insert({ user_id: userId, subject_id: id }));
    },
    /** Makes the day add up to `min`. Timed records are never shortened. */
    async setDay(day: string, tz: number, min: number): Promise<number | "too long"> {
      const now = Date.now();
      const from = midnight(day, tz);
      const id = noteId(userId, day);
      const others = (await between(from, from + DAY))
        .filter((s) => s.id !== id)
        .reduce((sum, s) => sum + studied(s, now, from, from + DAY), 0);
      const place = notePlace(min, others, from, now);
      if (place === "too long") return place;
      if (!place) {
        must(await sessions().delete().eq("user_id", userId).eq("id", id));
        return others;
      }
      must(
        await sessions().upsert({
          id, user_id: userId, subject_id: await subject(), title: "",
          started_at: iso(place.start), ended_at: iso(place.end), needs_push: true,
        }),
      );
      return min * MIN;
    },
  };
}
