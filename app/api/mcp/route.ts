import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { adminDb, readClaudeKey } from "@/lib/google/server";
import { toeflMcp } from "@/lib/toeflMcp";
import { toeflNotes } from "@/lib/toeflNotes";
import type { Day } from "@/lib/voca";

export const maxDuration = 30;

const book = async (): Promise<Day[]> => {
  try {
    return JSON.parse(await readFile(join(process.cwd(), "private", "voca.json"), "utf8"));
  } catch {
    return [];
  }
};
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });

/** The TOEFL notes as a Claude connector. Every request stands alone, so there is no session to keep. */
export async function POST(request: Request) {
  // Claude lets the owner choose the header the key goes in.
  const key = request.headers.get("x-api-key") ?? request.headers.get("authorization")?.replace(/^Bearer /i, "");
  const userId = key ? readClaudeKey(key) : null;
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const server = toeflMcp(toeflNotes(adminDb(), userId), await book(), today());
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export const GET = () => new Response(null, { status: 405, headers: { allow: "POST" } });
