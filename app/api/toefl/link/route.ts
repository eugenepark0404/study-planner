import { NextResponse } from "next/server";
import { adminDb, makeToeflLink, userFrom } from "@/lib/google/server";

/** For the signed-in user only: what the TOEFL notes use to record time here. */
export async function POST(request: Request) {
  const userId = await userFrom(request, adminDb());
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ link: makeToeflLink(userId) });
}
