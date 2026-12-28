import { NextResponse } from "next/server";
import { adminDb, readToeflLink, userFrom } from "@/lib/google/server";
import { TOEFL_ORIGIN } from "@/lib/toeflSite";
import { readChanges } from "@/lib/voca";

const headers = {
  "access-control-allow-origin": TOEFL_ORIGIN,
  "access-control-allow-methods": "POST",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-max-age": "86400",
  "cache-control": "no-store",
};
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers });

export const OPTIONS = () => new Response(null, { status: 204, headers });

/** Takes { changes, all } from the phone page (signed in) or the TOEFL notes (linked). */
export async function POST(request: Request) {
  const db = adminDb();
  const link = /^Toefl (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  const userId = link ? readToeflLink(link) : await userFrom(request, db);
  if (!userId) return reply({ error: "unauthorized" }, 401);
  const body = await request.json().catch(() => null);
  const changes = readChanges(body?.changes, Date.now());
  if (!changes) return reply({ error: "invalid" }, 400);
  const { data, error } = await db.rpc("sync_voca", { p_user: userId, p_changes: changes, p_all: body.all === true });
  if (error) {
    console.error("voca", error.message);
    return reply({ error: "failed" }, 500);
  }
  return reply({ all: data });
}
