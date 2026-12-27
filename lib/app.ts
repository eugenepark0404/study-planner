import type { SupabaseClient } from "@supabase/supabase-js";

// The Android app shows this site in a web view and adds a message channel.
type Bridge = { postMessage(message: string): void; onmessage: ((e: MessageEvent<string>) => void) | null };
type Hello = { secret: string; token: string | null; notifications: boolean; lock?: boolean };

const bridge = typeof window === "undefined" ? undefined : (window as { PlannerApp?: Bridge }).PlannerApp;
export const inApp = bridge !== undefined;

/** Google refuses to sign people in inside an app, so that happens in the browser, which then returns to the app. */
export const signInReturn = () => (inApp ? `${window.location.origin}/app` : window.location.origin);

const tell = (type: "hello" | "ready" | "sync" | "bye" | "settings" | "lock") => bridge?.postMessage(JSON.stringify({ type }));

export type AppState = { notifications: boolean; lock?: boolean };
let state: AppState | null = null;
let secret = "";
const listeners = new Set<() => void>();
export const appState = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};
const setState = (next: AppState | null) => {
  state = next;
  listeners.forEach((l) => l());
};

/** Registers this phone, again whenever the app reports a new state. */
export function connectApp(db: SupabaseClient): () => void {
  if (!bridge) return () => {};
  const register = async (hello: Hello) => {
    secret = hello.secret;
    const { data } = await db.auth.getSession();
    const res = await fetch("/api/device", {
      method: "POST",
      headers: { authorization: `Bearer ${data.session?.access_token ?? ""}`, "content-type": "application/json" },
      body: JSON.stringify({ secret, token: hello.token }),
    });
    if (!res.ok) return;
    setState({ notifications: hello.notifications, lock: hello.lock });
    tell("ready");
  };
  bridge.onmessage = (e) => void register(JSON.parse(e.data)).catch(() => {});
  const hello = () => tell("hello");
  hello();
  window.addEventListener("online", hello);
  return () => {
    window.removeEventListener("online", hello);
    bridge.onmessage = null;
  };
}

export const openNotificationSettings = () => tell("settings");
export const openLockSettings = () => tell("lock");

/** Before signing out: no more notifications on this phone. */
export async function leaveApp(): Promise<void> {
  if (!inApp) return;
  if (secret) await fetch("/api/device", { method: "DELETE", headers: { authorization: `Device ${secret}` } }).catch(() => {});
  setState(null);
  tell("bye");
}

/** After the timer started or stopped: this phone locks or unlocks its apps now, the others through a push. */
export async function timerChanged(db: SupabaseClient): Promise<void> {
  tell("sync");
  const { data } = await db.auth.getSession();
  if (!data.session) return;
  await fetch("/api/push?urgent=true", {
    method: "POST",
    keepalive: true,
    headers: { authorization: `Bearer ${data.session.access_token}` },
  }).catch(() => {});
}
