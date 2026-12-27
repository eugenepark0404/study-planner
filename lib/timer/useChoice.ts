import { useState } from "react";
import type { Item } from "../types";
import type { Timer } from "./useTimer";

const KEY = "study-planner.timer";

function stored(): string | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}").subjectId ?? null;
  } catch {
    return null;
  }
}

/** The item the timer starts with, remembered on this computer. */
export function useChoice(timer: Timer | undefined) {
  const [picked, setPicked] = useState(stored);
  const running = timer?.running;
  const chosen = timer?.subjects.find((s) => s.id === (running ? running.subjectId : picked) && (running || !s.archived)) ?? null;
  return {
    chosen,
    choose(id: string | null) {
      setPicked(id);
      localStorage.setItem(KEY, JSON.stringify({ subjectId: id }));
      if (running) void timer?.setSubject(running.id, id);
    },
    /** Without a to-do, just the chosen item. */
    begin(item?: Item) {
      void timer?.start({
        // A to-do without a chosen item keeps the one it was last studied under.
        ...((chosen || !item) && { subjectId: chosen?.id ?? null }),
        ...(item && { itemId: item.id, title: item.title }),
      });
    },
  };
}
export type Choice = ReturnType<typeof useChoice>;
