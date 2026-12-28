import { addDays, isDay } from "./dates";

/** Synonyms come with 1 when they have been exam answers. */
export type Word = { n: number; w: string; s: { k: string; t: [string, 0 | 1][] }[] };
export type Day = { day: number; words: Word[] };
/**
 * b: how often in a row it was known, due: when to review it, t: the day it was last answered,
 * m: times missed, at: that answer's time in milliseconds, c: the owner's memory aid, s: 1 once the server has it.
 */
export type Mark = { b: number; due: string; t: string; m?: number; at?: number; c?: string; s?: 1 };
/** By "day.number" */
export type Progress = Record<string, Mark>;
export type Card = { id: string; word: Word };

const GAPS = [0, 1, 3, 7, 14, 30];
export const cardsOf = (d: Day): Card[] => d.words.map((word) => ({ id: `${d.day}.${word.n}`, word }));

export function answer(p: Progress, id: string, known: boolean, today: string, now: number): Progress {
  const last = p[id];
  // Knowing it before it is due does not show a longer memory.
  if (known && last?.b > 0 && last.due > today) return p;
  const b = known ? Math.min(GAPS.length - 1, (last?.b ?? 0) + 1) : 0;
  return { ...p, [id]: { b, due: addDays(today, GAPS[b]), t: today, m: (last?.m ?? 0) + (known ? 0 : 1), at: now, ...clueOf(last) } };
}
const clueOf = (x?: Mark) => (x?.c === undefined ? {} : { c: x.c });
export const setClue = (p: Progress, id: string, c: string, now: number): Progress => {
  const { b, due, t, m } = p[id];
  return { ...p, [id]: { b, due, t, m, at: now, c } };
};
/** Memory aids are for words that keep being missed. */
export const needsClue = (x?: Mark) => (x?.m ?? 0) >= 3 || Boolean(x?.c);
export const isKnown = (p: Progress, id: string) => (p[id]?.b ?? 0) > 0;
export const isDue = (p: Progress, id: string, today: string) => p[id] !== undefined && p[id].due <= today;
/** Learned today, for a test before going to bed. */
export const isTodays = (p: Progress, id: string, today: string) => p[id]?.t === today && p[id].b === 1;
/** Known for some days, so ready to be recalled from its meaning. */
export const isSettled = (p: Progress, id: string) => (p[id]?.b ?? 0) >= 2;
/** How many new words to take at once: fewer while more than half of the latest ones were missed. */
export function batch(p: Progress): number {
  const latest = Object.values(p).filter((x) => x.b <= 2).sort((a, b) => time(b) - time(a)).slice(0, 20);
  return latest.length >= 10 && latest.filter((x) => x.m).length * 2 > latest.length ? 10 : 20;
}

/** Answers from before syncing have no time, so their day stands in. */
const time = (x: Mark) => x.at ?? Date.parse(x.t);

/** What the server does not have yet. */
export const unsent = (p: Progress): Progress =>
  Object.fromEntries(
    Object.entries(p)
      .filter(([, x]) => !x.s)
      .map(([id, x]) => [id, { b: x.b, due: x.due, t: x.t, m: x.m ?? 0, at: time(x), ...clueOf(x) }]),
  );
/** Marks what was sent, unless it was answered again meanwhile, and takes newer answers from other devices. */
export function merge(p: Progress, sent: Progress, all: Progress | null): Progress {
  const next = { ...p };
  for (const id in sent) if (next[id] && time(next[id]) === sent[id].at) next[id] = { ...next[id], s: 1 };
  for (const id in all) if (!next[id] || time(all[id]) > time(next[id])) next[id] = { ...clueOf(next[id]), ...all[id], s: 1 };
  return next;
}

const whole = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
/** Checks what a device sent; null when it is not progress. */
export function readChanges(value: unknown, now: number): Progress | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const list = Object.entries(value as Record<string, Partial<Mark> | null>);
  if (list.length > 5000) return null;
  const out: Progress = {};
  for (const [id, x] of list) {
    if (!/^\d{1,2}\.\d{1,3}$/.test(id) || !x || !whole(x.b, 5) || !whole(x.m, 100_000) || !whole(x.at, 1e14)) return null;
    if (typeof x.due !== "string" || !isDay(x.due) || typeof x.t !== "string" || !isDay(x.t)) return null;
    if (x.c !== undefined && (typeof x.c !== "string" || x.c.length > 200)) return null;
    // A clock that runs ahead must not beat every later answer.
    out[id] = { b: x.b!, due: x.due, t: x.t, m: x.m, at: Math.min(x.at!, now), ...clueOf(x as Mark) };
  }
  return out;
}
