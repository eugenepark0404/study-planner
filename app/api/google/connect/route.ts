import { NextResponse } from "next/server";
import { adminDb, makeState, readState, SCOPES, userFrom } from "@/lib/google/server";

const cookie = (origin: string) => ({
  httpOnly: true,
  secure: origin.startsWith("https:"),
  sameSite: "lax" as const,
  path: "/api/google/callback",
  maxAge: 600,
});

function consentUrl(origin: string, state: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: `${origin}/api/google/callback`,
    response_type: "code",
    scope: SCOPES,
    access_type: "offline",
    prompt: "consent select_account",
    state,
  }).toString();
  return url.toString();
}

export async function POST(request: Request) {
  const userId = await userFrom(request, adminDb());
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { state, nonce } = makeState(userId);
  const { origin, searchParams } = new URL(request.url);
  // The app opens Google in the phone's browser, which must get the cookie itself.
  if (searchParams.get("app") === "true")
    return NextResponse.json({ url: `${origin}/api/google/connect?state=${encodeURIComponent(state)}` });
  const response = NextResponse.json({ url: consentUrl(origin, state) });
  response.cookies.set("google_nonce", nonce, cookie(origin));
  response.cookies.set("google_app", "", { ...cookie(origin), maxAge: 0 });
  return response;
}

export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const state = searchParams.get("state") ?? "";
  const nonce = state.split(".")[2];
  if (!readState(state, nonce)) return NextResponse.redirect(`${origin}/app?google=failed`);
  const response = NextResponse.redirect(consentUrl(origin, state));
  response.cookies.set("google_nonce", nonce, cookie(origin));
  response.cookies.set("google_app", "1", cookie(origin));
  return response;
}
