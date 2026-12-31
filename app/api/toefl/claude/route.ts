import { NextResponse } from "next/server";
import { makeClaudeKey, readToeflLink } from "@/lib/google/server";
import { TOEFL_ORIGIN } from "@/lib/toeflSite";

const headers = {
  "access-control-allow-origin": TOEFL_ORIGIN,
  "access-control-allow-methods": "POST",
  "access-control-allow-headers": "authorization",
  "access-control-max-age": "86400",
  "cache-control": "no-store",
};

export const OPTIONS = () => new Response(null, { status: 204, headers });

/** What the owner enters in Claude to add the notes as a connector. */
export function POST(request: Request) {
  const link = /^Toefl (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  const userId = link ? readToeflLink(link) : null;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
  return NextResponse.json({ url: new URL("/api/mcp", request.url).href, key: makeClaudeKey(userId) }, { headers });
}
