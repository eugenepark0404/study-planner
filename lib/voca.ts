import { addDays } from "./dates";

/** Synonyms come with 1 when they have been exam answers. */
export type Word = { n: number; w: string; s: { k: string; t: [string, 0 | 1][] }[] };
export type Day = { day: number; words: Word[] };
/** Per word ("day.number"): how often in a row it was known, when it is due, when it was last answered. */
export type Progress = Record<string, { b: number; due: string; t: string }>;
export type Card = { id: string; word: Word };

const GAPS = [0, 1, 3, 7, 14, 30];
export const cardsOf = (d: Day): Card[] => d.words.map((word) => ({ id: `${d.day}.${word.n}`, word }));

export function answer(p: Progress, id: string, known: boolean, today: string): Progress {
  const last = p[id];
  // Knowing it twice in one day is not a longer memory.
  if (known && last?.t === today && last.b > 0) return p;
  const b = known ? Math.min(GAPS.length - 1, (last?.b ?? 0) + 1) : 0;
  return { ...p, [id]: { b, due: addDays(today, GAPS[b]), t: today } };
}
export const isKnown = (p: Progress, id: string) => (p[id]?.b ?? 0) > 0;
export const isDue = (p: Progress, id: string, today: string) => p[id] !== undefined && p[id].due <= today;
