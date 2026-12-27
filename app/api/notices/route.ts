import { NextResponse } from "next/server";
import { adminDb, userFrom } from "@/lib/google/server";
import type { Notice } from "@/lib/notices";

/** What the phone was told, newest first. Older ones are deleted when new ones arrive. */
export async function GET(request: Request) {
  const db = adminDb();
  const userId = await userFrom(request, db);
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data, error } = await db
    .from("notices")
    .select("id,kind,course,title,url,created_at")
    .eq("user_id", userId)
    .neq("kind", "announcement")
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) {
    console.error("notices", error.message);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  return NextResponse.json({ notices: data satisfies Notice[] });
}
