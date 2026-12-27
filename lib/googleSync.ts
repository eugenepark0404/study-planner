import type { SupabaseClient } from "@supabase/supabase-js";

export async function callGoogle<T>(db: SupabaseClient, method: string, path: string, keepalive = false): Promise<T> {
  const { data } = await db.auth.getSession();
  const res = await fetch(`/api/google/${path}`, {
    method,
    keepalive,
    headers: { authorization: `Bearer ${data.session?.access_token ?? ""}` },
  });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json();
}

/** Asks the server to sync: soon after an edit, on return to the app, and now and then. */
export function googleSync(db: SupabaseClient) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let off = false;

  const run = async (keepalive = false) => {
    clearTimeout(timer);
    timer = undefined;
    try {
      const { state, more } = await callGoogle<{ state: string; more?: boolean }>(db, "POST", "sync", keepalive);
      off = state === "off" || state === "expired";
      if (state === "busy" || more) request(3000);
    } catch {
      // Edits stay marked in the database, so the next run picks them up.
    }
  };
  const request = (delay = 1500) => {
    if (off) return;
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  };

  return {
    request,
    start() {
      off = false;
      void run();
      const every = setInterval(() => {
        if (document.visibilityState === "visible") request(0);
      }, 120_000);
      const onVisibility = () => {
        if (document.visibilityState === "visible") request(0);
        else if (timer) void run(true);
      };
      // Coming back from a calendar in another window next to this one.
      const onFocus = () => request(0);
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("focus", onFocus);
      return () => {
        clearInterval(every);
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("focus", onFocus);
      };
    },
  };
}
