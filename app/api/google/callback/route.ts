import { NextResponse, type NextRequest } from "next/server";
import { requestTokens } from "@/lib/google/api";
import { adminDb, encrypt, readState } from "@/lib/google/server";

export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const finish = (result: "connected" | "failed") => {
    const inApp = request.cookies.has("google_app");
    const response = NextResponse.redirect(`${origin}/${inApp ? "app" : ""}?google=${result}`);
    response.cookies.set("google_app", "", { path: "/api/google/callback", maxAge: 0 });
    response.cookies.set("google_nonce", "", { path: "/api/google/callback", maxAge: 0 });
    return response;
  };
  const userId = readState(searchParams.get("state") ?? "", request.cookies.get("google_nonce")?.value);
  const code = searchParams.get("code");
  if (!userId || !code) return finish("failed");

  try {
    const tokens = await requestTokens({
      grant_type: "authorization_code",
      code,
      redirect_uri: `${origin}/api/google/callback`,
    });
    // People can untick the calendar box on Google's screen.
    if (!tokens.refresh_token || !tokens.id_token || !tokens.scope?.includes("calendar.events")) return finish("failed");
    // Straight from Google over TLS, so the signature needs no separate check.
    const { email } = JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString("utf8"));

    const db = adminDb();
    const before = await db.from("google_accounts").select("email").eq("user_id", userId).maybeSingle();
    if (before.error) throw before.error;
    if (before.data && before.data.email !== email) {
      // Another calendar: the old event ids mean nothing there.
      const reset = await db.from("items").update({ google_id: null, needs_push: true }).eq("user_id", userId);
      const records = await db.from("study_sessions").update({ google_id: null, needs_push: false }).eq("user_id", userId).not("ended_at", "is", null);
      const queue = await db.from("google_deletes").delete().eq("user_id", userId);
      if (reset.error || records.error || queue.error) throw reset.error ?? records.error ?? queue.error;
    }
    const { error } = await db.from("google_accounts").upsert({
      user_id: userId,
      email,
      refresh_token: encrypt(tokens.refresh_token),
      sync_token: null,
      full_synced_at: null,
      lock_until: null,
    });
    if (error) throw error;
    return finish("connected");
  } catch (e) {
    console.error("google callback", e instanceof Error ? e.message : e);
    return finish("failed");
  }
}
