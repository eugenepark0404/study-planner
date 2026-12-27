import { formatTime } from "@/lib/dates";
import type { Item } from "@/lib/types";

type Props = {
  items: Item[];
  onCreate: () => void;
  onEdit: (item: Item) => void;
  onSave: (item: Item) => void;
  /** Missing when there is no timer */
  onStudy?: (item: Item) => void;
  studying?: string | null;
};

export default function TodoList({ items, onCreate, onEdit, onSave, onStudy, studying }: Props) {
  return (
    <>
      <ul className="todos">
        {items.map((item) => (
          <li key={item.id} data-color={item.color} data-done={item.done || undefined}>
            <Check item={item} onSave={onSave} />
            <button className="todo-title" onClick={() => onEdit(item)}>
              {item.start !== null && <time>{formatTime(item.start)}</time>}
              {item.title}
            </button>
            {onStudy && !item.done && (
              <button className="play" aria-label={`${item.title} 공부 시작`} aria-pressed={studying === item.id} onClick={() => onStudy(item)}>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M7 5l8 5-8 5z" />
                </svg>
              </button>
            )}
          </li>
        ))}
      </ul>
      <button className="add-todo" onClick={onCreate}>
        할 일 추가
      </button>
    </>
  );
}

export function Check({ item, onSave }: { item: Item; onSave: (item: Item) => void }) {
  return (
    <input
      type="checkbox"
      className="check"
      aria-label={`${item.title} 완료`}
      checked={item.done}
      onChange={(e) => onSave({ ...item, done: e.target.checked })}
    />
  );
}
