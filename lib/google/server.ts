import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const SCOPES = "openid email https://www.googleapis.com/auth/calendar.events";

/** Full database access. Every query must filter by user_id. */
export const adminDb = (): SupabaseClient =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

/** The signed-in user's id, checked with Supabase; null when the request has no valid session. */
export async function userFrom(request: Request, db: SupabaseClient): Promise<string | null> {
  const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  return error ? null : data.user.id;
}

const key = (use: string) =>
  Buffer.from(hkdfSync("sha256", Buffer.from(process.env.APP_SECRET!, "base64"), "", use, 32));

export function encrypt(text: string, use = "google-token"): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(use), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export function decrypt(value: string, use = "google-token"): string {
  const raw = Buffer.from(value, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(use), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

const sign = (text: string) => createHmac("sha256", key("oauth-state")).update(text).digest("base64url");

/** Ties Google's reply to the user and, through the nonce cookie, to the browser that asked. */
export function makeState(userId: string) {
  const nonce = randomBytes(16).toString("base64url");
  const body = `${userId}.${Date.now() + 10 * 60_000}.${nonce}`;
  return { nonce, state: `${body}.${sign(body)}` };
}
export function readState(state: string, nonce: string | undefined): string | null {
  const [userId, expires, stateNonce, mac] = state.split(".");
  if (!mac || !nonce || nonce !== stateNonce || Number(expires) < Date.now()) return null;
  const expected = Buffer.from(sign(`${userId}.${expires}.${stateNonce}`));
  const actual = Buffer.from(mac);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? userId : null;
}

const mac = (use: string, userId: string) => createHmac("sha256", key(use)).update(userId).digest("base64url");
const makeKey = (use: string, userId: string) => `${userId}.${mac(use, userId)}`;
function readKey(use: string, value: string): string | null {
  const [userId, given] = value.split(".");
  if (!given) return null;
  const expected = Buffer.from(mac(use, userId));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? userId : null;
}

/**
 * Lets the TOEFL notes site read the word book, read and record TOEFL time, word progress, notes and words, and nothing else.
 * Changing the key's name cancels every link.
 */
export const makeToeflLink = (userId: string) => makeKey("toefl-link-1", userId);
export const readToeflLink = (link: string) => readKey("toefl-link-1", link);

/** Lets Claude read and write TOEFL notes and add words, and nothing else. Cancelled the same way. */
export const makeClaudeKey = (userId: string) => makeKey("toefl-claude-1", userId);
export const readClaudeKey = (value: string) => readKey("toefl-claude-1", value);
