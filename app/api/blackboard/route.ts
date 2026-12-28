import { NextResponse } from "next/server";
import { adminDb, userFrom } from "@/lib/google/server";
import { checkerFrom, wakeDevices } from "@/lib/push";

// No announcements: the school's own app reports those.
const KINDS = ["assignment", "material", "grade"];
const KEEP_DAYS = 30;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const refuse = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });

/** When Blackboard was last checked, for the settings. */
export async function GET(request: Request) {
  const db = adminDb();
  const userId = await userFrom(request, db);
  if (!userId) return refuse();
  const { data, error } = await db.from("blackboard").select("checked_at,problem,retry").eq("user_id", userId).maybeSingle();
  if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
  return NextResponse.json({ checkedAt: data?.checked_at ?? null, problem: data?.problem ?? null, retry: data?.retry ?? false });
}

/** The owner asks for another sign-in after a failed one. */
export async function PUT(request: Request) {
  const db = adminDb();
  const userId = await userFrom(request, db);
  if (!userId) return refuse();
  const { error } = await db.from("blackboard").update({ retry: true }).eq("user_id", userId).eq("problem", "login");
  if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** The checker, stopped, looks whether the owner asked. Taken once, so one request never sends the password twice. */
export async function PATCH(request: Request) {
  const db = adminDb();
  try {
    const account = await checkerFrom(request, db);
    if (!account) return refuse();
    const { data, error } = await db.from("blackboard").update({ retry: false }).eq("user_id", account.user_id).eq("retry", true).select("user_id");
    if (error) throw error;
    return NextResponse.json({ retry: data.length > 0 });
  } catch (e) {
    console.error("blackboard", e instanceof Error ? e.message : JSON.stringify(e));
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}

/** A report from the checker: what is new, or why it could not look. */
export async function POST(request: Request) {
  const db = adminDb();
  try {
    const account = await checkerFrom(request, db);
    if (!account) return refuse();
    const body = await request.json().catch(() => null);
    const problem = body?.problem === "login" || body?.problem === "site" ? body.problem : null;
    const rows = (Array.isArray(body?.items) ? body.items.slice(0, 200) : [])
      .map((i: Record<string, unknown>) => ({
        user_id: account.user_id,
        key: text(i.key, 200),
        kind: text(i.kind, 20),
        course: text(i.course, 200),
        title: text(i.title, 300) || "(제목 없음)",
        url: typeof i.url === "string" && i.url.startsWith("https://") ? i.url : null,
      }))
      .filter((r: { key: string; kind: string }) => r.key && KINDS.includes(r.kind));
    if (problem === "login" && (account.problem !== "login" || body.retried === true))
      rows.push({
        user_id: account.user_id,
        key: `login-${Date.now()}`,
        kind: "problem",
        course: "",
        title: "Blackboard에 로그인하지 못해 확인을 멈췄어요",
        url: null,
      });

    let added = 0;
    if (rows.length) {
      // Reported twice when an earlier answer got lost.
      const result = await db.from("notices").upsert(rows, { onConflict: "user_id,key", ignoreDuplicates: true }).select("id");
      if (result.error) throw result.error;
      added = result.data.length;
    }
    const status = await db
      .from("blackboard")
      .update({ problem, retry: false, ...(!problem && { checked_at: new Date().toISOString() }) })
      .eq("user_id", account.user_id);
    if (status.error) throw status.error;
    const old = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
    await db.from("notices").delete().eq("user_id", account.user_id).lt("created_at", old);
    if (added) await wakeDevices(db, account.user_id, true).catch((e) => console.error("push", e instanceof Error ? e.message : e));
    return NextResponse.json({ added });
  } catch (e) {
    console.error("blackboard", e instanceof Error ? e.message : JSON.stringify(e));
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
