import { useState } from "react";
import type { Subject } from "@/lib/timer/calc";
import type { Timer } from "@/lib/timer/useTimer";
import Sheet, { closeSheet } from "./Sheet";
import SubjectDialog from "./SubjectDialog";

type Props = { timer: Timer; onClose: () => void; onAdded: (id: string) => void };

/** The items prepared for the timer. */
export default function TimerItems({ timer, onClose, onAdded }: Props) {
  const [form, setForm] = useState<Subject | "new" | null>(null);
  return (
    <>
      <Sheet label="타이머 설정" onClose={onClose}>
        <div className="settings-body">
          <h2>타이머 설정</h2>
          <ul className="items">
            {timer.subjects
              .filter((s) => !s.archived)
              .map((s) => (
                <li key={s.id}>
                  <button data-color={s.color} onClick={() => setForm(s)}>
                    <i />
                    <span>{s.name}</span>
                  </button>
                </li>
              ))}
          </ul>
          <div className="actions">
            <button className="quiet" onClick={(e) => closeSheet(e.currentTarget)}>
              닫기
            </button>
            <button className="primary" onClick={() => setForm("new")}>
              항목 추가
            </button>
          </div>
        </div>
      </Sheet>
      {form && (
        <SubjectDialog
          subject={form === "new" ? null : form}
          onClose={() => setForm(null)}
          onSave={(s) => {
            void timer.saveSubject(s).then(() => {
              if (form === "new") onAdded(s.id);
            });
          }}
        />
      )}
    </>
  );
}
