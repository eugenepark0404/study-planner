"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { inApp } from "@/lib/app";
import { dayTitle, formatTime, localDay } from "@/lib/dates";
import { KINDS, type Notice } from "@/lib/notices";
import { useServer } from "@/lib/useServer";
import BlackboardStatus from "./BlackboardStatus";

/** The notifications of the last month, by day. */
export default function Notices({ db }: { db: SupabaseClient }) {
  const { data, failed } = useServer<{ notices: Notice[] }>(db, "/api/notices");
  const notices = data?.notices;
  const days = new Map<string, Notice[]>();
  for (const notice of notices ?? []) {
    const day = localDay(new Date(notice.created_at));
    days.set(day, [...(days.get(day) ?? []), notice]);
  }
  return (
    <main className="phone notices">
      <BlackboardStatus db={db} problemOnly />
      {failed && !notices && <p className="empty">불러오지 못했어요. 연결을 확인해 주세요.</p>}
      {notices?.length === 0 && <p className="empty">받은 알림이 없어요</p>}
      {[...days].map(([day, list]) => (
        <section key={day}>
          <h2>{dayTitle(day)}</h2>
          <ul>
            {list.map((notice) => (
              <li key={notice.id}>
                {notice.url ? (
                  // The app opens other sites outside itself.
                  <a href={notice.url} target={inApp ? undefined : "_blank"} rel="noreferrer">
                    <Line notice={notice} />
                  </a>
                ) : (
                  <div>
                    <Line notice={notice} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}

function Line({ notice }: { notice: Notice }) {
  const at = new Date(notice.created_at);
  return (
    <>
      <time dateTime={notice.created_at}>{formatTime(at.getHours() * 60 + at.getMinutes())}</time>
      <span>
        <small>
          {KINDS[notice.kind]}
          {notice.course && ` · ${notice.course}`}
        </small>
        {notice.title}
      </span>
    </>
  );
}
