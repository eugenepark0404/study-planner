import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

/** Reads from this site's server, again every minute and whenever the page comes back into view. */
export function useServer<T>(db: SupabaseClient, path: string): { data?: T; failed: boolean; setData: (data: T) => void } {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const load = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const { data: auth } = await db.auth.getSession();
        const res = await fetch(path, { headers: { authorization: `Bearer ${auth.session?.access_token ?? ""}` } });
        if (!res.ok) throw new Error(`${path} ${res.status}`);
        const next = await res.json();
        if (!live) return;
        setData(next);
        setFailed(false);
      } catch {
        if (live) setFailed(true);
      }
    };
    void load();
    const timer = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [db, path]);
  return { data, failed, setData };
}
