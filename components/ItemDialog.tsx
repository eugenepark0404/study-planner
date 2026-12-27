import { useEffect, useRef, useState, type FormEvent } from "react";
import { addDays, daysBetween, formatTime, isDay, parseTime } from "@/lib/dates";
import type { Color, Item } from "@/lib/types";
import ColorPicker from "./ColorPicker";

type Props = {
  item: Item;
  isNew: boolean;
  onClose: () => void;
  onSave: (item: Item) => void;
  onDelete: (item: Item) => void;
};

/** Time inputs stop at 23:59. */
const LAST = 1439;

export default function ItemDialog({ item, isNew, onClose, onSave, onDelete }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [start, setStart] = useState(item.start === null ? "" : formatTime(item.start));
  const [end, setEnd] = useState(item.end === null ? "" : formatTime(Math.min(item.end, LAST)));
  const [error, setError] = useState("");

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  function changeStart(value: string) {
    const before = parseTime(start);
    const next = parseTime(value);
    const until = parseTime(end);
    // Keep the length when the start moves; a new start gets one hour.
    if (next === null) setEnd("");
    else setEnd(formatTime(Math.min(next + (before !== null && until !== null && until > before ? until - before : 60), LAST)));
    setStart(value);
    setError("");
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const title = String(form.get("title")).trim();
    const date = String(form.get("date"));
    const from = parseTime(start);
    const to = parseTime(end);
    if (!title) return setError("제목을 입력해 주세요.");
    if (!isDay(date)) return setError("날짜를 확인해 주세요.");
    if ((from === null) !== (to === null)) return setError("시작과 종료 시간을 모두 입력해 주세요.");
    if (from !== null && to !== null && to <= from) return setError("종료 시간은 시작 시간보다 늦어야 해요.");
    // Midnight shows as 23:59 here; leave it alone unless the time was edited.
    const untouched = item.end === 1440 && to === LAST && from === item.start;
    onSave({
      ...item,
      title,
      date,
      endDate: from === null && item.endDate ? addDays(date, daysBetween(item.date, item.endDate)) : null,
      start: from,
      end: untouched ? item.end : to,
      color: form.get("color") as Color,
      note: String(form.get("note")).trim(),
    });
    dialog.current?.close();
  }

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-label={isNew ? "일정 추가" : "일정 수정"}
      onClose={onClose}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <form onSubmit={submit} noValidate>
        <input className="sheet-title" name="title" aria-label="제목" placeholder="제목" defaultValue={item.title} maxLength={200} autoComplete="off" autoFocus={isNew} />
        <label className="field">
          날짜
          <input type="date" name="date" defaultValue={item.date} />
        </label>
        <div className="times">
          <label className="field">
            시작
            <input type="time" value={start} onChange={(e) => changeStart(e.target.value)} />
          </label>
          <label className="field">
            종료
            <input
              type="time"
              value={end}
              onChange={(e) => {
                setEnd(e.target.value);
                setError("");
              }}
            />
          </label>
          {(start || end) && (
            <button
              type="button"
              className="quiet"
              onClick={() => {
                setStart("");
                setEnd("");
                setError("");
              }}
            >
              시간 없음
            </button>
          )}
        </div>
        <ColorPicker value={item.color} />
        <label className="field">
          메모
          <textarea name="note" rows={3} defaultValue={item.note} maxLength={5000} />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {!isNew && (
            <button
              type="button"
              className="danger"
              onClick={() => {
                onDelete(item);
                dialog.current?.close();
              }}
            >
              삭제
            </button>
          )}
          <button type="button" className="quiet" onClick={() => dialog.current?.close()}>
            취소
          </button>
          <button className="primary">저장</button>
        </div>
      </form>
    </dialog>
  );
}
