import type { SupabaseClient } from "@supabase/supabase-js";
import type { Session, Subject } from "./calc";

type Row = {
  id: string;
  subject_id: string | null;
  item_id: string | null;
  title: string;
  started_at: string;
  ended_at: string | null;
  focus_min: number | null;
  break_min: number | null;
};
const COLUMNS = "id,subject_id,item_id,title,started_at,ended_at,focus_min,break_min";

const fromRow = (r: Row): Session => ({
  id: r.id,
  subjectId: r.subject_id,
  itemId: r.item_id,
  title: r.title,
  start: Date.parse(r.started_at),
  end: r.ended_at ? Date.parse(r.ended_at) : null,
  focus: r.focus_min,
  rest: r.break_min,
});
function must<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}
const iso = (ms: number) => new Date(ms).toISOString();

export type StartOptions = { subjectId?: string | null; itemId?: string; title?: string };

export function timerStore(db: SupabaseClient, afterWrite: () => void) {
  const sessions = () => db.from("study_sessions");
  return {
    async load() {
      const sent = Date.now();
      const [time, subjects, running] = await Promise.all([
        db.rpc("server_time").then((r) => ({ server: Date.parse(must(r) as string), local: (sent + Date.now()) / 2 })),
        db.from("subjects").select("id,name,color,archived").order("created_at").then(must),
        sessions().select(COLUMNS).is("ended_at", null).maybeSingle().then(must),
      ]);
      return {
        subjects: (subjects ?? []) as Subject[],
        running: running ? fromRow(running as Row) : null,
        // Devices' clocks differ, so elapsed time is measured on the server's.
        offset: time.server - time.local,
      };
    },
    async sessions(from: number, to: number): Promise<Session[]> {
      const rows = must(
        await sessions()
          .select(COLUMNS)
          .lt("started_at", iso(to))
          .or(`ended_at.is.null,ended_at.gt.${iso(from)}`)
          .order("started_at", { ascending: false }),
      );
      return ((rows ?? []) as Row[]).map(fromRow);
    },
    async start({ subjectId, itemId, title }: StartOptions): Promise<Session> {
      let subject = subjectId ?? null;
      if (itemId && subjectId === undefined) {
        // Studying the same to-do again: keep its subject.
        const last = must(
          await sessions().select("subject_id").eq("item_id", itemId).order("started_at", { ascending: false }).limit(1),
        );
        subject = last?.[0]?.subject_id ?? null;
      }
      const row = must(
        await db
          .rpc("start_timer", {
            p_subject: subject,
            p_item: itemId ?? null,
            p_title: title ?? "",
          })
          .single(),
      );
      afterWrite();
      return fromRow(row as Row);
    },
    async stop() {
      must(await db.rpc("stop_timer"));
      afterWrite();
    },
    async setSubject(id: string, subjectId: string | null) {
      must(await sessions().update({ subject_id: subjectId }).eq("id", id));
    },
    async save(s: Session & { end: number }) {
      must(
        await sessions().upsert({
          id: s.id, subject_id: s.subjectId, item_id: s.itemId, title: s.title,
          started_at: iso(s.start), ended_at: iso(s.end), focus_min: s.focus, break_min: s.rest,
        }),
      );
      afterWrite();
    },
    async remove(id: string) {
      must(await sessions().delete().eq("id", id));
      afterWrite();
    },
    async saveSubject(s: Subject) {
      must(await db.from("subjects").upsert(s));
    },
    subscribe(onChange: () => void) {
      const channel = db.channel(`timer-${crypto.randomUUID()}`);
      for (const table of ["study_sessions", "subjects"])
        channel.on("postgres_changes", { event: "*", schema: "public", table }, onChange);
      // Changes made before the feed was ready, or while it was down, are not
      // replayed; "system" reports each time it becomes ready.
      channel.on("system", {}, onChange).subscribe();
      const onVisible = () => {
        if (document.visibilityState === "visible") onChange();
      };
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("online", onChange);
      return () => {
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("online", onChange);
        void db.removeChannel(channel);
      };
    },
  };
}
export type TimerStore = ReturnType<typeof timerStore>;
