import type { Color } from "../types";

/** What the timer is run for. A deleted one stays archived, so its records keep their name. */
export type Subject = { id: string; name: string; color: Color; archived: boolean };
export type Session = {
  id: string;
  subjectId: string | null;
  itemId: string | null;
  title: string;
  /** Milliseconds since the epoch */
  start: number;
  /** null while the timer runs */
  end: number | null;
  /** Minutes; only in old records made with a pomodoro */
  focus: number | null;
  rest: number | null;
};

const MIN = 60_000;

/** Focus time in the first `elapsed` ms of a session; pomodoro breaks do not count. */
function focusIn(s: Session, elapsed: number): number {
  if (!s.focus || !s.rest) return elapsed;
  const cycle = (s.focus + s.rest) * MIN;
  return Math.floor(elapsed / cycle) * s.focus * MIN + Math.min(elapsed % cycle, s.focus * MIN);
}

/** Time studied between `from` and `to`. A running session counts up to `now`. */
export function studied(s: Session, now: number, from = -Infinity, to = Infinity): number {
  const a = Math.max(from, s.start);
  const b = Math.min(to, s.end ?? now);
  return b <= a ? 0 : focusIn(s, b - s.start) - focusIn(s, a - s.start);
}

/** Time per subject between `from` and `to`, longest first. */
export function bySubject(sessions: Session[], subjects: Subject[], now: number, from: number, to: number) {
  const sums = new Map<string | null, number>();
  for (const s of sessions) sums.set(s.subjectId, (sums.get(s.subjectId) ?? 0) + studied(s, now, from, to));
  return [...sums]
    .filter(([, ms]) => ms > 0)
    .map(([id, ms]) => ({ id, ms, subject: subjects.find((s) => s.id === id) }))
    .sort((a, b) => b.ms - a.ms);
}

/** Midnight at the start of a day, on this device's clock. */
export const dayStart = (day: string) => new Date(`${day}T00:00:00`).getTime();

const pad = (n: number) => String(n).padStart(2, "0");
/** 1:02:03, or 25:00 under an hour */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}
/** 2시간 5분 */
export function duration(ms: number): string {
  const total = Math.floor(ms / MIN);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`;
}

/** Top of a time axis and its gridlines, in hours. */
export function scale(maxMs: number): { top: number; lines: number[] } {
  const hours = maxMs / 3_600_000;
  const step = [0.25, 0.5, 1, 2, 4, 6].find((s) => hours <= s * 3) ?? 8;
  return { top: step * 3, lines: [step, step * 2, step * 3] };
}
