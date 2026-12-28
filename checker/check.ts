// Looks for news on Blackboard and tells the planner. Run by the Windows task scheduler.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { courses, LoginRefused, read, signIn, whoAmI } from "./blackboard.ts";
import { Browser } from "./browser.ts";
import { compare, FOLDER, load, store, type News, type State } from "./state.ts";
import { protect, readLogin, unprotect } from "./vault.ts";

const settings = join(import.meta.dirname, "..", ".env.local");
const PLANNER = process.env.CHECKER_PLANNER ?? (existsSync(settings) ? parseEnv(readFileSync(settings, "utf8")).SITE_URL : undefined);
const MAX_ATTEMPTS = 3;
const RETRY = Number(process.env.CHECKER_RETRY ?? 20_000);

export function log(message: string) {
  mkdirSync(FOLDER, { recursive: true });
  const file = join(FOLDER, "blackboard.log");
  if (existsSync(file) && statSync(file).size > 500_000) renameSync(file, `${file}.old`);
  appendFileSync(file, `${new Date().toLocaleString("sv")} ${message}\n`);
}

async function report(state: State, body: object, method = "POST"): Promise<{ retry?: boolean }> {
  if (!PLANNER) throw new Error("no SITE_URL in .env.local");
  const res = await fetch(`${PLANNER}/api/blackboard`, {
    method,
    headers: { authorization: `Checker ${unprotect(state.secret!)}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`planner ${res.status}`);
  return res.json();
}

/** A signed-in browser. Uses the last session while it lasts, to sign in as rarely as possible. */
async function session(state: State): Promise<{ browser: Browser; userId: string }> {
  if (state.session) {
    const browser = new Browser(JSON.parse(unprotect(state.session)));
    const userId = await whoAmI(browser);
    if (userId) {
      state.attempts = 0;
      return { browser, userId };
    }
  }
  const login = readLogin();
  if (!login) throw new LoginRefused("no saved password");
  if (state.attempts >= MAX_ATTEMPTS) throw new LoginRefused("too many unclear sign-ins");
  const browser = new Browser();
  await signIn(browser, login.user, login.password, () => {
    // Counted before the password leaves, so a crash cannot lead to endless tries.
    state.attempts++;
    store(state);
  });
  const userId = (await whoAmI(browser))!;
  state.attempts = 0;
  log("signed in");
  return { browser, userId };
}

export type Result = { courses: number; items: number; news: News[] };

export async function check(state: State): Promise<Result> {
  const { browser, userId } = await session(state);
  state.session = protect(JSON.stringify(browser.save()));
  store(state);

  const list = await courses(browser, userId);
  const items: object[] = [];
  const news: News[] = [];
  const seen: State["seen"] = {};
  let count = 0;
  for (const course of list) {
    const sections = await read(browser, course, userId);
    count += sections.reduce((n, s) => n + (s.items?.length ?? 0), 0);
    const result = compare(state, course.id, sections);
    Object.assign(seen, result.seen);
    news.push(...result.news);
    // Only what the notification shows is sent here; never a score.
    for (const n of result.news) items.push({ key: n.reportKey, kind: n.kind, course: course.name, title: n.title, url: n.url });
  }
  for (let i = 0; i < Math.max(items.length, 1); i += 200) await report(state, { items: items.slice(i, i + 200) });
  // Remembered only once reported, so nothing is lost if the planner is unreachable.
  state.seen = { ...state.seen, ...seen };
  state.session = protect(JSON.stringify(browser.save()));
  store(state);
  return { courses: list.length, items: count, news };
}

/** A computer that just woke up has no connection for a moment. Never repeats a sign-in that sent the password. */
async function patiently(state: State): Promise<Result> {
  const { attempts } = state;
  for (let wait = 1; ; wait++) {
    try {
      return await check(state);
    } catch (e) {
      const offline = e instanceof TypeError && e.message === "fetch failed";
      if (!offline || state.attempts !== attempts || wait > 3) throw e;
      await new Promise((resolve) => setTimeout(resolve, wait * RETRY));
    }
  }
}

async function main() {
  const state = load();
  if (!state.secret) return;
  const retried = state.stopped === true;
  if (retried) {
    // Goes on only when the owner asked for it in the planner.
    const { retry } = await report(state, {}, "PATCH").catch(() => ({ retry: false }));
    if (!retry) return;
    log("asked to sign in again");
    // The password may be sent once.
    Object.assign(state, { stopped: false, attempts: MAX_ATTEMPTS - 1 });
    store(state);
  }
  try {
    const { courses, items, news } = await patiently(state);
    log(`ok: ${courses} courses, ${items} items, ${news.length} new`);
  } catch (e) {
    const refused = e instanceof LoginRefused;
    log(`${refused ? "stopped" : "failed"}: ${e instanceof Error ? e.message : e}`);
    if (refused) {
      state.stopped = true;
      store(state);
    }
    await report(state, { problem: refused ? "login" : "site", retried }).catch((e) => log(`report: ${e.message}`));
    process.exitCode = 1;
  }
}

if (import.meta.main) await main();
