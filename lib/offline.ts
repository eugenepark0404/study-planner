import { addDays, localDay } from "./dates";
import type { Store } from "./store";
import type { Item } from "./types";

type Cache = {
  /** Days known in full; null until the first load. */
  from: string | null;
  to: string | null;
  items: Item[];
  /** Changes not stored yet: the item, or null for a deletion. */
  queue: Record<string, Item | null>;
};
const EMPTY: Cache = { from: null, to: null, items: [], queue: {} };
const PREFIX = "study-planner.offline.";

const inRange = (i: Item, from: string, to: string) => (i.endDate ?? i.date) >= from && i.date <= to;

/** The database understood the change and refused it, so sending it again cannot help. */
const refused = (e: unknown) => /^(22|23)/.test((e as { code?: string } | null)?.code ?? "");

/** Keeps a copy on this device, so the planner opens and takes changes without a connection. */
export function offlineStore(remote: Store, userId: string, onStored: (items: (Item | null)[]) => void): Store {
  const key = PREFIX + userId;
  const read = (): Cache => {
    try {
      return { ...EMPTY, ...JSON.parse(localStorage.getItem(key) ?? "{}") };
    } catch {
      return EMPTY;
    }
  };
  const write = (change: (cache: Cache) => Cache) => {
    try {
      localStorage.setItem(key, JSON.stringify(change(read())));
      return true;
    } catch {
      return false; // Storage is full or blocked.
    }
  };
  const overlay = ({ items, queue }: Cache) => [
    ...items.filter((i) => !(i.id in queue)),
    ...Object.values(queue).filter((i) => i !== null),
  ];

  // One at a time, so an older change never lands on top of a newer one.
  let sending: Promise<void> = Promise.resolve();
  const flush = () => (sending = sending.then(send, send));
  async function send() {
    const stored: (Item | null)[] = [];
    let problem: unknown;
    for (const [id, item] of Object.entries(read().queue)) {
      let rejected = false;
      try {
        await (item ? remote.save(item) : remote.remove(id));
        stored.push(item);
      } catch (e) {
        if (!refused(e)) break;
        rejected = true;
        problem = e;
      }
      write((cache) => {
        const queue = { ...cache.queue };
        // Changed again while it was being sent: keep the newer change.
        if (JSON.stringify(queue[id]) === JSON.stringify(item)) delete queue[id];
        if (rejected) return { ...cache, queue };
        const items = cache.items.filter((i) => i.id !== id);
        return { ...cache, queue, items: item ? [...items, item] : items };
      });
    }
    if (stored.length) onStored(stored);
    if (problem) throw problem;
  }

  const change = async (id: string, item: Item | null) => {
    if (!write((cache) => ({ ...cache, queue: { ...cache.queue, [id]: item } }))) {
      await (item ? remote.save(item) : remote.remove(id));
      onStored([item]);
      return;
    }
    if (navigator.onLine) await flush();
  };

  const fromCache = (from: string, to: string) => {
    const cache = read();
    return cache.from && cache.to && cache.from <= from && to <= cache.to
      ? overlay(cache).filter((i) => inRange(i, from, to))
      : null;
  };

  let filled = false;
  async function fill() {
    filled = true;
    const today = localDay(new Date());
    const [from, to] = [addDays(today, -100), addDays(today, 200)];
    try {
      const items = await remote.list(from, to);
      write((cache) => ({ ...cache, from, to, items }));
    } catch {
      filled = false;
    }
  }

  return {
    async list(from, to) {
      const saved = fromCache(from, to);
      if (!navigator.onLine && saved) return saved;
      await flush().catch(() => {});
      try {
        const items = await remote.list(from, to);
        write((cache) => ({ ...cache, items: [...cache.items.filter((i) => !inRange(i, from, to)), ...items] }));
        if (!filled) void fill();
        return overlay({ ...read(), items }).filter((i) => inRange(i, from, to));
      } catch (e) {
        const latest = fromCache(from, to);
        if (latest) return latest;
        throw e;
      }
    },
    save: (item) => change(item.id, item),
    remove: (id) => change(id, null),
    subscribe: (onChange) => remote.subscribe(onChange),
  };
}

/** On signing out. Changes still waiting to be stored are kept for the next sign-in. */
export function forgetOffline(userId: string) {
  const key = PREFIX + userId;
  const { queue } = { ...EMPTY, ...JSON.parse(localStorage.getItem(key) ?? "{}") } as Cache;
  if (Object.keys(queue).length) localStorage.setItem(key, JSON.stringify({ ...EMPTY, queue }));
  else localStorage.removeItem(key);
}
