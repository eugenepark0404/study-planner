// Lets the planner open without a connection. Data is not handled here.
const CACHE = "planner-1";
const isAsset = (url) => url.origin === location.origin && url.pathname.startsWith("/_next/static/");

async function store(response) {
  const html = await response.clone().text();
  const cache = await caches.open(CACHE);
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) ?? [])];
  await Promise.all(
    assets.map(async (a) => {
      if (!(await cache.match(a))) await cache.add(a).catch(() => {});
    }),
  );
  await cache.put("/", response);
}

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(fetch("/").then((r) => (r.ok ? store(r) : undefined)));
});
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);

async function asset(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    // Files of older versions pile up; drop the oldest.
    const keys = (await cache.keys()).filter((k) => isAsset(new URL(k.url)));
    for (const k of keys.slice(0, Math.max(0, keys.length - 300))) await cache.delete(k);
  }
  return response;
}

async function page(event) {
  const cached = await caches.match("/", { cacheName: CACHE });
  try {
    const response = await fetch(event.request, cached ? { signal: AbortSignal.timeout(5000) } : {});
    if (response.ok) event.waitUntil(store(response.clone()));
    return response;
  } catch (e) {
    if (cached) return cached;
    throw e;
  }
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (isAsset(url)) e.respondWith(asset(e.request));
  else if (e.request.mode === "navigate" && url.pathname === "/") e.respondWith(page(e));
});
