export const COLORS = ["red", "orange", "amber", "lime", "green", "teal", "blue", "violet", "rose", "slate"] as const;
export type Color = (typeof COLORS)[number];

/** Untimed items (start === null) are to-dos; timed items are events. */
export type Item = {
  id: string;
  title: string;
  /** Local calendar day, YYYY-MM-DD */
  date: string;
  /** Last day of an item from Google that spans several days; untimed items only. */
  endDate: string | null;
  /** Minutes from midnight. start and end are both set or both null. */
  start: number | null;
  end: number | null;
  done: boolean;
  color: Color;
  note: string;
  createdAt: string;
};

export function newItem(fields: Partial<Item> & Pick<Item, "date">): Item {
  return {
    id: crypto.randomUUID(),
    title: "",
    endDate: null,
    start: null,
    end: null,
    done: false,
    color: "green",
    note: "",
    createdAt: new Date().toISOString(),
    ...fields,
  };
}

export function compareItems(a: Item, b: Item): number {
  if ((a.start === null) !== (b.start === null)) return a.start === null ? -1 : 1;
  if (a.start !== null && b.start !== null && a.start !== b.start) return a.start - b.start;
  if (a.start === null && a.done !== b.done) return a.done ? 1 : -1;
  return a.createdAt.localeCompare(b.createdAt);
}
