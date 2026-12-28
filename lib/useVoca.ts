import type { SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { localDay } from "./dates";
import { answer, merge, setClue, unsent, type Progress } from "./voca";

const KEY = "voca-progress";
function stored(): Progress {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

/** Progress is kept on this device and shared through the server whenever there is a connection. */
export function useVoca(db: SupabaseClient) {
  const [progress, setProgress] = useState(stored);
  const current = useRef(progress);
  const line = useRef<Promise<void>>(Promise.resolve());
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);

  const keep = useCallback((next: Progress) => {
    current.current = next;
    setProgress(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
  }, []);

  const sync = useCallback(
    (all: boolean) => {
      // One at a time. What fails stays unsent and goes with the next one.
      line.current = line.current
        .then(async () => {
          const changes = unsent(current.current);
          if (!all && !Object.keys(changes).length) return;
          const { data } = await db.auth.getSession();
          const res = await fetch("/api/voca/progress", {
            method: "POST",
            headers: { authorization: `Bearer ${data.session?.access_token ?? ""}`, "content-type": "application/json" },
            body: JSON.stringify({ changes, all }),
          });
          if (res.ok) keep(merge(current.current, changes, (await res.json()).all));
        })
        .catch(() => {});
    },
    [db, keep],
  );

  useEffect(() => {
    const visible = () => {
      clearTimeout(wait.current);
      // Leaving sends what is waiting; coming back also fetches.
      sync(document.visibilityState === "visible");
    };
    const online = () => sync(true);
    sync(true);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", online);
    return () => {
      clearTimeout(wait.current);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", online);
    };
  }, [sync]);

  const change = (next: Progress) => {
    keep(next);
    clearTimeout(wait.current);
    wait.current = setTimeout(() => sync(false), 1500);
  };
  const judge = (id: string, known: boolean) => change(answer(current.current, id, known, localDay(new Date()), Date.now()));
  const clue = (id: string, text: string) => change(setClue(current.current, id, text, Date.now()));
  return { progress, judge, clue };
}
