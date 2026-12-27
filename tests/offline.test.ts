import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, localDay } from "@/lib/dates";
import { forgetOffline, offlineStore } from "@/lib/offline";
import type { Store } from "@/lib/store";
import { newItem, type Item } from "@/lib/types";

const today = localDay(new Date());
const [from, to] = [addDays(today, -10), addDays(today, 10)];
let db: Map<string, Item>;
let online: boolean;
let refuse: string | null;
const remote: Store = {
  list: async (a, b) => {
    if (!online) throw { message: "TypeError: Failed to fetch", code: "" };
    return [...db.values()].filter((i) => i.date >= a && i.date <= b);
  },
  save: async (i) => {
    if (!online) throw { message: "TypeError: Failed to fetch", code: "" };
    if (i.title === refuse) throw { code: "23514" };
    db.set(i.id, i);
  },
  remove: async (id) => {
    if (!online) throw { message: "TypeError: Failed to fetch", code: "" };
    db.delete(id);
  },
  subscribe: () => () => {},
};
const titles = (items: Item[]) => items.map((i) => i.title).sort();

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  vi.stubGlobal("navigator", { get onLine() { return online; } });
  db = new Map();
  online = true;
  refuse = null;
});

describe("offline store", () => {
  it("takes changes without a connection and stores them later, also after a restart", async () => {
    const [a, b] = [newItem({ date: today, title: "a" }), newItem({ date: today, title: "b" })];
    db.set(a.id, a).set(b.id, b);
    const stored = vi.fn();
    let store = offlineStore(remote, "u", stored);
    await store.list(from, to);
    await vi.waitFor(() => expect(localStorage.getItem("study-planner.offline.u")).toContain('"from":"'));

    online = false;
    await store.save({ ...a, title: "a2" });
    await store.remove(b.id);
    await store.save(newItem({ date: today, title: "c" }));
    expect(titles(await store.list(from, to))).toEqual(["a2", "c"]);
    expect(titles([...db.values()])).toEqual(["a", "b"]);
    expect(stored).not.toHaveBeenCalled();

    store = offlineStore(remote, "u", stored);
    expect(titles(await store.list(from, to))).toEqual(["a2", "c"]);
    online = true;
    expect(titles(await store.list(from, to))).toEqual(["a2", "c"]);
    expect(titles([...db.values()])).toEqual(["a2", "c"]);
    expect(stored).toHaveBeenCalledTimes(1);
  });

  it("does not invent an empty calendar for days it never loaded", async () => {
    const store = offlineStore(remote, "u", () => {});
    online = false;
    await expect(store.list(from, to)).rejects.toBeTruthy();
  });

  it("reports a refused change once and still sends the others", async () => {
    const store = offlineStore(remote, "u", () => {});
    await store.list(from, to);
    online = false;
    refuse = "bad";
    await store.save(newItem({ date: today, title: "bad" }));
    await store.save(newItem({ date: today, title: "good" }));
    online = true;
    await expect(store.save(newItem({ date: today, title: "next" }))).rejects.toMatchObject({ code: "23514" });
    expect(titles([...db.values()])).toEqual(["good", "next"]);
    expect(titles(await store.list(from, to))).toEqual(["good", "next"]);
  });

  it("keeps unsent changes when signing out, but nothing else", async () => {
    const store = offlineStore(remote, "u", () => {});
    db.set("x", newItem({ id: "x", date: today, title: "x" }));
    await store.list(from, to);
    forgetOffline("u");
    expect(localStorage.getItem("study-planner.offline.u")).toBeNull();
    online = false;
    await store.save(newItem({ date: today, title: "later" }));
    forgetOffline("u");
    online = true;
    expect(titles(await offlineStore(remote, "u", () => {}).list(from, to))).toEqual(["later", "x"]);
  });
});
