import { all, type Column, type Course, type Grade, SITE, SiteProblem } from "./blackboard.ts";
import { Browser, forms } from "./browser.ts";

/** The school's "학습분석차트", opened the way Blackboard's own link does. */
const CHART = process.env.CHECKER_CHART ?? "https://bbmanager.ajou.ac.kr";

/** Scores of one piece of work; null where unknown. */
export type Score = { title: string; score: number | null; average: number | null; median: number | null };
export type Row = { title?: string | null; date_added?: string | null; avg?: number | string | null; median?: number | string | null };

const number = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** Joins the gradebook and the chart. Work without any score is left out. */
export function join(columns: Column[], grades: Grade[], rows: Row[]): Score[] {
  const nameOf = (c: Column) => (c.displayName || c.name).trim();
  const left = columns.filter((c) => c.availability?.available !== "No");
  const mine = (c?: Column) => {
    const g = grades.find((x) => x.columnId === c?.id);
    return number(g?.displayGrade?.score ?? g?.score);
  };
  const charted = [...rows]
    .sort((a, b) => (Date.parse(b.date_added ?? "") || 0) - (Date.parse(a.date_added ?? "") || 0))
    .map((r): Score => {
      const title = r.title?.trim() || "(제목 없음)";
      const at = left.findIndex((c) => nameOf(c) === title);
      const column = at < 0 ? undefined : left.splice(at, 1)[0];
      // The chart writes 0 when nobody has a score.
      const known = Boolean(number(r.avg) || number(r.median));
      return { title, score: mine(column), average: known ? number(r.avg) : null, median: known ? number(r.median) : null };
    });
  const only = (total: boolean) =>
    left
      .filter((c) => (c.grading?.type === "Calculated") === total)
      .map((c): Score => ({ title: nameOf(c), score: mine(c), average: null, median: null }));
  const list = [...only(false).reverse(), ...charted].filter((s) => s.score !== null || s.average !== null);

  return [...list, ...only(true).filter((s) => s.score !== null)];
}

export async function readScores(browser: Browser, course: Course, userId: string): Promise<Score[]> {
  const [columns, grades, rows] = await Promise.all([
    all<Column>(browser, `/v2/courses/${course.id}/gradebook/columns?limit=100`),
    all<Grade>(browser, `/v2/courses/${course.id}/gradebook/users/${userId}?limit=100`),
    readChart(browser, course, userId),
  ]);
  return join(columns ?? [], grades ?? [], rows ?? []);
}

/** null: this course has no chart. */
async function readChart(signedIn: Browser, course: Course, userId: string): Promise<Row[] | null> {
  // Its own copy, so the chart's cookies are not kept.
  const browser = new Browser([...signedIn.save()]);
  const json = async (path: string) => {
    const { status, body } = await browser.open(`${SITE}${path}`);
    if (status !== 200) throw new SiteProblem(`chart list ${status}`);
    return JSON.parse(body);
  };
  const contents = await json(`/learn/api/public/v1/courses/${course.id}/contents?recursive=true&limit=200`);
  const link = contents.results?.find((c: { contentHandler?: { id?: string } }) => /statistics-dashboard$/.test(c.contentHandler?.id ?? ""));
  if (!link) return null;
  const detail = await json(`/learn/api/v1/courses/${course.id}/contents/${link.id}`);
  const launch = Object.values(detail.contentDetail as Record<string, { launchLink?: string }>)[0]?.launchLink;
  const address = new URL(launch ?? "", SITE);
  if (!launch || address.origin !== new URL(SITE).origin) throw new SiteProblem("no chart link");
  let page = await browser.open(address.href);
  const form = forms(page).find((f) => "id_token" in f.fields);
  if (!form || new URL(form.action).origin !== CHART) throw new SiteProblem(`no chart form: ${page.status}`);
  page = await browser.open(form.action, form.fields, page.url);

  const value = (name: string) => new RegExp(`var ${name} = '(\\d+)'`).exec(page.body)?.[1];
  const user = value("u_pk1");
  if (`_${user}_1` !== userId) throw new SiteProblem("chart of someone else");
  const answer = await browser.open(`${CHART}/FusionSync/getCourseHomeworkListChart`, JSON.stringify({ crsmain_pk1: value("c_pk1"), users_pk1: user }), page.url);
  const { code, data } = answer.status === 200 ? JSON.parse(answer.body) : { code: answer.status, data: null };
  if (code !== 200) throw new SiteProblem(`chart ${code}`);
  return data ?? [];
}
