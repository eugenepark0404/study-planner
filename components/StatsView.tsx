import { useMemo } from "react";
import { addDays, dayTitle, WEEKDAYS, weekday } from "@/lib/dates";
import { bySubject as sumBySubject, dayStart, duration, scale, studied, type Session } from "@/lib/timer/calc";
import { rangeDays, type Range } from "@/lib/timer/ranges";
import { useSessions, useTick, type Timer } from "@/lib/timer/useTimer";
import Records, { NO_SUBJECT } from "./Records";

type Props = {
  timer: Timer;
  range: Range;
  date: string;
  today: string;
  onRange: (range: Range) => void;
  onPick: (day: string) => void;
  onEdit: (s: Session) => void;
};

const RANGES: [Range, string][] = [["day", "일"], ["week", "주"], ["month", "월"]];

export default function StatsView({ timer, range, date, today, onRange, onPick, onEdit }: Props) {
  const days = useMemo(() => rangeDays(range, date), [range, date]);
  const from = dayStart(days[0]);
  const to = dayStart(addDays(days[days.length - 1], 1));
  const sessions = useSessions(timer, from, to);
  const now = useTick(timer.offset, timer.running !== null, 20_000);

  const { byDay, bySubject, total } = useMemo(() => {
    const list = sessions ?? [];
    const byDay = days.map((day) => {
      const [a, b] = [dayStart(day), dayStart(addDays(day, 1))];
      return { day, ms: list.reduce((sum, s) => sum + studied(s, now, a, b), 0), times: sumBySubject(list, timer.subjects, now, a, b) };
    });
    const bySubject = sumBySubject(list, timer.subjects, now, from, to).filter((s) => s.ms >= 60_000);
    // Every bar stacks its items in the same order, the most studied at the bottom.
    const order = bySubject.map((s) => s.id);
    for (const { times } of byDay) times.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    return { byDay, bySubject, total: byDay.reduce((sum, d) => sum + d.ms, 0) };
  }, [sessions, days, now, from, to, timer.subjects]);

  const passed = days.filter((d) => d <= today).length;
  const { top, lines } = scale(Math.max(...byDay.map((d) => d.ms)));
  const biggest = bySubject[0]?.ms ?? 1;

  return (
    <section className="stats" aria-label="통계">
      <div className="switch" role="group" aria-label="기간">
        {RANGES.map(([key, name]) => (
          <button key={key} aria-pressed={range === key} onClick={() => onRange(key)}>
            {name}
          </button>
        ))}
      </div>

      <dl className="totals" aria-busy={sessions === null}>
        <div>
          <dt>공부 시간</dt>
          <dd>{duration(total)}</dd>
        </div>
        {range !== "day" && passed > 0 && (
          <div>
            <dt>하루 평균</dt>
            <dd>{duration(total / passed)}</dd>
          </div>
        )}
      </dl>

      {range !== "day" && (
        <figure className="chart" data-range={range} aria-label="날짜별 공부 시간">
          <div className="plot">
            {lines.map((h) => (
              <div key={h} className="grid" style={{ bottom: `${(h / top) * 100}%` }}>
                <span>{h < 1 ? `${h * 60}분` : `${h}시간`}</span>
              </div>
            ))}
            <div className="bars">
              {byDay.map(({ day, ms, times }) => {
                const parts = times.filter((t) => t.ms >= 60_000);
                const names = parts.map((t) => `${t.subject?.name ?? NO_SUBJECT} ${duration(t.ms)}`);
                return (
                  <button key={day} aria-label={[`${dayTitle(day)} ${duration(ms)}`, ...names].join(", ")} onClick={() => onPick(day)}>
                    <span className="stack" style={{ height: `${(ms / 3_600_000 / top) * 100}%` }}>
                      {parts.map((t) => (
                        <i key={t.id ?? "none"} data-color={t.subject?.color ?? "slate"} style={{ flexGrow: t.ms }} />
                      ))}
                    </span>
                    <span className="tip" aria-hidden="true">
                      <b>{duration(ms)}</b>
                      {dayTitle(day)}
                      {parts.map((t) => (
                        <span key={t.id ?? "none"} data-color={t.subject?.color ?? "slate"}>
                          <i />
                          {t.subject?.name ?? NO_SUBJECT}
                          <em>{duration(t.ms)}</em>
                        </span>
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="axis" aria-hidden="true">
            {days.map((day) => {
              const n = Number(day.slice(8));
              return (
                <span key={day} data-today={day === today || undefined}>
                  {range === "week" ? WEEKDAYS[weekday(day)] : n === 1 || n % 5 === 0 ? n : ""}
                </span>
              );
            })}
          </div>
        </figure>
      )}

      {bySubject.length > 0 && (
        <ul className="shares" aria-label="항목별 공부 시간">
          {bySubject.map(({ id, ms, subject }) => (
            <li key={id ?? "none"} data-color={subject?.color ?? "slate"}>
              <span>{subject?.name ?? NO_SUBJECT}</span>
              <b>{duration(ms)}</b>
              <em>{Math.round((ms / total) * 100)}%</em>
              <div>
                <i style={{ width: `${(ms / biggest) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {range === "day" && <Records sessions={sessions ?? []} subjects={timer.subjects} from={from} to={to} onEdit={onEdit} />}
    </section>
  );
}
