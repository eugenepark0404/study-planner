import { Browser, forms, type Page } from "./browser.ts";

export const SITE = process.env.CHECKER_BLACKBOARD ?? "https://eclass2.ajou.ac.kr";
const SSO = process.env.CHECKER_SSO ?? "https://sso.ajou.ac.kr";
const START = `${SITE}/auth-saml/saml/login?apId=_3144_1&redirectUrl=${encodeURIComponent(`${SITE}/ultra`)}`;

/** The school refused the ID or password. Trying again could lock the account. */
export class LoginRefused extends Error {}
/** What the school takes as an ID; an e-mail address is not one. */
export const isId = (id: string) => /^[A-Za-z0-9_.-]{2,20}$/.test(id);
/** The site is down or changed. */
export class SiteProblem extends Error {}

const api = async <T>(browser: Browser, path: string): Promise<{ status: number; data: T | null }> => {
  const { status, body } = await browser.open(`${SITE}/learn/api/public${path}`);
  if (status >= 500 || status === 429) throw new SiteProblem(`${status} ${path.split("?")[0].replace(/_\d+_\d+/g, "#")}`);
  try {
    return { status, data: status === 200 ? JSON.parse(body) : null };
  } catch {
    throw new SiteProblem("unexpected answer");
  }
};

/** The signed-in student's id, or null when signed out. */
export async function whoAmI(browser: Browser): Promise<string | null> {
  const { data } = await api<{ id?: string }>(browser, "/v1/users/me");
  return data?.id ?? null;
}

