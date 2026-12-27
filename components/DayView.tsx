import { useEffect, useRef, type MouseEvent } from "react";
import { dayTitle, formatTime, WEEKDAYS, weekday } from "@/lib/dates";
import { layoutDay } from "@/lib/layout";
import type { Item } from "@/lib/types";
import TodoList, { Check } from "./TodoList";

type Props = {
  days: string[];
  date: string;
  today: string;
  now: Date;
  byDay: Map<string, Item[]>;
  onPick: (day: string) => void;
  onEdit: (item: Item) => void;
  onCreate: (fields: Partial<Item>) => void;
  onSave: (item: Item) => void;
  /** Missing when there is no timer */
  onStudy?: (item: Item) => void;
  studying?: string | null;
};

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const percent = (min: number) => `${(min / 1440) * 100}%`;

export default function DayView({ days, date, today, now, byDay, onPick, onEdit, onCreate, onSave, onStudy, studying }: Props) {
  const items = byDay.get(date) ?? [];
  const todos = items.filter((i) => i.start === null);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const scroller = useRef<HTMLDivElement>(null);

  // Open around the current hour today, and at the start of the morning otherwise.
  const firstHour = useRef(date === today ? Math.max(0, now.getHours() - 2) : 8);
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = (el.scrollHeight / 24) * firstHour.current;
  }, []);

  function createAt(e: MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const box = e.currentTarget.getBoundingClientRect();
    const minutes = ((e.clientY - box.top) / box.height) * 1440;
    const start = Math.max(0, Math.min(1380, Math.floor(minutes / 30) * 30));
    onCreate({ start, end: Math.min(start + 60, 1439) });
  }

  return (
    <main className="day">
      <aside>
        <div className="mini">
          {WEEKDAYS.map((w, i) => (
            <span key={w} data-weekday={i} aria-hidden="true">
              {w}
            </span>
          ))}
          {days.map((day) => (
            <button
              key={day}
              data-weekday={weekday(day)}
              data-outside={day.slice(0, 7) !== date.slice(0, 7) || undefined}
              data-busy={byDay.has(day) || undefined}
              aria-label={dayTitle(day)}
              aria-current={day === today ? "date" : undefined}
              aria-pressed={day === date}
              onClick={() => onPick(day)}
            >
              {Number(day.slice(8))}
            </button>
          ))}
        </div>

        <section aria-label="할 일">
          <TodoList items={todos} onCreate={() => onCreate({})} onEdit={onEdit} onSave={onSave} onStudy={onStudy} studying={studying} />
        </section>
      </aside>

      <div className="timeline" ref={scroller} role="region" aria-label="시간표" tabIndex={0}>
        <div className="hours">
          <div className="labels" aria-hidden="true">
            {HOURS.slice(1).map((h) => (
              <span key={h} style={{ top: percent(h * 60) }}>
                {h}
              </span>
            ))}
          </div>
          <div className="track" onClick={createAt}>
            {date === today && <div className="now" style={{ top: percent(nowMin) }} />}
            {layoutDay(items).map(({ item, top, bottom, column, columns }) => (
              <div
                key={item.id}
                className="block"
                data-color={item.color}
                data-done={item.done || undefined}
                data-short={bottom - top < 50 || undefined}
                style={{
                  top: percent(top),
                  height: percent(bottom - top),
                  left: `${(column / columns) * 100}%`,
                  width: `${100 / columns}%`,
                }}
              >
                <button className="block-body" onClick={() => onEdit(item)}>
                  <span className="block-title">{item.title}</span>
                  <time>
                    {formatTime(item.start!)}–{formatTime(item.end!)}
                  </time>
                </button>
                <Check item={item} onSave={onSave} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
