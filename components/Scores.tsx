"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import { hidden, shown, type Change, type CourseScores, type Shown } from "@/lib/scores";
import { useServer } from "@/lib/useServer";
import ScoreDialog from "./ScoreDialog";

const show = (n: number | null) => (n === null ? "–" : String(Number(n.toFixed(2))));

const OPEN = "planner-open-courses";
function opened(): string[] {
  try {
    return JSON.parse(localStorage.getItem(OPEN) ?? "[]");
  } catch {
    return [];
  }
}

/** My scores next to the class average and median, one fold per course. */
export default function Scores({ db }: { db: SupabaseClient }) {
  const { data, failed, setData } = useServer<{ courses: CourseScores[] }>(db, "/api/scores");
  const save = async (change: Change) => {
    const { data: auth } = await db.auth.getSession();
    const res = await fetch("/api/scores", {
      method: "PUT",
      headers: { authorization: `Bearer ${auth.session?.access_token ?? ""}`, "content-type": "application/json" },
      body: JSON.stringify(change),
    });
    if (!res.ok) throw new Error(`scores ${res.status}`);
    setData(await res.json());
  };
  return (
    <main className="phone scores">
      {failed && !data && <p className="empty">불러오지 못했어요. 연결을 확인해 주세요.</p>}
      {data?.courses.length === 0 && <p className="empty">아직 성적이 없어요</p>}
      {data && data.courses.length > 0 && <Courses courses={data.courses} onSave={save} />}
    </main>
  );
}

type Editing = { course: string; item: Shown | null };

function Courses({ courses, onSave }: { courses: CourseScores[]; onSave: (change: Change) => Promise<void> }) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [open, setOpen] = useState(opened);
  const toggle = (id: string, on: boolean) => {
    if (open.includes(id) === on) return;
    const next = on ? [...open, id] : open.filter((o) => o !== id);
    setOpen(next);
    try {
      localStorage.setItem(OPEN, JSON.stringify(next));
    } catch {}
  };
  const list = courses.map((course) => {
    const items = shown(course);
    const gone = hidden(course);
    const spread = items.some((i) => typeof i.deviation === "number");
    return (
      <details key={course.id} open={open.includes(course.id)} onToggle={(e) => toggle(course.id, e.currentTarget.open)}>
        <summary>
          {course.name}
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M5 8l5 5 5-5" />
          </svg>
        </summary>
        <table>
          <thead>
            <tr>
              <td />
              <th scope="col">내 점수</th>
              <th scope="col" className={spread ? "spread" : undefined}>
                {spread ? "평균(표준편차)" : "평균"}
              </th>
              <th scope="col">중앙값</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.key}>
                <th scope="row">
                  <button aria-haspopup="dialog" onClick={() => setEditing({ course: course.id, item })}>
                    {item.title.replace(`[${course.name}]`, "").trim() || item.title}
                  </button>
                </th>
                <td>{show(item.score)}</td>
                <td>
                  {show(item.average)}
                  {typeof item.deviation === "number" && `(${show(item.deviation)})`}
                </td>
                <td>{show(item.median)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="add-todo" onClick={() => setEditing({ course: course.id, item: null })}>
          점수 추가
        </button>
        {gone > 0 && (
          <button className="restore" onClick={() => void onSave({ course: course.id, key: null, item: null }).catch(() => {})}>
            삭제한 항목 {gone}개 되돌리기
          </button>
        )}
      </details>
    );
  });
  return (
    <>
      {list}
      {editing && (
        <ScoreDialog
          item={editing.item}
          onClose={() => setEditing(null)}
          onSave={(item) => onSave({ course: editing.course, key: editing.item?.key ?? null, item })}
        />
      )}
    </>
  );
}
