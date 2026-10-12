/* Providia service worker — hand-written, no third-party code.
 * Strategy:
 *  - Precache the app shell + /offline on install.
 *  - Navigations: network-first (3.5s timeout) → cached page → /offline.
 *  - /_next/static + icons: cache-first (immutable, hashed).
 *  - Saved opportunities: SWRegister posts {type:"CACHE_URLS"} with the /app/s/<slug>
 *    and /s/<slug> pages of saved scholarships; they live in a dedicated cache
 *    that survives deployment bumps, so they stay readable offline.
 *  - /offline is fully static; its JS/CSS chunks are precached too so it can
 *    hydrate (and list saved items from localStorage) with no network.
 *  - Updates: each deployment registers /sw.js?v=<deployment id>. A new SW waits;
 *    the page shows "A new version is ready · Reload" and posts
 *    {type:"SKIP_WAITING"} (see SWRegister). The very first install activates
 *    immediately because there is no old worker to replace.
 *  - Web push: handler exists for Phase 2; Phase 1 never sends pushes.
 */
const rawDeployment = new URL(self.location.href).searchParams.get("v") || "dev";
const DEPLOYMENT = rawDeployment.replace(/[^a-zA-Z0-9._-]/g, "_");
const VERSION = `pv-${DEPLOYMENT}`;
const SHELL = `${VERSION}-shell`;
const PAGES = `${VERSION}-pages`;
const STATIC = `${VERSION}-static`;
const SAVED = "pv-saved"; // intentionally survives deployment bumps

const PRECACHE = ["/offline", "/", "/app", "/app/explore", "/app/applications", "/app/vault", "/app/me", "/check", "/manifest.webmanifest", "/icons/icon-192.png", "/icon.svg"];

/** Cache the hashed /_next/static assets a precached page needs to hydrate offline. */
async function precacheAssetsOf(url) {
  try {
    const res = await fetch(new Request(url, { cache: "reload" }));
    if (!res.ok) return;
    const html = await res.text();
    const assets = new Set();
    const re = /["'(](\/_next\/static\/[^"'()\s>]+)/g;
    let m;
    while ((m = re.exec(html))) assets.add(m[1].replace(/\\u0026/g, "&"));
    const cache = await caches.open(STATIC);
    await Promise.all([...assets].map((a) => cache.add(a).catch(() => {})));
  } catch {
    /* offline during install — try again next install */
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then(async (cache) => {
      // Precache individually so one failure doesn't abort install.
      await Promise.all(PRECACHE.map((u) => cache.add(new Request(u, { cache: "reload" })).catch(() => {})));
      await precacheAssetsOf("/offline");
    }),
    // No skipWaiting() here: an updated worker waits until the page asks (update toast).
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL, PAGES, STATIC, SAVED]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            // Only clean Providia-owned caches and keep exactly this deployment's
            // runtime caches plus the explicit saved-opportunity offline cache.
            .filter((k) => k.startsWith("pv-") && !keep.has(k))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));
}

async function networkFirst(request) {
  try {
    const res = await Promise.race([fetch(request), timeout(3500)]);
    if (res && res.ok && res.type === "basic") {
      const copy = res.clone();
      caches.open(PAGES).then((c) => c.put(request, copy));
    }
    return res;
  } catch {
    const cached = (await caches.match(request, { ignoreSearch: true })) || (await caches.match(new URL(request.url).pathname, { ignoreSearch: true }));
    if (cached) return cached;
    return (await caches.match("/offline")) || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) {
    const copy = res.clone();
    caches.open(STATIC).then((c) => c.put(request, copy));
  }
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname === "/icon.svg") {
    event.respondWith(cacheFirst(request));
    return;
  }
  // RSC payloads for client navigations: network, fall back to cache.
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put(request, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(request)) || Response.error()),
    );
  }
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "CACHE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(SAVED).then((c) => Promise.all(data.urls.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {})))),
    );
  }
  if (data.type === "UNCACHE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(caches.open(SAVED).then((c) => Promise.all(data.urls.map((u) => c.delete(u)))));
  }
  if (data.type === "SKIP_WAITING") self.skipWaiting();
});

// Phase 2 only — Phase 1 never sends pushes.
self.addEventListener("push", (event) => {
  const payload = event.data ? event.data.json() : { title: "Providia", body: "" };
  event.waitUntil(self.registration.showNotification(payload.title, { body: payload.body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png" }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/app"));
});
