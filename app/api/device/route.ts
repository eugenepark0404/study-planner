import { NextResponse } from "next/server";
import { adminDb, userFrom } from "@/lib/google/server";
import { syncGoogle } from "@/lib/google/sync";
import { deviceFrom, hashSecret, isSecret } from "@/lib/push";

export const maxDuration = 60;

const refuse = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown) => {
  console.error("device", e instanceof Error ? e.message : JSON.stringify(e));
  return NextResponse.json({ error: "failed" }, { status: 500 });
};
const isToken = (v: unknown): v is string | null => v === null || (typeof v === "string" && v.length > 0 && v.length < 4096);

/** Registers the phone under the signed-in user. */
export async function POST(request: Request) {
  const db = adminDb();
  const userId = await userFrom(request, db);
  if (!userId) return refuse();
  const body = await request.json().catch(() => null);
  if (!isSecret(body?.secret) || !isToken(body.token)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const secretHash = hashSecret(body.secret);
  // The same phone, signed in again after an offline sign-out.
  if (body.token) {
    const old = await db.from("devices").delete().eq("push_token", body.token).neq("secret_hash", secretHash);
    if (old.error) return fail(old.error);
  }
  const { error } = await db
    .from("devices")
    .upsert(
      { user_id: userId, secret_hash: secretHash, push_token: body.token, seen_at: new Date().toISOString() },
      { onConflict: "secret_hash" },
    );
  return error ? fail(error) : NextResponse.json({ ok: true });
}

/** What the phone shows and locks. */
export async function GET(request: Request) {
  try {
    const db = adminDb();
    const device = await deviceFrom(request, db);
    if (!device) return refuse();
    // The phone's occasional check also brings in edits made in Google Calendar.
    if (new URL(request.url).searchParams.get("google") === "true")
      await syncGoogle(db, device.user_id).catch((e) => console.error("device google", e instanceof Error ? e.message : e));

    // Nothing from before this phone was set up, and nothing old after a long time off.
    const since = new Date(Math.max(Date.parse(device.created_at), Date.now() - 3 * 86_400_000)).toISOString();
    const [running, notices] = await Promise.all([
      db
        .from("study_sessions")
        .select("id,title,started_at,focus_min,break_min,subjects(name)")
        .eq("user_id", device.user_id)
        .is("ended_at", null)
        .maybeSingle(),
      db
        .from("notices")
        .select("id,kind,course,title,url")
        .eq("user_id", device.user_id)
        .neq("kind", "announcement")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (running.error || notices.error) throw running.error ?? notices.error;
    const s = running.data;
    return NextResponse.json({
      now: Date.now(),
      // Plans ring in Google Calendar. The app needs both to know that it has nothing to ring.
      remind: null,
      items: [],
      running: s && {
        id: s.id,
        title: (s.subjects as unknown as { name: string } | null)?.name ?? s.title,
        start: Date.parse(s.started_at),
        focus: s.focus_min,
        rest: s.break_min,
      },
      notices: notices.data.reverse(),
    });
  } catch (e) {
    return fail(e);
  }
}

/** A new push token. */
export async function PATCH(request: Request) {
  try {
    const db = adminDb();
    const device = await deviceFrom(request, db);
    if (!device) return refuse();
    const body = await request.json().catch(() => null);
    if (!isToken(body?.token)) return NextResponse.json({ error: "invalid" }, { status: 400 });
    const { error } = await db.from("devices").update({ push_token: body.token }).eq("id", device.id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

/** Signing out on the phone. */
export async function DELETE(request: Request) {
  try {
    const db = adminDb();
    const device = await deviceFrom(request, db);
    if (!device) return refuse();
    const { error } = await db.from("devices").delete().eq("id", device.id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
