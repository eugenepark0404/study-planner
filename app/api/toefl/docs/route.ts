import { NextResponse } from "next/server";
import { adminDb, readToeflLink } from "@/lib/google/server";
import { readDocs, toeflNotes } from "@/lib/toeflNotes";
import { TOEFL_ORIGIN } from "@/lib/toeflSite";

const headers = {
  "access-control-allow-origin": TOEFL_ORIGIN,
  "access-control-allow-methods": "POST",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-max-age": "86400",
  "cache-control": "no-store",
};
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers });

export const OPTIONS = () => new Response(null, { status: 204, headers });

/** Takes { docs, since } from the linked TOEFL notes and gives back what is new to that device. */
export async function POST(request: Request) {
  const link = /^Toefl (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  const userId = link ? readToeflLink(link) : null;
  if (!userId) return reply({ error: "unauthorized" }, 401);
  const body = await request.json().catch(() => null);
  const docs = readDocs(body?.docs, Date.now());
  if (!docs || !Number.isSafeInteger(body.since) || body.since < 0) return reply({ error: "invalid" }, 400);
  try {
    return reply(await toeflNotes(adminDb(), userId).sync(docs, body.since));
  } catch (e) {
    console.error("toefl docs", e instanceof Error ? e.message : JSON.stringify(e));
    return reply({ error: "failed" }, 500);
  }
}
