"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { TOEFL_SITE } from "@/lib/toeflSite";

/** The TOEFL notes send people here to connect, and get them back with a link to this planner. */
export default function ConnectToefl() {
  const [problem, setProblem] = useState<"login" | "failed" | null>(null);
  useEffect(() => {
    void (async () => {
      const { data } = (await supabase?.auth.getSession()) ?? {};
      if (!data?.session) return setProblem("login");
      const res = await fetch("/api/toefl/link", {
        method: "POST",
        headers: { authorization: `Bearer ${data.session.access_token}` },
      });
      if (!res.ok) return setProblem(res.status === 401 ? "login" : "failed");
      // After the # it never reaches the other site's server.
      window.location.replace(`${TOEFL_SITE}#planner=${(await res.json()).link}`);
    })().catch(() => setProblem("failed"));
  }, []);
  if (!problem) return null;
  return (
    <main className="login">
      {problem === "login" ? (
        <Link href="/" className="button primary">
          플래너에 로그인
        </Link>
      ) : (
        <p role="alert">연결하지 못했어요. 다시 시도해 주세요.</p>
      )}
    </main>
  );
}
