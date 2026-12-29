"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useMemo, useState } from "react";
import { connectApp, timerChanged } from "@/lib/app";
import { googleSync } from "@/lib/googleSync";
import { forgetOffline, offlineStore } from "@/lib/offline";
import { localStore, moveLocalItemsTo, supabaseStore } from "@/lib/store";
import { authError, SIGN_IN_LOST, storedUserId, supabase } from "@/lib/supabase";
import { useFreshBuild } from "@/lib/useFreshBuild";
import Login from "./Login";
import { timerStore } from "@/lib/timer/store";
import Planner, { TimedPlanner } from "./Planner";
import Settings from "./Settings";

export default function App() {
  useFreshBuild();
  useEffect(() => {
    if (process.env.NODE_ENV === "production") void navigator.serviceWorker?.register("/sw.js").catch(() => {});
  }, []);
  return supabase ? <Account db={supabase} /> : <Planner store={localStore} />;
}

function Account({ db }: { db: SupabaseClient }) {
  // undefined while unknown, null when signed out
  const [userId, setUserId] = useState<string | null | undefined>(() => storedUserId() ?? undefined);
  const [readyFor, setReadyFor] = useState<string>();

  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id ?? null;
      setUserId((before) => {
        if (event === "SIGNED_OUT" && before) forgetOffline(before);
        // Without a connection an old session cannot be renewed yet, but it is still there.
        return id ?? storedUserId();
      });
    });
    // Nothing can be saved any more, so ask to sign in instead of failing each time.
    const lost = () => setUserId(null);
    window.addEventListener(SIGN_IN_LOST, lost);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener(SIGN_IN_LOST, lost);
    };
  }, [db]);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    // If the upload fails the local copies stay and are retried next time.
    moveLocalItemsTo(db)
      .catch(() => {})
      .finally(() => live && setReadyFor(userId));
    return () => {
      live = false;
    };
  }, [db, userId]);

  if (userId === undefined) return null;
  if (!userId) return <Login db={db} />;
  if (readyFor !== userId) return null;
  return <SignedIn key={userId} db={db} userId={userId} />;
}

/** What came back from a trip to Google started in the settings. */
function returned(): string | null {
  const google = new URLSearchParams(window.location.search).get("google");
  if (authError === "identity_already_exists") return "이미 다른 플래너 계정에 연결된 구글 계정이에요.";
  if (authError || google === "failed") return "연결하지 못했어요. 다시 시도해 주세요.";
  return google ? "" : null;
}

function SignedIn({ db, userId }: { db: SupabaseClient; userId: string }) {
  const sync = useMemo(() => googleSync(db), [db]);
  const store = useMemo(() => offlineStore(supabaseStore(db), userId, () => sync.request()), [db, userId, sync]);
  const timers = useMemo(
    () =>
      timerStore(db, () => {
        sync.request();
        void timerChanged(db);
      }),
    [db, sync],
  );
  // null while closed, otherwise the problem to show ("" for none)
  const [settings, setSettings] = useState<string | null>(returned);

  useEffect(() => sync.start(), [sync]);
  useEffect(() => connectApp(db), [db]);
  useEffect(() => {
    if (/[?&](google|error|return)=/.test(window.location.search)) window.history.replaceState(null, "", "/");
  }, []);

  return (
    <>
      <TimedPlanner db={db} store={store} timers={timers} onSettings={() => setSettings("")} />
      {settings !== null && <Settings db={db} problem={settings} onClose={() => setSettings(null)} />}
    </>
  );
}
