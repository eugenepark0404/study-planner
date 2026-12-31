import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { adminDb, readToeflLink, userFrom } from "@/lib/google/server";
import { TOEFL_ORIGIN } from "@/lib/toeflSite";

const headers = {
  "access-control-allow-origin": TOEFL_ORIGIN,
  "access-control-allow-methods": "GET",
  "access-control-allow-headers": "authorization",
  "access-control-max-age": "86400",
  "cache-control": "private, no-store",
};

export const OPTIONS = () => new Response(null, { status: 204, headers });

/** The word book, for the owner only: signed in on the phone page, or through the linked TOEFL notes. The file is not in the repository. */
export async function GET(request: Request) {
  const link = /^Toefl (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  const userId = link ? readToeflLink(link) : await userFrom(request, adminDb());
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
  try {
    return new Response(await readFile(join(process.cwd(), "private", "voca.json"), "utf8"), {
      headers: { ...headers, "content-type": "application/json; charset=utf-8" },
    });
  } catch {
    return NextResponse.json({ error: "missing" }, { status: 404, headers });
  }
}
