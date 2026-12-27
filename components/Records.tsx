import { formatTime } from "@/lib/dates";
import { duration, studied, type Session, type Subject } from "@/lib/timer/calc";

export const NO_SUBJECT = "항목 없음";

const timeOf = (ms: number) => {
  const d = new Date(ms);
  return formatTime(d.getHours() * 60 + d.getMinutes());
};

type Props = { sessions: Session[]; subjects: Subject[]; from: number; to: number; onEdit: (s: Session) => void };

/** Finished records, newest first. */
export default function Records({ sessions, subjects, from, to, onEdit }: Props) {
  return (
    <ul className="records">
      {sessions.map((s) => {
        if (s.end === null) return null;
        const subject = subjects.find((x) => x.id === s.subjectId);
        return (
          <li key={s.id}>
            <button data-color={subject?.color ?? "slate"} onClick={() => onEdit(s)}>
              <i />
              <span>
                {subject?.name ?? (s.title || NO_SUBJECT)}
                {subject && s.title && <small>{s.title}</small>}
              </span>
              <time>
                {timeOf(s.start)}–{timeOf(s.end)}
              </time>
              <b>{duration(studied(s, 0, from, to))}</b>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
