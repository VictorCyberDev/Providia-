"use client";
/** Ask the service worker to keep (or drop) saved opportunity pages for offline reading. */
export function cacheForOffline(urls: string[]) {
  navigator.serviceWorker?.controller?.postMessage({ type: "CACHE_URLS", urls });
}
export function uncacheForOffline(urls: string[]) {
  navigator.serviceWorker?.controller?.postMessage({ type: "UNCACHE_URLS", urls });
}
