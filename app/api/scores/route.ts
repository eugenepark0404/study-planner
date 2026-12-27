import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { adminDb, decrypt, encrypt, userFrom } from "@/lib/google/server";
import { checkerFrom } from "@/lib/push";
import { change, mergeScores, readChange, readScores, upgrade, type CourseScores } from "@/lib/scores";

const USE = "scores";
const open = (value: string | null | undefined): CourseScores[] => (value ? upgrade(JSON.parse(decrypt(value, USE))) : []);
const refuse = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const invalid = () => NextResponse.json({ error: "invalid" }, { status: 400 });
async function save(db: SupabaseClient, userId: string, courses: CourseScores[]) {
  const { error } = await db.from("blackboard").update({ scores: encrypt(JSON.stringify(courses), USE) }).eq("user_id", userId);
  if (error) throw error;
}
const fail = (e: unknown) => {
  // Never the scores themselves.
  console.error("scores", e instanceof Error ? e.name : "database");
  return NextResponse.json({ error: "failed" }, { status: 500 });
};

export async function GET(request: Request) {
  try {
    const db = adminDb();
    const userId = await userFrom(request, db);
    if (!userId) return refuse();
    const { data, error } = await db.from("blackboard").select("scores").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    return NextResponse.json({ courses: open(data?.scores) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return fail(e);
  }
}

/** Scores from the owner's computer: a new reading. */
export async function POST(request: Request) {
  try {
    const db = adminDb();
    const account = await checkerFrom(request, db);
    if (!account) return refuse();
    const fresh = readScores((await request.json().catch(() => null))?.courses);
    if (!fresh) return invalid();
    await save(db, account.user_id, mergeScores(open(account.scores), fresh));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

/** The owner adds, changes or deletes an item. */
export async function PUT(request: Request) {
  try {
    const db = adminDb();
    const userId = await userFrom(request, db);
    if (!userId) return refuse();
    const wanted = readChange(await request.json().catch(() => null));
    if (!wanted) return invalid();
    const { data, error } = await db.from("blackboard").select("scores").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    const courses = change(open(data?.scores), wanted, () => crypto.randomUUID());
    if (!courses) return NextResponse.json({ error: "gone" }, { status: 404 });
    await save(db, userId, courses);
    return NextResponse.json({ courses });
  } catch (e) {
    return fail(e);
  }
}
