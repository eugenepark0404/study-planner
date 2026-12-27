import { NextResponse } from "next/server";
import { adminDb, userFrom } from "@/lib/google/server";
import { wakeDevices } from "@/lib/push";

/** Called after a change, so the user's phones update their alarms. */
export async function POST(request: Request) {
  const db = adminDb();
  const userId = await userFrom(request, db);
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const urgent = new URL(request.url).searchParams.get("urgent") === "true";
    return NextResponse.json({ sent: await wakeDevices(db, userId, urgent) });
  } catch (e) {
    console.error("push", e instanceof Error ? e.message : JSON.stringify(e));
    return NextResponse.json({ error: "failed" }, { status: 502 });
  }
}