/** What the school's page tells the visitor, for the log. */
const message = (page: Page) =>
  [...page.body.matchAll(/\balert\(((?:\s*\+?\s*(?:"[^"\n]*"|'[^'\n]*'))+)\s*\)/g)]
    .map((m) => [...m[1].matchAll(/"([^"]*)"|'([^']*)'/g)].map((t) => t[1] ?? t[2]).join("").replace(/\\n/g, " "))
    .filter((m) => m && m !== "null")
    .slice(0, 3)
    .join(" / ");
const where = (page: Page) => `${new URL(page.url).host}${new URL(page.url).pathname} ${page.status}`;

/** Signs in the way the school's page does. Sends the password once at most, and only to the school's sign-in server. */
export async function signIn(browser: Browser, user: string, password: string, sending: () => void): Promise<void> {
  let page = await browser.open(START);
  const form = forms(page).find((f) => "SAMLRequest" in f.fields && "password" in f.fields);
  if (page.status !== 200 || !form || new URL(page.url).origin !== SSO) throw new SiteProblem(`no sign-in form: ${where(page)}`);

  // The page asks this first too. A wrong ID is found without sending the password.
  const from = page.url;
  const known = await browser.open(`${SSO}/sso/isUserIdCheckAjax.ajax`, { userId: user }, from);
  if (known.status !== 200) throw new SiteProblem(`ID check: ${where(known)}`);
  if (!isId(user) || /"result"\s*:\s*"no"/.test(known.body)) throw new LoginRefused("unknown ID");

  sending();
  const fields = { ...form.fields, autoLogin: "Y", userAgent: "PC|WIN32|CHROME|140", userId: user, password };
  page = await browser.open(`${SSO}/sso/processMetaResponse.do`, fields, from);
  if (page.status >= 500) throw new SiteProblem(`sign-in server: ${where(page)}`);
  // The answer goes back to Blackboard through forms that submit themselves.
  let answered = false;
  for (let i = 0; i < 5; i++) {
    const next = forms(page).find((f) => "SAMLResponse" in f.fields);
    if (!next) break;
    // The school's page fills in the address with a script.
    const address = /\.action\s*=\s*["'](https?:[^"']+)["']/.exec(page.body)?.[1];
    if (address) next.action = address;
    if (new URL(next.action).origin !== SITE && new URL(next.action).origin !== SSO) throw new SiteProblem("unknown sign-in address");
    answered = true;
    page = await browser.open(next.action, next.fields, page.url);
  }
  if (await whoAmI(browser)) return;
  if (answered) throw new SiteProblem(`signed in, but no session: ${where(page)}`);
  throw new LoginRefused(`${where(page)} ${message(page)}`.trim());
}

export type Item = {
  key: string;
  kind: "assignment" | "material" | "grade";
  /** What to say when it is new. */
  title: string;
  url: string;
  /** Tells a changed grade from one already seen. Stays on this computer. */
  version: string;
  /** What to say when the version changed. */
  changed?: string;
  /** Smaller changes, the most telling first. Values stay on this computer; without news a change is only remembered. */
  details?: { name: "due" | "modified" | "feedback"; value: string; news: string | null }[];
};
export type Course = { id: string; name: string };
/** null: this course does not offer it. */
export type Section = { name: "contents" | "columns" | "grades"; items: Item[] | null };

type Paged<T> = { results?: T[]; paging?: { nextPage?: string } };
export async function all<T>(browser: Browser, path: string): Promise<T[] | null> {
  const list: T[] = [];
  let next: string | undefined = path;
  for (let page = 0; next && page < 20; page++) {
    const { status, data }: { status: number; data: Paged<T> | null } = await api<Paged<T>>(browser, next);
    if (status === 401) throw new SiteProblem("signed out meanwhile");
    if (!data) return null;
    list.push(...(data.results ?? []));
    next = data.paging?.nextPage?.replace(/^\/learn\/api\/public/, "");
  }
  return list;
}

type Membership = {
  courseId: string;
  created?: string;
  availability?: { available?: string };
  course?: { name?: string; availability?: { available?: string }; organization?: boolean };
};
/** "ECE241_ 신호 및 시스템(C068-3)" → "신호 및 시스템" */
export const shortName = (name: string) => name.trim().replace(/^[A-Z]+\d+_\s*/, "").replace(/\s*\([A-Z]\d+-\d+\)$/, "") || name.trim();
const RECENT = 220 * 86_400_000;

/** Courses joined in the last two terms. */
export async function courses(browser: Browser, userId: string): Promise<Course[]> {
  const list = await all<Membership>(browser, `/v1/users/${userId}/courses?expand=course&limit=100`);
  if (!list) throw new SiteProblem("no course list");
  return list
    .filter(
      (m) =>
        m.availability?.available !== "No" &&
        m.course?.availability?.available !== "No" &&
        m.course?.availability?.available !== "Disabled" &&
        Date.now() - Date.parse(m.created ?? "") < RECENT,
    )
    .map((m) => ({ id: m.courseId, name: shortName(m.course?.name ?? "") }));
}

type Availability = { available?: string };
type Content = { id: string; parentId?: string; title: string; modified?: string; availability?: Availability; contentHandler?: { id?: string } };
export type Column = {
  id: string;
  name: string;
  displayName?: string;
  contentId?: string;
  availability?: Availability;
  grading?: { type?: string; due?: string };
};
export type Grade = { columnId: string; status?: string; score?: number; text?: string; displayGrade?: { score?: number; text?: string }; feedback?: string };

const time = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const withDue = (title: string, due?: string) => (due ? `${title} (마감 ${time(due)})` : title);
const dueDetail = (title: string, due = "") => ({
  name: "due" as const,
  value: due,
  news: due ? `${title} 마감 변경: ${time(due)}` : `${title} 마감 없어짐`,
});

/** Everything but announcements: the school's own app reports those. */
export async function read(browser: Browser, course: Course, userId: string): Promise<Section[]> {
  const path = `/courses/${course.id}`;
  const page = `${SITE}/ultra/courses/${course.id}`;
  const [contents, columns, grades] = await Promise.all([
    all<Content>(browser, `/v1${path}/contents?recursive=true&limit=200`),
    all<Column>(browser, `/v2${path}/gradebook/columns?limit=100`),
    all<Grade>(browser, `/v2${path}/gradebook/users/${userId}?limit=100`),
  ]);
  const byContent = new Map((columns ?? []).filter((c) => c.contentId).map((c) => [c.contentId, c]));
  const byId = new Map((columns ?? []).map((c) => [c.id, c]));
  const titles = new Map((contents ?? []).map((c) => [c.id, c.title]));
  const scores = new Map(
    (grades ?? []).map((g) => [g.columnId, String(g.displayGrade?.score ?? g.score ?? g.displayGrade?.text ?? g.text ?? "")]),
  );
  const plain = /x-bb-(folder|lesson|blankpage)$/;
  return [
    {
      name: "contents",
      items:
        contents
          ?.filter((c) => c.availability?.available !== "No" && !plain.test(c.contentHandler?.id ?? ""))
          .map((c) => {
            const column = byContent.get(c.id);
            const graded = column !== undefined || /x-bb-(asmt|assignment|bltiplacement-assign)|assign/i.test(c.contentHandler?.id ?? "");
            // The text of a page is a nameless item inside it.
            const title = (c.title === "ultraDocumentBody" && titles.get(c.parentId ?? "")) || c.title;
            return {
              key: `c${c.id}`, kind: graded ? "assignment" : "material",
              title: withDue(title, column?.grading?.due), url: `${page}/outline`, version: "",
              details: [
                // Unknown while the gradebook is closed, which is not a change.
                ...(columns ? [dueDetail(title, column?.grading?.due)] : []),
                ...(c.modified ? [{ name: "modified" as const, value: c.modified, news: `${title} 수정` }] : []),
              ],
            };
          }) ?? null,
    },
    {
      // Work handed in outside Blackboard. Once it has a score, the score is the news.
      name: "columns",
      items:
        columns && grades && columns
          .filter((c) => !c.contentId && c.grading?.type !== "Calculated" && c.grading?.due && c.availability?.available !== "No" && !scores.get(c.id))
          .map((c) => {
            const title = c.displayName || c.name;
            return {
              key: `k${c.id}`, kind: "assignment", title: withDue(title, c.grading?.due), url: `${page}/grades`, version: "",
              details: [dueDetail(title, c.grading?.due)],
            };
          }),
    },
    {
      name: "grades",
      items:
        grades
          // Running totals change with every grade, and that grade is reported itself.
          ?.filter((g) => byId.get(g.columnId)?.grading?.type !== "Calculated" && scores.get(g.columnId))
          .map((g) => {
            const title = byId.get(g.columnId)?.displayName || byId.get(g.columnId)?.name || "성적";
            return {
              key: `g${g.columnId}`, kind: "grade", title: `${title} 점수 등록`, changed: `${title} 점수 수정`,
              url: `${page}/grades`, version: scores.get(g.columnId)!,
              details: [{ name: "feedback", value: g.feedback ?? "", news: g.feedback ? `${title} 피드백 등록` : null }],
            };
          }) ?? null,
    },
  ];
}
