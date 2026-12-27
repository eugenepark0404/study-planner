import { useEffect } from "react";
import { clock } from "@/lib/timer/calc";
import { useTick, type Timer } from "@/lib/timer/useTimer";

/** The running time, also shown in the browser tab. */
export default function RunningTime({ timer }: { timer: Timer }) {
  const { running, offset } = timer;
  const now = useTick(offset, true);
  const text = running ? clock(now - running.start) : "";
  useEffect(() => {
    document.title = `${text} · 플래너`;
    return () => {
      document.title = "플래너";
    };
  }, [text]);
  return <>{text}</>;
}
