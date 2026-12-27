import { NextResponse } from "next/server";
import { revoke } from "@/lib/google/api";
import { adminDb, decrypt, userFrom } from "@/lib/google/server";

export async function GET(request: Request) {
  const db = adminDb();
  const userId = await userFrom(request, db);
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data, error } = await db.from("google_accounts").select("email,refresh_token,push_sessions").eq("user_id", userId).maybeSingle();
  if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
  return NextResponse.json({ email: data?.refresh_token ? data.email : null, pushSessions: data?.push_sessions ?? false });
}

/** Turns copying study records to the calendar on or off. */
export async function PATCH(request: Request) {
  const db = adminDb();
  const userId = await userFrom(request, db);
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const on = new URL(request.url).searchParams.get("sessions") === "true";
  // Only records made from now on are copied, not the whole history.
  const past = on ? await db.from("study_sessions").update({ needs_push: false }).eq("user_id", userId).not("ended_at", "is", null) : null;
  const { error } = await db.from("google_accounts").update({ push_sessions: on }).eq("user_id", userId);
  if (error || past?.error) return NextResponse.json({ error: "failed" }, { status: 500 });
  return NextResponse.json({ pushSessions: on });
}

/** Stops syncing. Items stay on both sides. */
export async function DELETE(request: Request) {
  const db = adminDb();
  const userId = await userFrom(request, db);
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data } = await db.from("google_accounts").select("refresh_token").eq("user_id", userId).maybeSingle();
  const { error } = await db.from("google_accounts").update({ refresh_token: null, sync_token: null }).eq("user_id", userId);
  if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
  if (data?.refresh_token) await revoke(decrypt(data.refresh_token)).catch(() => {});
  return NextResponse.json({ email: null });
}
