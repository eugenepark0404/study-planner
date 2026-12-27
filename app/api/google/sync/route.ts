import { NextResponse } from "next/server";
import { adminDb, userFrom } from "@/lib/google/server";
import { syncGoogle } from "@/lib/google/sync";
import { wakeDevices } from "@/lib/push";

export const maxDuration = 60;

export async function POST(request: Request) {
  const db = adminDb();
  const userId = await userFrom(request, db);
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const result = await syncGoogle(db, userId);
    if (result.changed) await wakeDevices(db, userId, false).catch((e) => console.error("push", e instanceof Error ? e.message : e));
    return NextResponse.json(result);
  } catch (e) {
    console.error("google sync", e instanceof Error ? e.message : JSON.stringify(e));
    return NextResponse.json({ error: "sync_failed" }, { status: 502 });
  }
}
