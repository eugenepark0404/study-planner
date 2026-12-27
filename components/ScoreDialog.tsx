import { useState } from "react";
import type { Score } from "@/lib/scores";
import Sheet, { closeSheet } from "./Sheet";

const FIELDS = [["score", "내 점수"], ["average", "평균"], ["deviation", "표준편차"], ["median", "중앙값"]] as const;

/** `item` is null for a new one. Saving null deletes. */
type Props = { item: Score | null; onClose: () => void; onSave: (item: Score | null) => Promise<void> };

export default function ScoreDialog({ item, onClose, onSave }: Props) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const save = async (inside: Element, value: Score | null) => {
    setBusy(true);
    setProblem("");
    try {
      await onSave(value);
      closeSheet(inside);
    } catch {
      setProblem("저장하지 못했어요. 연결을 확인해 주세요.");
      setBusy(false);
    }
  };
  return (
    <Sheet label={item ? "점수 수정" : "점수 추가"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const figure = (name: string) => {
            const value = String(form.get(name)).trim().replace(",", ".");
            return value ? Number(value) : null;
          };
          const next = { title: String(form.get("title")).trim(), score: figure("score"), average: figure("average"), deviation: figure("deviation"), median: figure("median") };
          if (!next.title) setProblem("이름을 입력해 주세요.");
          else if (next.score === null && next.average === null) setProblem("내 점수나 평균을 입력해 주세요.");
          else void save(e.currentTarget, next);
        }}
      >
        <input className="sheet-title" name="title" aria-label="이름" placeholder="중간고사" defaultValue={item?.title} maxLength={300} autoComplete="off" required autoFocus={!item} />
        <div className="figures">
          {FIELDS.map(([name, label]) => (
            <label className="field" key={name}>
              {label}
              <input name={name} inputMode="decimal" pattern="\s*\d{1,5}([.,]\d+)?\s*" title="숫자" defaultValue={item?.[name] ?? ""} autoComplete="off" />
            </label>
          ))}
        </div>
        {problem && <p role="alert">{problem}</p>}
        <div className="actions">
          {item && (
            <button type="button" className="danger" disabled={busy} onClick={(e) => void save(e.currentTarget, null)}>
              삭제
            </button>
          )}
          <button type="button" className="quiet" onClick={(e) => closeSheet(e.currentTarget)}>
            취소
          </button>
          <button className="primary" disabled={busy}>
            저장
          </button>
        </div>
      </form>
    </Sheet>
  );
}
