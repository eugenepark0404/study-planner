import type { Item } from "./types";

/** An item as the database stores it. */
export type Row = {
  id: string;
  title: string;
  date: string;
  end_date: string | null;
  start_min: number | null;
  end_min: number | null;
  done: boolean;
  color: Item["color"];
  note: string;
  created_at: string;
};
export const ROW_COLUMNS = "id,title,date,end_date,start_min,end_min,done,color,note,created_at";

export const toRow = (i: Item): Row => ({
  id: i.id,
  title: i.title,
  date: i.date,
  end_date: i.endDate ?? null,
  start_min: i.start,
  end_min: i.end,
  done: i.done,
  color: i.color,
  note: i.note,
  created_at: i.createdAt,
});
export const fromRow = (r: Row): Item => ({
  id: r.id,
  title: r.title,
  date: r.date,
  endDate: r.end_date,
  start: r.start_min,
  end: r.end_min,
  done: r.done,
  color: r.color,
  note: r.note,
  createdAt: r.created_at,
});
