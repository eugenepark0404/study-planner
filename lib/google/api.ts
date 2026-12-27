import type { GoogleEvent } from "./events";

// GOOGLE_API_BASE points tests at a stand-in server.
const API = process.env.GOOGLE_API_BASE ?? "https://www.googleapis.com";
const OAUTH = process.env.GOOGLE_API_BASE ?? "https://oauth2.googleapis.com";
const EVENTS = `${API}/calendar/v3/calendars/primary/events`;

export class GoogleError extends Error {
  constructor(readonly status: number, readonly reason: string) {
    super(`Google ${status} ${reason}`);
  }
}

type Tokens = { access_token: string; refresh_token?: string; id_token?: string; scope?: string };

export async function requestTokens(params: Record<string, string>): Promise<Tokens> {
  const res = await fetch(`${OAUTH}/token`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      ...params,
    }),
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new GoogleError(res.status, String(body.error ?? "token"));
  return body;
}

export const revoke = (token: string) =>
  fetch(`${OAUTH}/revoke`, { method: "POST", body: new URLSearchParams({ token }) });

export function calendar(accessToken: string) {
  async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method,
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
      });
      if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
      const reason = String((await res.json().catch(() => ({})))?.error?.errors?.[0]?.reason ?? "");
      const busy = res.status === 429 || res.status >= 500 || /rateLimit/i.test(reason);
      if (!busy || attempt === 3) throw new GoogleError(busy ? 429 : res.status, reason);
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
  const one = (id: string) => `${EVENTS}/${encodeURIComponent(id)}`;
  return {
    get: (id: string) => call<GoogleEvent>("GET", one(id)),
    insert: (event: GoogleEvent) => call<GoogleEvent>("POST", EVENTS, event),
    patch: (id: string, event: Partial<GoogleEvent>) => call<GoogleEvent>("PATCH", one(id), event),
    remove: (id: string) => call<void>("DELETE", one(id)),
    async list(query: Record<string, string>): Promise<{ events: GoogleEvent[]; syncToken?: string }> {
      const events: GoogleEvent[] = [];
      let pageToken = "";
      for (;;) {
        const params = new URLSearchParams({ singleEvents: "true", maxResults: "2500", ...query });
        for (const type of ["default", "focusTime", "fromGmail"]) params.append("eventTypes", type);
        if (pageToken) params.set("pageToken", pageToken);
        const page = await call<{ items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string }>(
          "GET",
          `${EVENTS}?${params}`,
        );
        events.push(...(page.items ?? []));
        if (!page.nextPageToken) return { events, syncToken: page.nextSyncToken };
        pageToken = page.nextPageToken;
      }
    },
  };
}
export type Calendar = ReturnType<typeof calendar>;
