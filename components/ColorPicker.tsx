import { COLORS, type Color } from "@/lib/types";

const NAMES: Record<Color, string> = {
  red: "빨강", orange: "주황", amber: "노랑", lime: "연두", green: "초록", teal: "청록", blue: "파랑", violet: "보라", rose: "분홍", slate: "회색",
};

export default function ColorPicker({ value }: { value: Color }) {
  return (
    <fieldset className="colors">
      <legend className="sr-only">색</legend>
      {COLORS.map((c) => (
        <label key={c} data-color={c}>
          <input type="radio" name="color" value={c} defaultChecked={c === value} aria-label={NAMES[c]} />
        </label>
      ))}
    </fieldset>
  );
}
