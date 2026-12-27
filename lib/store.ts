import type { SupabaseClient } from "@supabase/supabase-js";
import { fromRow, ROW_COLUMNS, toRow, type Row } from "./rows";
import type { Item } from "./types";

export interface Store {
  /** Items on any day from `from` to `to` */
  list(from: string, to: string): Promise<Item[]>;
  save(item: Item): Promise<void>;
  remove(id: string): Promise<void>;
  /** Calls back when another tab or device changed something. */
  subscribe(onChange: () => void): () => void;
}

const KEY = "study-planner.items";

function readLocal(): Item[] {
  const raw = localStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as Item[]) : [];
}
const writeLocal = (items: Item[]) => localStorage.setItem(KEY, JSON.stringify(items));

export const localStore: Store = {
  async list(from, to) {
    return readLocal().filter((i) => (i.endDate ?? i.date) >= from && i.date <= to);
  },
  async save(item) {
    writeLocal([...readLocal().filter((i) => i.id !== item.id), item]);
  },
  async remove(id) {
    writeLocal(readLocal().filter((i) => i.id !== id));
  },
  subscribe(onChange) {
    const listener = (e: StorageEvent) => {
      if (e.key === KEY || e.key === null) onChange();
    };
    window.addEventListener("storage", listener);
    return () => window.removeEventListener("storage", listener);
  },
};

export function supabaseStore(db: SupabaseClient): Store {
  return {
    async list(from, to) {
      const { data, error } = await db
        .from("items")
        .select(ROW_COLUMNS)
        .or(`date.gte.${from},end_date.gte.${from}`)
        .lte("date", to);
      if (error) throw error;
      return (data as unknown as Row[]).map(fromRow);
    },
    async save(item) {
      const { error } = await db.from("items").upsert(toRow(item));
      if (error) throw error;
    },
    async remove(id) {
      const { error } = await db.from("items").delete().eq("id", id);
      if (error) throw error;
    },
    subscribe(onChange) {
      const channel = db
        .channel(`items-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "items" }, onChange)
        // Changes made before the feed was ready, or while it was down, are not
        // replayed; "system" reports each time it becomes ready.
        .on("system", {}, onChange)
        .subscribe();
      // Phones suspend sockets in the background, so catch up on return.
      const onVisible = () => {
        if (document.visibilityState === "visible") onChange();
      };
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("online", onChange);
      return () => {
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("online", onChange);
        void db.removeChannel(channel);
      };
    },
  };
}

/** Uploads what was written before signing in. Local copies go only once stored. */
export async function moveLocalItemsTo(db: SupabaseClient): Promise<void> {
  const items = readLocal();
  if (!items.length) return;
  const { error } = await db.from("items").upsert(items.map(toRow));
  if (error) throw error;
  const moved = new Set(items.map((i) => i.id));
  writeLocal(readLocal().filter((i) => !moved.has(i.id)));
}
