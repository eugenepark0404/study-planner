"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { appState, inApp, leaveApp, openLockSettings, openNotificationSettings, signInReturn } from "@/lib/app";
import { callGoogle } from "@/lib/googleSync";

type Props = { db: SupabaseClient; problem: string; onClose: () => void };

const FAILED = "연결하지 못했어요. 다시 시도해 주세요.";

export default function Settings({ db, problem, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  // undefined while loading, null when not connected
  const [login, setLogin] = useState<string | null>();
  const [calendar, setCalendar] = useState<string | null>();
  const [records, setRecords] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(problem);
  const [blackboard, setBlackboard] = useState<string | null>(null);
  const app = useSyncExternalStore(appState.subscribe, appState.get, () => null);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    let live = true;
    db.auth.getUserIdentities().then(({ data }) => {
      const google = data?.identities.find((i) => i.provider === "google");
      if (live && data) setLogin(google ? String(google.identity_data?.email ?? "") : null);
    });
    callGoogle<{ email: string | null; pushSessions: boolean }>(db, "GET", "account").then(
      ({ email, pushSessions }) => {
        if (!live) return;
        setCalendar(email);
        setRecords(pushSessions);
      },
      () => live && setError(FAILED),
    );
    db.auth
      .getSession()
      .then(({ data }) => fetch("/api/blackboard", { headers: { authorization: `Bearer ${data.session?.access_token ?? ""}` } }))
      .then((r) => r.json())
      .then(
        ({ checkedAt, problem }) => {
          if (!live) return;
          if (problem === "login") setBlackboard("로그인하지 못해 멈췄어요");
          else if (checkedAt)
            setBlackboard(
              `${new Date(checkedAt).toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })} 확인`,
            );
        },
        () => {},
      );
    return () => {
      live = false;
    };
  }, [db]);

  async function attempt(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch {
      setError(FAILED);
      setBusy(false);
    }
  }
  const connectLogin = () =>
    attempt(async () => {
      const { error } = await db.auth.linkIdentity({
        provider: "google",
        options: { redirectTo: signInReturn(), queryParams: { prompt: "select_account" } },
      });
      if (error) throw error;
      if (inApp) setBusy(false);
    });
  const connectCalendar = () =>
    attempt(async () => {
      const { url } = await callGoogle<{ url: string }>(db, "POST", inApp ? "connect?app=true" : "connect");
      window.location.assign(url);
      if (inApp) setBusy(false);
    });
  const disconnectCalendar = () =>
    attempt(async () => {
      await callGoogle(db, "DELETE", "account");
      setCalendar(null);
      setBusy(false);
    });

  const switchRecords = (on: boolean) =>
    attempt(async () => {
      await callGoogle(db, "PATCH", `account?sessions=${on}`);
      setRecords(on);
      setBusy(false);
    });

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby="settings-title"
      onClose={onClose}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="settings-body">
        <h2 id="settings-title">설정</h2>
        {error && <p role="alert">{error}</p>}
        <div className="setting">
          <div>
            구글 로그인
            {login && <span>{login}</span>}
          </div>
          {login === null && (
            <button className="primary" disabled={busy} onClick={connectLogin}>
              연결
            </button>
          )}
        </div>
        <div className="setting">
          <div>
            구글 캘린더
            {calendar && <span>{calendar}</span>}
          </div>
          {calendar === null && (
            <button className="primary" disabled={busy} onClick={connectCalendar}>
              연결
            </button>
          )}
          {calendar && (
            <button className="quiet" disabled={busy} onClick={disconnectCalendar}>
              연결 끊기
            </button>
          )}
        </div>
        {calendar && (
          <label className="setting">
            <div>공부 기록도 캘린더에 올리기</div>
            <input type="checkbox" role="switch" className="toggle" checked={records} disabled={busy} onChange={(e) => switchRecords(e.target.checked)} />
          </label>
        )}
        {blackboard && (
          <div className="setting">
            <div>
              Blackboard
              <span>{blackboard}</span>
            </div>
          </div>
        )}
        {app && !app.notifications && (
          <div className="setting">
            <div>알림</div>
            <button className="primary" onClick={openNotificationSettings}>
              허용
            </button>
          </div>
        )}
        {app?.lock !== undefined && (
          <div className="setting">
            <div>
              앱 잠금
              <span>{app.lock ? "켜짐" : "꺼짐"}</span>
            </div>
            <button className={app.lock ? "quiet" : "primary"} onClick={openLockSettings}>
              설정
            </button>
          </div>
        )}
        <div className="actions">
          <button className="danger" onClick={() => void leaveApp().then(() => db.auth.signOut({ scope: "local" }))}>
            로그아웃
          </button>
          <button className="quiet" onClick={() => dialog.current?.close()}>
            닫기
          </button>
        </div>
      </div>
    </dialog>
  );
}
