import type { ReactNode } from "react";
import type { Choice } from "@/lib/timer/useChoice";
import type { Timer } from "@/lib/timer/useTimer";
import type { Item } from "@/lib/types";
import TimerCard from "./TimerCard";
import TodayStats from "./TodayStats";
import TodoList from "./TodoList";

type Props = {
  timer?: Timer;
  choice: Choice;
  today: string;
  /** What is planned for today */
  items: Item[];
  /** The month, with its heading */
  children: ReactNode;
  onCreate: () => void;
  onEdit: (item: Item) => void;
  onSave: (item: Item) => void;
  onStats: () => void;
};

/** Everything for the day on one screen, for the computer. */
export default function Home({ timer, choice, today, items, children, onCreate, onEdit, onSave, onStats }: Props) {
  const sorted = [...items.filter((i) => i.start !== null), ...items.filter((i) => i.start === null)];
  return (
    <main className="home">
      <div className="side">
        {timer && <TimerCard timer={timer} choice={choice} />}
        <section className="card plan" aria-label="오늘 할 일">
          <header>
            <h2>오늘 할 일</h2>
          </header>
          <TodoList
            items={sorted}
            onCreate={onCreate}
            onEdit={onEdit}
            onSave={onSave}
            onStudy={timer && ((item) => timer.running?.itemId !== item.id && choice.begin(item))}
            studying={timer?.running?.itemId}
          />
        </section>
      </div>
      <div className="wide">
        {timer && <TodayStats timer={timer} today={today} onOpen={onStats} />}
        {children}
      </div>
    </main>
  );
}
