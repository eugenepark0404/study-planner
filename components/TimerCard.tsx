import { useState } from "react";
import type { Choice } from "@/lib/timer/useChoice";
import type { Timer } from "@/lib/timer/useTimer";
import RunningTime from "./RunningTime";
import TimerItems from "./TimerItems";

export default function TimerCard({ timer, choice }: { timer: Timer; choice: Choice }) {
  const { running, subjects, busy } = timer;
  const { chosen, choose, begin } = choice;
  const [settings, setSettings] = useState(false);
  const visible = subjects.filter((s) => !s.archived || s.id === running?.subjectId);

  return (
    <section className="card watch" aria-label="타이머">
      <header>
        <h2>타이머</h2>
        <button className="quiet" onClick={() => setSettings(true)}>
          타이머 설정
        </button>
      </header>
      <div className="digits" role="timer">
        {running ? <RunningTime timer={timer} /> : "00:00"}
      </div>
      {running?.title && <p className="task">{running.title}</p>}
      {visible.length > 0 && (
        <div className="subjects" role="group" aria-label="항목">
          {visible.map((s) => (
            <button key={s.id} data-color={s.color} aria-pressed={s.id === chosen?.id} disabled={busy} onClick={() => choose(s.id === chosen?.id ? null : s.id)}>
              <i />
              {s.name}
            </button>
          ))}
        </div>
      )}
      {running ? (
        <button className="go stop" disabled={busy} onClick={() => void timer.stop()}>
          멈추기
        </button>
      ) : (
        <button className="go" disabled={busy || !timer.ready} onClick={() => begin()}>
          시작
        </button>
      )}
      {settings && <TimerItems timer={timer} onClose={() => setSettings(false)} onAdded={(id) => !running && choose(id)} />}
    </section>
  );
}
