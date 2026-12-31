import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Day } from "./voca";

/** Reading, Listening, Writing, Speaking, vocabulary, anything else. */
export const SECTIONS = ["R", "L", "W", "S", "V", "G"] as const;
export type Section = (typeof SECTIONS)[number];
export type Note = { date: string; sec: Section; title: string; body: string; star?: boolean };
/** `bk` is the word's place in the word book, day.number. Review marks (b, due, hit, miss) belong to the notes site. */
export type NoteWord = {
  front: string; back: string; ex: string; date: string; at: string; hit: number; miss: number;
  sec?: Section; note?: string; bk?: string;
};
/** One note or word; `d` is null once it is deleted. */
export type Doc = { k: "note" | "word"; id: string; at: number; d: Record<string, unknown> | null };
export type NewWord = { word: string; meaning: string; example?: string };

/** Checks what a device sent; null when it is not a list of docs. */
export function readDocs(value: unknown, now: number): Doc[] | null {
  if (!Array.isArray(value) || value.length > 500) return null;
  const seen = new Set<string>();
  const out: Doc[] = [];
  for (const x of value) {
    const { k, id, at, d } = x ?? {};
    if ((k !== "note" && k !== "word") || typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) return null;
    if (!Number.isInteger(at) || at < 0 || typeof d !== "object" || Array.isArray(d)) return null;
    if (d && JSON.stringify(d).length > 60_000) return null;
    if (seen.has(`${k}/${id}`)) return null;
    seen.add(`${k}/${id}`);
    // A clock that runs ahead must not beat every later change.
    out.push({ k, id, at: Math.min(at, now), d });
  }
  return out;
}

const clean = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
/** The word as written, then what it may be an inflection of. The notes site has the same rules. */
export function baseForms(word: string): string[] {
  const [first, ...rest] = clean(word).split(" ");
  const out = [first];
  const add = (...l: string[]) => out.push(...l.filter((x) => x.length > 2));
  let m;
  if ((m = /^(.+)ies$/.exec(first))) add(`${m[1]}y`);
  if ((m = /^(.+)es$/.exec(first))) add(m[1]);
  if ((m = /^(.+[^s])s$/.exec(first))) add(m[1]);
  if ((m = /^(.+)ied$/.exec(first))) add(`${m[1]}y`);
  if ((m = /^(.+)(?:ed|ing)$/.exec(first))) {
    add(m[1], `${m[1]}e`);
    if (/([^aeiou])\1$/.test(m[1])) add(m[1].slice(0, -1));
  }
  return [...new Set(out)].map((x) => [x, ...rest].join(" "));
}
/** Where the word is in the word book. */
export function findInBook(book: Day[], word: string): { id: string; day: number; meaning: string } | null {
  for (const form of baseForms(word))
    for (const { day, words } of book) {
      const w = words.find((x) => clean(x.w) === form);
      if (w) return { id: `${day}.${w.n}`, day, meaning: w.s.map((s) => s.k).join(" / ") };
    }
  return null;
}

/** Runs with full database access, so every query names the user. */
export function toeflNotes(db: SupabaseClient, userId: string) {
  async function sync(docs: Doc[], since: number): Promise<{ docs: Doc[]; rev: number }> {
    const { data, error } = await db.rpc("sync_toefl_docs", { p_user: userId, p_docs: docs, p_since: since });
    if (error) throw error;
    return data;
  }
  const all = async (kind: Doc["k"]) =>
    (await sync([], 0)).docs.filter((x): x is Doc & { d: Record<string, unknown> } => x.k === kind && x.d !== null);
  const write = (docs: Doc[]) => sync(docs, Number.MAX_SAFE_INTEGER);
  const notes = async () => (await all("note")).map((x) => ({ id: x.id, at: x.at, ...(x.d as Note) }));

  return {
    sync,
    notes,
    /** Makes a note, or changes the given fields of an existing one. */
    async saveNote(id: string | undefined, fields: Partial<Note>, today: string): Promise<{ id: string; note: Note } | null> {
      const old = id ? (await all("note")).find((x) => x.id === id) : undefined;
      if (id && !old) return null;
      const given = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
      const note: Note = { date: today, sec: "G", title: "", body: "", ...(old?.d as Partial<Note>), ...given };
      const key = id ?? randomUUID();
      await write([{ k: "note", id: key, at: Math.max(Date.now(), (old?.at ?? 0) + 1), d: note }]);
      return { id: key, note };
    },
    /** Adds words. One that is already there keeps its review marks and gets only what it lacked. */
    async addWords(list: NewWord[], from: { date: string; sec?: Section; note?: string }, book: Day[]) {
      const known = new Map((await all("word")).map((x) => [clean(String(x.d.front)), x]));
      const now = Date.now();
      const docs = new Map<string, Doc>();
      const report = [];
      for (const { word, meaning, example = "" } of list) {
        const front = word.trim();
        const old = known.get(clean(front));
        const inBook = findInBook(book, front);
        report.push({ word: front, isNew: !old, inBook });
        const doc = old
          ? { ...old, at: Math.max(now, old.at + 1), d: { ...old.d, back: old.d.back || meaning, ex: old.d.ex || example } }
          : {
              k: "word" as const, id: randomUUID(), at: now,
              d: {
                front, back: meaning, ex: example, date: from.date, at: new Date(now).toISOString(), hit: 0, miss: 0,
                ...(from.sec && { sec: from.sec }), ...(from.note && { note: from.note }), ...(inBook && { bk: inBook.id }),
              },
            };
        known.set(clean(front), doc);
        docs.set(doc.id, doc);
      }
      await write([...docs.values()]);
      return report;
    },
  };
}
