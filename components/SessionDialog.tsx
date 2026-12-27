import { useState, type FormEvent } from "react";
import { addDays, formatTime, isDay, localDay, parseTime } from "@/lib/dates";
import { dayStart, type Session, type Subject } from "@/lib/timer/calc";
import { NO_SUBJECT } from "./Records";
import Sheet, { closeSheet } from "./Sheet";

type Props = {
  session: Session & { end: number };
  isNew: boolean;
  subjects: Subject[];
  /** The server's clock against this device's */
  offset: number;
  onClose: () => void;
  onSave: (s: Session & { end: number }) => void;
  onDelete: (id: string) => void;
};

const parts = (ms: number) => {
  const d = new Date(ms);
  return { day: localDay(d), time: formatTime(d.getHours() * 60 + d.getMinutes()) };
};

export default function SessionDialog({ session, isNew, subjects, offset, onClose, onSave, onDelete }: Props) {
  const [error, setError] = useState("");
  const from = parts(session.start);
  const to = parts(session.end);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const [day, startTime, endTime] = ["date", "start", "end"].map((k) => String(form.get(k)));
    const start = parseTime(startTime);
    const end = parseTime(endTime);
    if (!isDay(day) || start === null || end === null) return setError("날짜와 시간을 확인해 주세요.");
    let next = {
      ...session,
      subjectId: String(form.get("subject")) || null,
      title: String(form.get("title")).trim(),
    };
    if (isNew || day !== from.day || startTime !== from.time || endTime !== to.time) {
      if (start === end) return setError("시작과 종료 시간이 같아요.");
      // An end before the start means it went past midnight.
      const at = (d: string, min: number) => dayStart(d) + min * 60_000;
      next = {
        ...next,
        start: at(day, start),
        end: at(end < start ? addDays(day, 1) : day, end),
        focus: null,
        rest: null,
      };
      if (next.end > Date.now() + offset) return setError("아직 지나지 않은 시간이에요.");
    }
    onSave(next);
    closeSheet(e.currentTarget);
  }

  return (
    <Sheet label={isNew ? "공부 기록 추가" : "공부 기록 수정"} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <input
          className="sheet-title"
          name="title"
          aria-label="내용"
          placeholder="내용"
          defaultValue={session.title}
          maxLength={200}
          autoComplete="off"
        />
        <label className="field">
          항목
          <select name="subject" defaultValue={session.subjectId ?? ""}>
            <option value="">{NO_SUBJECT}</option>
            {subjects
              .filter((s) => !s.archived || s.id === session.subjectId)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          날짜
          <input type="date" name="date" defaultValue={from.day} />
        </label>
        <div className="times">
          <label className="field">
            시작
            <input type="time" name="start" defaultValue={from.time} />
          </label>
          <label className="field">
            종료
            <input type="time" name="end" defaultValue={to.time} />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {!isNew && (
            <button
              type="button"
              className="danger"
              onClick={(e) => {
                onDelete(session.id);
                closeSheet(e.currentTarget);
              }}
            >
              삭제
            </button>
          )}
          <button type="button" className="quiet" onClick={(e) => closeSheet(e.currentTarget)}>
            취소
          </button>
          <button className="primary">저장</button>
        </div>
      </form>
    </Sheet>
  );
}
