import { useEffect } from "react";

/** Loads a new version of the site when the page comes back into view. The app can keep a page open for days. */
export function useFreshBuild() {
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { build } = await res.json();
        // Not in the middle of typing something.
        if (res.ok && build && build !== process.env.BUILD && !document.querySelector("dialog[open]")) window.location.reload();
      } catch {}
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
}
