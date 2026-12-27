import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session, Subject } from "./calc";
import type { StartOptions, TimerStore } from "./store";

type State = { subjects: Subject[]; running: Session | null; offset: number };

export function useTimer(store: TimerStore) {
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState<"load" | "save" | null>(null);
  const [busy, setBusy] = useState(false);
  /** Goes up whenever records may have changed. */
  const [version, setVersion] = useState(0);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const next = await store.load();
      if (mine !== latest.current) return;
      setState(next);
      setVersion((v) => v + 1);
      setFailed((f) => (f === "load" ? null : f));
    } catch {
      // Without a connection this is expected; it loads once back online.
      if (mine === latest.current && navigator.onLine) setFailed((f) => f ?? "load");
    }
  }, [store]);

  useEffect(() => {
    const requests = latest;
    const first = setTimeout(reload, 0);
    const unsubscribe = store.subscribe(reload);
    return () => {
      clearTimeout(first);
      requests.current++;
      unsubscribe();
    };
  }, [store, reload]);

  const act = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setFailed(null);
      try {
        await action();
      } catch {
        setFailed("save");
      }
      await reload();
      setBusy(false);
    },
    [reload],
  );

  const running = state?.running ?? null;
  const offset = state?.offset ?? 0;

  return useMemo(
    () => ({
      ready: state !== null,
      subjects: state?.subjects ?? [],
      running,
      offset,
      version,
      busy,
      failed,
      dismiss: () => setFailed(null),
      start: (options: StartOptions) => act(() => store.start(options)),
      stop: () => act(store.stop),
      setSubject: (id: string, subjectId: string | null) => act(() => store.setSubject(id, subjectId)),
      save: (s: Session & { end: number }) => act(() => store.save(s)),
      remove: (id: string) => act(() => store.remove(id)),
      saveSubject: (s: Subject) => act(() => store.saveSubject(s)),
      sessions: store.sessions,
    }),
    [state, running, offset, version, busy, failed, act, store],
  );
}
export type Timer = ReturnType<typeof useTimer>;

/** Records overlapping a time range, kept up to date. */
export function useSessions(timer: Timer, from: number, to: number): Session[] | null {
  const { sessions, version } = timer;
  const [result, setResult] = useState<{ from: number; to: number; list: Session[] } | null>(null);
  useEffect(() => {
    let live = true;
    sessions(from, to).then(
      (list) => live && setResult({ from, to, list }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [sessions, version, from, to]);
  return result && result.from === from && result.to === to ? result.list : null;
}

/** The server's current time, refreshed while `active`. */
export function useTick(offset: number, active: boolean, every = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, every);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active, every]);
  return now + offset;
}
