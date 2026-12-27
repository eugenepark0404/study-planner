import type { ReactNode } from "react";
import type { Choice } from "@/lib/timer/useChoice";
import type { Timer } from "@/lib/timer/useTimer";
import TimerCard from "./TimerCard";

/** The phone's main screen: plans are read in the phone's own calendar, which Google keeps in step. */
export default function Phone({ timer, choice, children }: { timer: Timer; choice: Choice; children: ReactNode }) {
  return (
    <main className="phone">
      <TimerCard timer={timer} choice={choice} />
      {children}
    </main>
  );
}
