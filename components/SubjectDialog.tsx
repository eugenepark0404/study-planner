import type { Subject } from "@/lib/timer/calc";
import type { Color } from "@/lib/types";
import ColorPicker from "./ColorPicker";
import Sheet, { closeSheet } from "./Sheet";

type Props = { subject: Subject | null; onClose: () => void; onSave: (s: Subject) => void };

export default function SubjectDialog({ subject, onClose, onSave }: Props) {
  return (
    <Sheet label={subject ? "항목 수정" : "항목 추가"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const name = String(form.get("name")).trim();
          if (!name) return;
          onSave({
            id: subject?.id ?? crypto.randomUUID(),
            name,
            color: form.get("color") as Color,
            archived: false,
          });
          closeSheet(e.currentTarget);
        }}
      >
        <input
          className="sheet-title"
          name="name"
          aria-label="항목 이름"
          placeholder="항목 이름"
          defaultValue={subject?.name}
          maxLength={40}
          autoComplete="off"
          autoFocus={!subject}
        />
        <ColorPicker value={subject?.color ?? "green"} />
        <div className="actions">
          {subject && (
            <button
              type="button"
              className="danger"
              onClick={(e) => {
                onSave({ ...subject, archived: true });
                closeSheet(e.currentTarget);
              }}
            >
              삭제
            </button>
          )}
          <button type="button" className="quiet" onClick={(e) => closeSheet(e.currentTarget)}>
            취소
          </button>
          <button className="primary">저장</button>
        </div>
      </form>
    </Sheet>
  );
}
