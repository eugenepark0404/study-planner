import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { adminDb, userFrom } from "@/lib/google/server";

/** The word book, for the signed-in owner only. The file is not in the repository. */
export async function GET(request: Request) {
  const headers = { "cache-control": "private, no-store" };
  if (!(await userFrom(request, adminDb()))) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
  try {
    return new Response(await readFile(join(process.cwd(), "private", "voca.json"), "utf8"), {
      headers: { ...headers, "content-type": "application/json; charset=utf-8" },
    });
  } catch {
    return NextResponse.json({ error: "missing" }, { status: 404, headers });
  }
}
