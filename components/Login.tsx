"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState, type FormEvent } from "react";
import { inApp, signInReturn } from "@/lib/app";
import { authError } from "@/lib/supabase";
import GoogleMark from "./GoogleMark";

const UNKNOWN = "등록되지 않은 이메일이에요.";
const RETRY = "연결하지 못했어요. 다시 시도해 주세요.";
const MESSAGES: Record<string, string> = {
  otp_disabled: UNKNOWN,
  signup_disabled: UNKNOWN,
  user_not_found: UNKNOWN,
  email_address_invalid: UNKNOWN,
  over_request_rate_limit: "잠시 후 다시 시도해 주세요.",
  over_email_send_rate_limit: "지금은 메일을 더 보낼 수 없어요. 한 시간 뒤에 다시 시도해 주세요.",
};
const RETURNED: Record<string, string> = {
  signup_disabled: "플래너에 연결되지 않은 구글 계정이에요.",
  otp_expired: "만료됐거나 이미 쓴 링크예요. 다시 받아 주세요.",
};

/** Accounts are never created here. */
export default function Login({ db, title = "플래너", path }: { db: SupabaseClient; title?: string; path?: string }) {
  const back = () => (path ? window.location.origin + path : signInReturn());
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(authError ? (RETURNED[authError] ?? RETRY) : "");

  async function google() {
    setBusy(true);
    const { error } = await db.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: back() },
    });
    // In the app this page stays open behind the browser.
    if (error || inApp) setBusy(false);
    if (error) setError(RETRY);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setBusy(true);
    setError("");
    setSent(false);
    const { error } = await db.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: back() },
    });
    setBusy(false);
    if (error) setError(MESSAGES[error.code ?? ""] ?? RETRY);
    else setSent(true);
  }

  return (
    <main className="login">
      <form onSubmit={submit}>
        <h1>{title}</h1>
        {error && <p role="alert">{error}</p>}
        <button type="button" className="google" disabled={busy} onClick={google}>
          <GoogleMark />
          구글로 로그인
        </button>
        <div className="or" />
        <label className="field">
          이메일
          <input name="email" type="email" autoComplete="email" required />
        </label>
        {sent && <p role="status">메일로 보낸 링크를 눌러 주세요.</p>}
        <button className="primary" disabled={busy}>
          로그인 링크 받기
        </button>
        <a href="/privacy">개인정보처리방침</a>
      </form>
    </main>
  );
}
