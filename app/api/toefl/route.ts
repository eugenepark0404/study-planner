import { after, NextResponse } from "next/server";
import { daysBetween, isDay } from "@/lib/dates";
import { adminDb, readToeflLink } from "@/lib/google/server";
import { syncGoogle } from "@/lib/google/sync";
import { wakeDevices } from "@/lib/push";
import { toeflTime } from "@/lib/toefl";
import { TOEFL_ORIGIN } from "@/lib/toeflSite";

export const maxDuration = 60;

const headers = {
  "access-control-allow-origin": TOEFL_ORIGIN,
  "access-control-allow-methods": "GET, POST, PUT",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-max-age": "86400",
  "cache-control": "no-store",
};
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers });
const isZone = (tz: unknown): tz is number => Number.isInteger(tz) && Math.abs(tz as number) <= 840;

export const OPTIONS = () => new Response(null, { status: 204, headers });

/** Every request carries the link, which names the user. */
async function answer(request: Request, work: (userId: string, db: ReturnType<typeof adminDb>) => Promise<Response>) {
  const link = /^Toefl (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  const userId = link ? readToeflLink(link) : null;
  if (!userId) return reply({ error: "unauthorized" }, 401);
  try {
    return await work(userId, adminDb());
  } catch (e) {
    console.error("toefl", e instanceof Error ? e.message : JSON.stringify(e));
    return reply({ error: "failed" }, 500);
  }
}

/** TOEFL time per day. */
export const GET = (request: Request) =>
  answer(request, async (userId, db) => {
    const params = new URL(request.url).searchParams;
    const [from, to, tz] = [params.get("from"), params.get("to"), Number(params.get("tz") ?? NaN)];
    if (!isDay(from) || !isDay(to) || !isZone(tz) || to < from || daysBetween(from, to) > 62) return reply({ error: "invalid" }, 400);
    const time = toeflTime(db, userId);
    const [days, running] = await Promise.all([time.days(from, to, tz), time.running()]);
    return reply({ days, running, now: Date.now() });
  });

/** Starts or stops the timer; phones lock or unlock their apps. */
export const POST = (request: Request) =>
  answer(request, async (userId, db) => {
    const body = await request.json().catch(() => null);
    if (typeof body?.run !== "boolean") return reply({ error: "invalid" }, 400);
    const time = toeflTime(db, userId);
    await (body.run ? time.start() : time.stopToefl());
    after(async () => {
      await wakeDevices(db, userId, true).catch((e) => console.error("toefl push", e instanceof Error ? e.message : e));
      await sync(db, userId);
    });
    return reply({ running: await time.running(), now: Date.now() });
  });

/** Minutes typed for a day. */
export const PUT = (request: Request) =>
  answer(request, async (userId, db) => {
    const body = await request.json().catch(() => null);
    const { day, tz, min } = body ?? {};
    if (typeof day !== "string" || !isDay(day) || !isZone(tz) || !Number.isInteger(min) || min < 0 || min > 1440)
      return reply({ error: "invalid" }, 400);
    const ms = await toeflTime(db, userId).setDay(day, tz, min);
    if (ms === "too long") return reply({ error: "too long" }, 400);
    after(() => sync(db, userId));
    return reply({ ms });
  });

const sync = (db: ReturnType<typeof adminDb>, userId: string) =>
  syncGoogle(db, userId).catch((e) => console.error("toefl google", e instanceof Error ? e.message : e));
