import { useEffect, useRef, useState } from "react";
import { dayTitle, formatTime, WEEKDAYS, weekday } from "@/lib/dates";
import type { Item } from "@/lib/types";

type Props = {
  days: string[];
  date: string;
  today: string;
  byDay: Map<string, Item[]>;
  onPick: (day: string) => void;
  onEdit: (item: Item) => void;
};

/** How many items fit in a day's cell: its height without the date, over the height of one item. */
function useFit(weeks: number) {
  const cells = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = cells.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { cells, fit: Math.max(1, Math.floor((height / weeks - 37) / 24)) };
}

export default function MonthView({ days, date, today, byDay, onPick, onEdit }: Props) {
  const { cells, fit } = useFit(days.length / 7);
  return (
    <section className="month" aria-label="월간 캘린더">
      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS.map((w, i) => (
          <span key={w} data-weekday={i}>
            {w}
          </span>
        ))}
      </div>
      <div className="cells" ref={cells}>
        {days.map((day) => {
          const items = byDay.get(day) ?? [];
          const shown = items.slice(0, fit);
          return (
            <div key={day} className="cell" data-outside={day.slice(0, 7) !== date.slice(0, 7) || undefined}>
              <button
                className="cell-day"
                data-weekday={weekday(day)}
                aria-label={items.length ? `${dayTitle(day)}, ${items.length}개` : dayTitle(day)}
                aria-current={day === today ? "date" : undefined}
                onClick={() => onPick(day)}
              >
                <span>{Number(day.slice(8))}</span>
              </button>
              {shown.map((item) => (
                <button
                  key={item.id}
                  className="chip"
                  data-color={item.color}
                  data-done={item.done || undefined}
                  data-timed={item.start !== null || undefined}
                  onClick={() => onEdit(item)}
                >
                  {item.start !== null && <time>{formatTime(item.start)}</time>}
                  <span>{item.title}</span>
                </button>
              ))}
              {items.length > shown.length && <span className="more">+{items.length - shown.length}</span>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
