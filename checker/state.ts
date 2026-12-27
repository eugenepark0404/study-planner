import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Item, Section } from "./blackboard.ts";

export const FOLDER = process.env.CHECKER_FOLDER ?? join(process.env.LOCALAPPDATA!, "study-planner");
const FILE = join(FOLDER, "blackboard.json");

export type State = {
  /** Proves to the planner's server that a report comes from this computer. Encrypted for this Windows account. */
  secret?: string;
  /** The Blackboard session, encrypted the same way. */
  session?: string;
  /** Set when signing in failed; nothing is tried until setup runs again. */
  stopped?: boolean;
  /** Sign-ins in a row that ended without a clear answer. */
  attempts: number;
  /** When the charts were last read. */
  charts?: number;
  /** Key for `seen`, so the file does not reveal grades. */
  salt: string;
  /** Per course and section: what has been reported, as key → fingerprint. */
  seen: Record<string, Record<string, string>>;
};

export function load(): State {
  if (!existsSync(FILE)) return { attempts: 0, salt: randomBytes(32).toString("hex"), seen: {} };
  return JSON.parse(readFileSync(FILE, "utf8"));
}
export function store(state: State) {
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(`${FILE}.new`, JSON.stringify(state));
  renameSync(`${FILE}.new`, FILE);
}

export type News = Item & { reportKey: string };

/** More edits than this at once, as when a teacher changes a whole folder, become one notification. */
const MANY = 3;

/** Compares a course with what was seen before. A section or detail seen for the first time is only remembered. */
export function compare(state: State, courseId: string, sections: Section[]): { news: News[]; seen: State["seen"] } {
  const news: News[] = [];
  const seen: State["seen"] = {};
  for (const { name, items } of sections) {
    if (!items) continue;
    const place = `${courseId}/${name}`;
    const before = state.seen[place];
    // Things hidden for a while and shown again are not new, so old keys stay.
    const now = { ...before };
    const edits: News[] = [];
    const remember = (key: string, value: string) => {
      const print = createHmac("sha256", state.salt).update(`${place}/${key}/${value}`).digest("hex").slice(0, 16);
      const old = now[key];
      now[key] = print;
      return { print, isNew: old === undefined, changed: old !== undefined && old !== print };
    };
    for (const item of items) {
      const { print, isNew, changed } = remember(item.key, item.version);
      const details = (item.details ?? []).map((d) => ({ ...d, ...remember(`${item.key}#${d.name}`, d.value) }));
      if (!before) continue;
      if (isNew || changed) {
        news.push({ ...item, title: isNew ? item.title : (item.changed ?? item.title), reportKey: `${courseId}/${item.key}/${print}` });
        continue;
      }
      const detail = details.find((d) => d.changed && d.news);
      if (!detail) continue;
      // Includes the other details, so moving a due date back to an earlier one is news again.
      const reportKey = `${courseId}/${item.key}/${details.map((d) => d.print).join("-")}`;
      (detail.name === "modified" ? edits : news).push({ ...item, title: detail.news!, reportKey });
    }
    if (edits.length > MANY) {
      const all = createHmac("sha256", state.salt).update(edits.map((e) => e.reportKey).join()).digest("hex").slice(0, 16);
      news.push({ ...edits[0], title: `${edits[0].title.replace(/ 수정$/, "")} 외 ${edits.length - 1}개 수정`, reportKey: `${place}/${all}` });
    } else news.push(...edits);
    seen[place] = now;
  }
  return { news, seen };
}
