import { createHash, createSign } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

/** Base64 of the service account file; push is off without it. */
function serviceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  return raw ? JSON.parse(Buffer.from(raw, "base64").toString("utf8")) : null;
}

let cached: { token: string; until: number } | undefined;
async function accessToken(account: ServiceAccount): Promise<string> {
  if (cached && cached.until > Date.now()) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const body = `${part({ alg: "RS256", typ: "JWT" })}.${part({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(body).sign(account.private_key, "base64url");
  const res = await fetch(`${process.env.PUSH_AUTH_BASE ?? "https://oauth2.googleapis.com"}/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${signature}` }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`push token ${res.status}`);
  const { access_token, expires_in } = await res.json();
  cached = { token: access_token, until: Date.now() + (expires_in - 300) * 1000 };
  return access_token;
}

/** Tells the user's phones to fetch the latest state. The message itself carries nothing. */
export async function wakeDevices(db: SupabaseClient, userId: string, urgent: boolean): Promise<number> {
  const account = serviceAccount();
  if (!account) return 0;
  const { data, error } = await db.from("devices").select("id,push_token").eq("user_id", userId).not("push_token", "is", null);
  if (error) throw error;
  if (!data.length) return 0;
  const token = await accessToken(account);
  const base = process.env.PUSH_BASE ?? "https://fcm.googleapis.com";
  const sent = await Promise.all(
    data.map(async (device) => {
      const res = await fetch(`${base}/v1/projects/${account.project_id}/messages:send`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
          message: {
            token: device.push_token,
            data: { type: "sync" },
            // Only the newest matters if the phone was off.
            android: { priority: urgent ? "HIGH" : "NORMAL", collapse_key: "sync" },
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return true;
      const reason = await res.text();
      // The app was removed or its token replaced.
      if (res.status === 404 || /UNREGISTERED/.test(reason))
        await db.from("devices").update({ push_token: null }).eq("id", device.id).eq("push_token", device.push_token);
      else console.error("push", res.status, reason.slice(0, 200));
      return false;
    }),
  );
  return sent.filter(Boolean).length;
}

export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");
export const isSecret = (value: unknown): value is string => typeof value === "string" && /^[\w-]{43}$/.test(value);

export type Device = { id: string; user_id: string; created_at: string };

/** The phone that sent the request, known by its secret. */
export async function deviceFrom(request: Request, db: SupabaseClient): Promise<Device | null> {
  const secret = /^Device (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!isSecret(secret)) return null;
  const { data, error } = await db
    .from("devices")
    .update({ seen_at: new Date().toISOString() })
    .eq("secret_hash", hashSecret(secret))
    .select("id,user_id,created_at")
    .maybeSingle();
  if (error) throw error;
  return data;
}

export type Checker = { user_id: string; problem: string | null; scores: string | null };

/** The computer that checks Blackboard, known by its secret. */
export async function checkerFrom(request: Request, db: SupabaseClient): Promise<Checker | null> {
  const secret = /^Checker (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!isSecret(secret)) return null;
  const { data, error } = await db.from("blackboard").select("user_id,problem,scores").eq("secret_hash", hashSecret(secret)).maybeSingle();
  if (error) throw error;
  return data;
}
