import { useCallback, useEffect, useRef, useState } from "react";
import type { Store } from "./store";
import type { Item } from "./types";

/** Items for a date range, updated on screen first and then stored. */
export function usePlanner(store: Store, from: string, to: string) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState<"load" | "save" | null>(null);
  const writes = useRef({ pending: 0, version: 0 });
  const reload = useRef<() => void>(() => {});

  useEffect(() => {
    let live = true;
    const load = async () => {
      const { version } = writes.current;
      try {
        const next = await store.list(from, to);
        // A read that overlapped a write may be stale; the write reloads when done.
        if (!live || writes.current.pending || writes.current.version !== version) return;
        setItems(next);
        setFailed((f) => (f === "load" ? null : f));
      } catch {
        if (live) setFailed("load");
      }
    };
    reload.current = load;
    void load();
    const unsubscribe = store.subscribe(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [store, from, to]);

  const write = useCallback(async (apply: (items: Item[]) => Item[], run: () => Promise<void>) => {
    writes.current.pending++;
    writes.current.version++;
    setItems((current) => apply(current ?? []));
    setFailed(null);
    try {
      await run();
    } catch {
      setFailed("save");
    } finally {
      writes.current.pending--;
      reload.current();
    }
  }, []);

  const save = useCallback(
    (item: Item) =>
      write(
        (all) => [...all.filter((i) => i.id !== item.id), item],
        () => store.save(item),
      ),
    [store, write],
  );
  const remove = useCallback(
    (id: string) => write((all) => all.filter((i) => i.id !== id), () => store.remove(id)),
    [store, write],
  );
  const dismiss = useCallback(() => setFailed(null), []);

  return { items, failed, save, remove, dismiss };
}
