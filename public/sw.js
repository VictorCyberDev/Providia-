/* Cache only the anonymous offline shell and immutable public assets.
 * Private pages and their RSC responses are never stored by this worker.
 * Saved catalogue summaries are assembled by OfflineView from bundled public
 * data and the existing device store, not from cached page responses.
 */
const rawDeployment = new URL(self.location.href).searchParams.get("v") || "dev";
const VERSION = "pv-public-v2-" + rawDeployment.replace(/[^a-zA-Z0-9._-]/g, "_");
const SHELL = VERSION + "-shell";
const STATIC = VERSION + "-static";
const ORIGIN = self.location.origin;

function publicAsset(url) {
  return url.origin === ORIGIN && !url.search && (
    url.pathname.startsWith("/_next/static/") ||
    /^\/icons\/[^/]+$/.test(url.pathname) || url.pathname === "/icon.svg"
  );
}

function anonymous(url) {
  return new Request(new URL(url, ORIGIN), { credentials: "omit", cache: "reload", redirect: "error" });
}

async function storeAsset(cache, url) {
  const request = anonymous(url);
  const response = await fetch(request);
  if (response.ok && response.type === "basic" && !response.redirected &&
      !/\b(private|no-store)\b/i.test(response.headers.get("Cache-Control") || "") &&
      !/text\/html/i.test(response.headers.get("Content-Type") || "")) {
    await cache.put(request, response.clone());
  }
  return response;
}

async function installShell() {
  const request = anonymous("/offline");
  const response = await fetch(request);
  if (!response.ok || response.type !== "basic" || response.redirected ||
      !/text\/html/i.test(response.headers.get("Content-Type") || "") ||
      /\b(private|no-store)\b/i.test(response.headers.get("Cache-Control") || "")) {
    throw new Error("Anonymous offline shell unavailable");
  }
  const html = await response.clone().text();
  const assets = [...new Set(
    [...html.matchAll(/["'(](\/_next\/static\/[^"'()\s>]+)/g)].map((m) => m[1].replace(/\\u0026/g, "&")),
  )].filter((path) => publicAsset(new URL(path, ORIGIN)));
  const shell = await caches.open(SHELL);
  const cache = await caches.open(STATIC);
  await Promise.all(assets.map((url) => storeAsset(cache, url).catch(() => {})));
  await shell.put(request, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const legacy = (await caches.keys()).some((key) => key.startsWith("pv-") && !key.startsWith("pv-public-v2-"));
    // An offline shell error must not hold the privacy cutover behind the old worker.
    await installShell().catch(() => {});
    if (legacy) await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, STATIC]);
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("pv-") && !keep.has(key)).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function onlineOrFallback(request) {
  if (self.navigator.onLine !== false) {
    try {
      // Preserve navigation credentials while bypassing the HTTP cache as well.
      return await fetch(request, { cache: "no-store" });
    } catch {
      // A browser can report online even when the connection has failed.
    }
  }
  const shell = await caches.open(SHELL);
  const fallback = new URL("/offline", ORIGIN);
  const saved = await shell.match(fallback.href);
  if (saved && new URL(request.url).pathname !== fallback.pathname) return Response.redirect(fallback, 302);
  return saved || new Response("You are offline. Reconnect to load Providia.", {
    status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function cachedAsset(url) {
  const cache = await caches.open(STATIC);
  return (await cache.match(url.href)) || storeAsset(cache, url.href);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== ORIGIN || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(onlineOrFallback(request));
  } else if (publicAsset(url) && request.headers.get("RSC") !== "1") {
    event.respondWith(cachedAsset(url));
  }
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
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
