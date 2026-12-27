import { addDays } from "@/lib/dates";
import { bySubject, dayStart, duration } from "@/lib/timer/calc";
import { useSessions, useTick, type Timer } from "@/lib/timer/useTimer";
import { NO_SUBJECT } from "./Records";

export default function TodayStats({ timer, today, onOpen }: { timer: Timer; today: string; onOpen: () => void }) {
  const from = dayStart(today);
  const to = dayStart(addDays(today, 1));
  const sessions = useSessions(timer, from, to);
  const now = useTick(timer.offset, timer.running !== null, 20_000);
  const all = bySubject(sessions ?? [], timer.subjects, now, from, to);
  const total = all.reduce((sum, s) => sum + s.ms, 0);
  // Less than a minute would read as zero.
  const shares = all.filter((s) => s.ms >= 60_000);

  return (
    <section className="card today" aria-label="오늘 공부" aria-busy={sessions === null}>
      <header>
        <h2>오늘 공부</h2>
        <strong>{duration(total)}</strong>
        <button className="quiet" onClick={onOpen}>
          통계 보기
        </button>
      </header>
      {shares.length > 0 && (
        <>
          <div className="split" aria-hidden="true">
            {shares.map(({ id, ms, subject }) => (
              <i key={id ?? "none"} data-color={subject?.color ?? "slate"} style={{ flexGrow: ms }} />
            ))}
          </div>
          <ul className="legend">
            {shares.map(({ id, ms, subject }) => (
              <li key={id ?? "none"} data-color={subject?.color ?? "slate"}>
                <i />
                <span>{subject?.name ?? NO_SUBJECT}</span>
                <b>{duration(ms)}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
