"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import { useServer } from "@/lib/useServer";

type Status = { checkedAt: string | null; problem: string | null; retry: boolean };

/** How checking Blackboard goes. When signing in failed, asks the computer to try once more. */
export default function BlackboardStatus({ db, problemOnly }: { db: SupabaseClient; problemOnly?: boolean }) {
  const { data } = useServer<Status>(db, "/api/blackboard");
  const [asking, setAsking] = useState<"busy" | "failed" | null>(null);
  // The status this was asked under; a newer check replaces it.
  const [asked, setAsked] = useState<Status | null>(null);
  if (!data) return null;
  const stopped = data.problem === "login";
  if (!stopped && (problemOnly || !data.checkedAt)) return null;
  const waiting = data.retry || asked === data;

  async function ask() {
    setAsking("busy");
    try {
      const { data: auth } = await db.auth.getSession();
      const res = await fetch("/api/blackboard", { method: "PUT", headers: { authorization: `Bearer ${auth.session?.access_token ?? ""}` } });
      if (!res.ok) throw new Error(`blackboard ${res.status}`);
      setAsked(data!);
      setAsking(null);
    } catch {
      setAsking("failed");
    }
  }
  const text = !stopped
    ? `${new Date(data.checkedAt!).toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })} 확인`
    : asking === "failed"
      ? "요청하지 못했어요. 다시 시도해 주세요."
      : waiting
        ? "PC가 켜져 있으면 30분 안에 로그인해요"
        : "로그인하지 못해 멈췄어요";
  return (
    <div className="setting">
      <div>
        Blackboard
        <span role="status">{text}</span>
      </div>
      {stopped && !waiting && (
        <button className="primary" disabled={asking === "busy"} onClick={() => void ask()}>
          다시 로그인
        </button>
      )}
    </div>
  );
}
