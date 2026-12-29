import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Why the last trip to a sign-in page failed. Read before the client tidies the address. */
export const authError = (() => {
  if (typeof window === "undefined") return null;
  const { hash, search } = window.location;
  const params = [new URLSearchParams(hash.slice(1)), new URLSearchParams(search)].find((p) => p.has("error"));
  return params ? (params.get("error_code") ?? params.get("error")) : null;
})();

/** Sent when the database refuses this browser because its stored sign-in is gone, as after clearing site data. */
export const SIGN_IN_LOST = "planner-sign-in-lost";
const watched: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (response.status === 401 && typeof window !== "undefined" && !storedUserId()) window.dispatchEvent(new Event(SIGN_IN_LOST));
  return response;
};

/** null until the project is connected; the planner then keeps data in this browser. */
export const supabase = url && key ? createClient(url, key, { global: { fetch: watched } }) : null;

/** Who was signed in here last. Known at once, even when the session cannot be renewed offline. */
export function storedUserId(): string | null {
  if (!url) return null;
  try {
    // The client's own default key.
    const session = JSON.parse(localStorage.getItem(`sb-${new URL(url).hostname.split(".")[0]}-auth-token`) ?? "null");
    return session?.refresh_token ? (session.user?.id ?? null) : null;
  } catch {
    return null;
  }
}
