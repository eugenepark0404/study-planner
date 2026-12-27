export type Score = { title: string; score: number | null; average: number | null; deviation: number | null; median: number | null };
type Figure = "score" | "average" | "deviation" | "median";
const FIGURES: Figure[] = ["score", "average", "deviation", "median"];

/** What the owner changed in the school's item: each figure as [the school's then, the owner's]. */
type Edit = { title?: string; gone?: true } & Partial<Record<Figure, [number | null, number | null]>>;
/** `edits` go by the item's key; `added` is the owner's own. Both stay when the school's scores are read again. */
export type CourseScores = { id: string; name: string; items: Score[]; edits?: Record<string, Edit>; added?: (Score & { id: string })[] };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const toScore = (i: Record<string, unknown> | null | undefined): Score => ({
  title: text(i?.title, 300), score: number(i?.score), average: number(i?.average), deviation: number(i?.deviation), median: number(i?.median),
});
const worthKeeping = (i: Score) => i.score !== null || i.average !== null;

/** Checks a report; null when it is not one. */
export function readScores(courses: unknown): CourseScores[] | null {
  if (!Array.isArray(courses) || !courses.length || courses.length > 50) return null;
  const list = courses.map((c) => ({
    id: text(c?.id, 50),
    name: text(c?.name, 200),
    items: (Array.isArray(c?.items) ? c.items.slice(0, 200) : []).map(toScore).filter(worthKeeping),
  }));
  return list.every((c) => c.id && c.items.length) ? list : null;
}

/** Newly read courses first; the others stay, so past terms are kept, and so does what the owner changed. */
export const mergeScores = (old: CourseScores[], fresh: CourseScores[]): CourseScores[] => [
  ...fresh.map((f) => {
    const { edits, added } = old.find((o) => o.id === f.id) ?? {};
    return { ...f, ...(edits && { edits }), ...(added && { added }) };
  }),
  ...old.filter((o) => !fresh.some((f) => f.id === o.id)),
];

/** The school's items have no id. Equal titles are counted from the oldest, as new ones come on top. */
const keyed = (items: Score[]) => items.map((item, i) => ({ item, key: `${items.slice(i + 1).filter((o) => o.title === item.title).length}:${item.title}` }));

export type Shown = Score & { key: string };
/** What to show: the owner's own items, then the school's as the owner changed them. */
export function shown({ items, edits = {}, added = [] }: CourseScores): Shown[] {
  return [
    ...added.map(({ id, ...item }) => ({ ...item, key: `+${id}` })),
    ...keyed(items)
      .filter(({ key }) => !edits[key]?.gone)
      .map(({ item, key }) => {
        const edit = edits[key] ?? {};
        const now: Shown = { ...item, title: edit.title ?? item.title, key };
        // Once the school changes a figure, the school's counts again.
        for (const f of FIGURES) if (edit[f]?.[0] === item[f]) now[f] = edit[f]![1];
        return now;
      }),
  ];
}
export const hidden = ({ items, edits = {} }: CourseScores) => keyed(items).filter(({ key }) => edits[key]?.gone).length;

/** `key` null: a new item. `item` null: delete it. Neither: bring back the school's deleted ones. */
export type Change = { course: string; key: string | null; item: Score | null };
export function readChange(value: unknown): Change | null {
  const v = value as { course?: unknown; key?: unknown; item?: Record<string, unknown> | null } | null | undefined;
  const course = text(v?.course, 50);
  const key = v?.key === null ? null : typeof v?.key === "string" && v.key.length <= 400 ? v.key : undefined;
  if (!course || key === undefined || v?.item === undefined) return null;
  if (v.item === null) return { course, key, item: null };
  const item = toScore(v.item);
  const wrong = FIGURES.some((f) => (item[f] === null ? v.item![f] !== null : Math.abs(item[f]) > 100_000));
  return wrong || !item.title || !worthKeeping(item) ? null : { course, key, item };
}

/** null when the course or item is not there. */
export function change(list: CourseScores[], { course: id, key, item }: Change, newId: () => string): CourseScores[] | null {
  const at = list.findIndex((c) => c.id === id);
  if (at < 0) return null;
  const { edits: oldEdits, added: oldAdded = [], ...course } = list[at];
  const edits: Record<string, Edit> = { ...oldEdits };
  let added = oldAdded;
  if (key === null && item) {
    if (added.length >= 200) return null;
    added = [{ id: newId(), ...item }, ...added];
  } else if (key === null) {
    for (const k of Object.keys(edits)) delete edits[k].gone;
  } else if (key.startsWith("+")) {
    if (!added.some((a) => `+${a.id}` === key)) return null;
    added = added.flatMap((a) => (`+${a.id}` !== key ? [a] : item ? [{ id: a.id, ...item }] : []));
  } else {
    const school = keyed(course.items).find((k) => k.key === key)?.item;
    if (!school) return null;
    if (item) {
      const edit: Edit = item.title === school.title ? {} : { title: item.title };
      for (const f of FIGURES) if (item[f] !== school[f]) edit[f] = [school[f], item[f]];
      edits[key] = edit;
    } else edits[key] = { ...edits[key], gone: true };
  }
  for (const k of Object.keys(edits)) if (!Object.keys(edits[k]).length) delete edits[k];
  return list.with(at, { ...course, ...(Object.keys(edits).length && { edits }), ...(added.length && { added }) });
}

/** Scores were first typed in as title and number only. */
export const upgrade = (list: (CourseScores & { mine?: Record<string, number> })[]): CourseScores[] =>
  list.map(({ mine, ...c }) =>
    mine
      ? { ...c, added: [...Object.entries(mine).map(([title, score]) => ({ id: `m-${title}`, title, score, average: null, deviation: null, median: null })), ...(c.added ?? [])] }
      : c,
  );
