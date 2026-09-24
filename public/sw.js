/* Providia service worker — hand-written, no third-party code.
 * Strategy:
 *  - Precache the app shell + /offline on install.
 *  - Navigations: network-first (3.5s timeout) → cached page → /offline.
 *  - /_next/static + icons: cache-first (immutable, hashed).
 *  - Saved opportunities: the page posts {type:"CACHE_URLS"} so /o/<slug> pages
 *    are stored in a dedicated cache and readable offline.
 *  - Web push: handler exists for Phase 2; Phase 1 never sends pushes.
 */
const VERSION = "pv-v1";
const SHELL = `${VERSION}-shell`;
const PAGES = `${VERSION}-pages`;
const STATIC = `${VERSION}-static`;
const SAVED = `pv-saved`; // survives version bumps

const PRECACHE = ["/offline", "/", "/app", "/app/explore", "/app/applications", "/app/vault", "/app/me", "/check", "/manifest.webmanifest", "/icons/icon-192.png", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then(async (cache) => {
      // Precache individually so one failure doesn't abort install.
      await Promise.all(PRECACHE.map((u) => cache.add(new Request(u, { cache: "reload" })).catch(() => {})));
    }).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !k.startsWith(VERSION) && k !== SAVED).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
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
    const cached = (await caches.match(request, { ignoreSearch: true })) || (await caches.match(new URL(request.url).pathname));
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
