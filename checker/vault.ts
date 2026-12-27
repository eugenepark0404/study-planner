import { spawnSync } from "node:child_process";
import { join } from "node:path";

const TARGET = process.env.CHECKER_TARGET ?? "study-planner/blackboard";
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const text = (s: string) => Buffer.from(s, "base64").toString("utf8");

function run(args: string[], input = "") {
  const { status, stdout } = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(import.meta.dirname, "vault.ps1"), ...args],
    { input, encoding: "utf8", windowsHide: true, maxBuffer: 1 << 24 },
  );
  // The output can hold a secret, so it is never put in an error message.
  if (status === 4) return "";
  if (status !== 0 && status !== 3) throw new Error(`vault ${args[1]} ${status}`);
  return status === 0 ? stdout.trim() : null;
}

/** Opens Windows' own sign-in window, twice to catch typing mistakes. */
export function askLogin(): "saved" | "closed" | "different" {
  const out = run(["-Do", "ask", "-Target", TARGET]);
  return out === null ? "closed" : out === "ok" ? "saved" : "different";
}

export function readLogin(): { user: string; password: string } | null {
  const out = run(["-Do", "get", "-Target", TARGET]);
  if (!out) return null;
  const [user, password] = out.split(" ").map(text);
  return { user, password };
}
export const protect = (value: string) => run(["-Do", "protect"], b64(value))!;
export const unprotect = (value: string) => text(run(["-Do", "unprotect"], value)!);
